import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { Page, Request, Response } from 'playwright';
import type {
  RpaAction,
  RpaAfterBrowserPolicy,
  RpaAfterTabPolicy,
  RpaDebugRun,
  RpaOnErrorPolicy,
  RpaStepResult,
} from '../shared/types.ts';
import { getOperationLabel } from '../shared/rpaCatalog.ts';
import {
  clearProfileDomainCookies,
  getActiveBrowserSession,
  launchProfile,
  stopProfile,
  updateProfile,
} from './browserEngine.ts';
import { assertPublicResolvedHost, isSafePublicTargetUrl } from './proxyService.ts';
import { appendLog, DATA_DIR, loadStore, saveStore } from './store.ts';

const DATA_ROOT = DATA_DIR;
const UPLOADS_DIR = path.join(DATA_ROOT, 'uploads');
const EXPORTS_DIR = path.join(DATA_ROOT, 'exports');

const MAX_TOTAL_EXECUTED_STEPS = 250;
const MAX_LOOP_ITERATIONS = 50;
const MAX_WHILE_ITERATIONS = 25;
const MAX_RECURSION_DEPTH = 3;
const MAX_WAIT_MS = 60000;
const MAX_EXPORT_BYTES = 1024 * 1024;
const MAX_SAVED_RUNS = 20;

let activeRun: RpaDebugRun | null = null;
let stopRequested = false;
const runHistory: RpaDebugRun[] = [];

function ensureSubdir(dir: string): void {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function resolveSafeFile(baseDir: string, rawName: string): string {
  ensureSubdir(baseDir);
  const baseName = path.basename(rawName.trim()).replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!baseName || baseName === '.' || baseName === '..') {
    throw new Error('Invalid filename.');
  }
  const resolved = path.resolve(baseDir, baseName);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('File path escapes allowed data directory.');
  }
  return resolved;
}

function interpolate(input: string, vars: Record<string, string>): string {
  if (!input) return '';
  return input.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key: string) => {
    return Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : '';
  });
}

function paramStr(action: RpaAction, key: string, vars: Record<string, string>, fallback = ''): string {
  const raw = action.params?.[key];
  const val = typeof raw === 'string' ? raw : raw !== undefined && raw !== null ? String(raw) : fallback;
  return interpolate(val, vars);
}

function paramNum(action: RpaAction, key: string, fallback: number, min: number, max: number): number {
  const raw = action.params?.[key];
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function paramBool(action: RpaAction, key: string, fallback = false): boolean {
  const raw = action.params?.[key];
  if (typeof raw === 'boolean') return raw;
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return fallback;
}

function toCsvCell(val: unknown): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function convertToCsv(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (Array.isArray(parsed) && parsed.length > 0) {
      if (typeof parsed[0] === 'object' && parsed[0] !== null && !Array.isArray(parsed[0])) {
        const headers = Array.from(
          new Set(parsed.flatMap((row) => (row && typeof row === 'object' ? Object.keys(row as Record<string, unknown>) : [])))
        );
        const lines = [headers.map(toCsvCell).join(',')];
        for (const row of parsed) {
          const rec = (row && typeof row === 'object' ? row : {}) as Record<string, unknown>;
          lines.push(headers.map((h) => toCsvCell(rec[h])).join(','));
        }
        return lines.join('\n');
      }
      return parsed.map((row) => (Array.isArray(row) ? row.map(toCsvCell).join(',') : toCsvCell(row))).join('\n');
    }
  } catch {
    // Treat as plain text / CSV lines
  }
  return trimmed;
}

function readJsonDotPath(source: unknown, dotPath: string): unknown {
  const parts = dotPath.split('.').map((s) => s.trim()).filter(Boolean);
  let cur: unknown = source;
  for (const part of parts) {
    if (cur === null || cur === undefined) return undefined;
    if (Array.isArray(cur)) {
      const idx = Number(part);
      if (!Number.isInteger(idx) || idx < 0 || idx >= cur.length) return undefined;
      cur = cur[idx];
    } else if (typeof cur === 'object') {
      if (part === '__proto__' || part === 'constructor' || part === 'prototype') return undefined;
      cur = (cur as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return cur;
}

async function sleepAbortable(ms: number): Promise<void> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (stopRequested) return;
    await new Promise((resolve) => setTimeout(resolve, Math.min(150, end - Date.now())));
  }
}

function isSimpleSafeRegex(pattern: string): boolean {
  if (!pattern || pattern.length > 200) return false;
  // Reject obvious nested quantifiers like (a+)+ or (a*)* to avoid backtracking stalls
  if (/\([^)]*[+*][^)]*\)[+*{]/.test(pattern)) return false;
  return true;
}

async function evaluateCondition(
  page: Page | null,
  left: string,
  operator: string,
  right: string
): Promise<boolean> {
  switch (operator) {
    case 'contains':
      return left.includes(right);
    case 'not_contains':
      return !left.includes(right);
    case 'equals':
      return left === right;
    case 'not_equals':
      return left !== right;
    case 'non_empty':
      return left.trim().length > 0;
    case 'element_exists': {
      if (!page || !right.trim()) return false;
      const count = await page.locator(right.trim()).count();
      return count > 0;
    }
    default:
      return false;
  }
}

export function getRpaRunStatus(): { active: RpaDebugRun | null; history: RpaDebugRun[] } {
  return {
    active: activeRun,
    history: runHistory,
  };
}

export function requestStopRpaRun(): boolean {
  if (activeRun && activeRun.status === 'running') {
    stopRequested = true;
    return true;
  }
  return false;
}

export interface RunRpaInput {
  processId?: string | null;
  processName: string;
  profileId: string;
  actions: RpaAction[];
  onError?: RpaOnErrorPolicy;
  retryCount?: number;
  afterTab?: RpaAfterTabPolicy;
  afterBrowser?: RpaAfterBrowserPolicy;
  speed?: number;
  targetUrl?: string;
}

interface ExecContext {
  profileId: string;
  run: RpaDebugRun;
  onError: RpaOnErrorPolicy;
  retryCount: number;
  speed: number;
  networkLog: { type: 'request' | 'response'; url: string; method?: string; status?: number; at: string }[];
  reqListener: ((req: Request) => void) | null;
  resListener: ((res: Response) => void) | null;
  listenerPage: Page | null;
  executedCount: number;
  loopExitFlag: boolean;
}

function detachListeners(ctx: ExecContext): void {
  if (ctx.listenerPage) {
    if (ctx.reqListener) {
      ctx.listenerPage.off('request', ctx.reqListener);
      ctx.reqListener = null;
    }
    if (ctx.resListener) {
      ctx.listenerPage.off('response', ctx.resListener);
      ctx.resListener = null;
    }
    ctx.listenerPage = null;
  }
}

async function ensureSession(profileId: string, initialUrl?: string) {
  let session = getActiveBrowserSession(profileId);
  if (!session) {
    await launchProfile(profileId, { mode: 'headless', initialUrl: initialUrl || undefined });
    session = getActiveBrowserSession(profileId);
  }
  if (!session) {
    throw new Error('Could not establish an active browser session for the selected profile.');
  }
  return session;
}

async function runSingleAction(
  ctx: ExecContext,
  action: RpaAction
): Promise<{
  output?: string;
  screenshotBase64?: string;
  configRequired?: boolean;
  storedValue?: string;
}> {
  const vars = ctx.run.variables;
  const timeout = paramNum(action, 'timeoutMs', 15000, 1000, 45000);

  const requireSession = async () => ensureSession(ctx.profileId);

  switch (action.type) {
    // --- Web actions ---
    case 'new_tab': {
      const session = await requireSession();
      const url = paramStr(action, 'url', vars, action.value).trim();
      const page = await session.context.newPage();
      session.setPage(page);
      if (url) {
        const check = isSafePublicTargetUrl(url);
        if (!check.ok) throw new Error(check.reason);
        await assertPublicResolvedHost(check.url);
        await page.goto(check.url.toString(), { waitUntil: 'domcontentloaded', timeout });
      }
      const title = await page.title().catch(() => '');
      session.setPageMeta(page.url(), title);
      vars.current_url = page.url();
      return { output: `Opened new tab (${session.context.pages().length} open)${url ? ` → ${page.url()}` : ''}` };
    }
    case 'close_tab': {
      const session = await requireSession();
      const pages = session.context.pages();
      const idxRaw = paramStr(action, 'index', vars).trim();
      const targetPage = idxRaw ? pages[Number(idxRaw)] : session.page;
      if (!targetPage) throw new Error(`Tab index "${idxRaw}" not found.`);
      await targetPage.close();
      const remaining = session.context.pages();
      if (remaining.length === 0) {
        const blank = await session.context.newPage();
        session.setPage(blank);
      } else {
        session.setPage(remaining[remaining.length - 1]);
      }
      session.setPageMeta(session.page.url(), await session.page.title().catch(() => ''));
      return { output: `Closed tab (${session.context.pages().length} remaining)` };
    }
    case 'close_other_tabs': {
      const session = await requireSession();
      let closed = 0;
      for (const p of session.context.pages()) {
        if (p !== session.page) {
          await p.close().catch(() => {});
          closed += 1;
        }
      }
      return { output: `Closed ${closed} other tab(s)` };
    }
    case 'switch_tab': {
      const session = await requireSession();
      const pages = session.context.pages();
      const matchUrl = paramStr(action, 'matchUrl', vars).trim().toLowerCase();
      let next: Page | undefined;
      if (matchUrl) {
        next = pages.find((p) => p.url().toLowerCase().includes(matchUrl));
      } else {
        const idx = paramNum(action, 'index', 0, 0, Math.max(0, pages.length - 1));
        next = pages[Math.floor(idx)];
      }
      if (!next) throw new Error('Matching tab not found.');
      await next.bringToFront();
      session.setPage(next);
      session.setPageMeta(next.url(), await next.title().catch(() => ''));
      vars.current_url = next.url();
      return { output: `Switched to tab: ${next.url()}` };
    }
    case 'access_website':
    case 'nav': {
      const url = paramStr(action, 'url', vars, interpolate(action.value, vars)).trim();
      if (!url) throw new Error('Target URL is required.');
      const check = isSafePublicTargetUrl(url);
      if (!check.ok) throw new Error(check.reason);
      await assertPublicResolvedHost(check.url);
      const session = await ensureSession(ctx.profileId);
      const waitUntilRaw = paramStr(action, 'waitUntil', vars, 'domcontentloaded');
      const waitUntil =
        waitUntilRaw === 'load' || waitUntilRaw === 'networkidle' ? waitUntilRaw : 'domcontentloaded';
      const resp = await session.page.goto(check.url.toString(), { waitUntil, timeout });
      const finalUrl = session.page.url();
      const title = await session.page.title().catch(() => '');
      session.setPageMeta(finalUrl, title);
      vars.current_url = finalUrl;
      vars.page_title = title;
      const status = resp?.status() ?? null;
      return {
        output: `Loaded ${finalUrl} (HTTP ${status ?? '—'}) · Title: "${title}"`,
        storedValue: finalUrl,
      };
    }
    case 'refresh_page': {
      const session = await requireSession();
      const resp = await session.page.reload({ waitUntil: 'domcontentloaded', timeout });
      session.setPageMeta(session.page.url(), await session.page.title().catch(() => ''));
      return { output: `Refreshed ${session.page.url()} (HTTP ${resp?.status() ?? '—'})` };
    }
    case 'go_back': {
      const session = await requireSession();
      await session.page.goBack({ waitUntil: 'domcontentloaded', timeout });
      session.setPageMeta(session.page.url(), await session.page.title().catch(() => ''));
      vars.current_url = session.page.url();
      return { output: `Navigated back to ${session.page.url()}` };
    }
    case 'screenshot': {
      const session = await requireSession();
      const fullPage = paramBool(action, 'fullPage', false);
      const selector = paramStr(action, 'selector', vars).trim();
      const buf = selector
        ? await session.page.locator(selector).first().screenshot({ type: 'png', timeout })
        : await session.page.screenshot({ type: 'png', fullPage, timeout });
      const kb = Math.max(1, Math.round(buf.length / 1024));
      return {
        output: `Captured PNG screenshot (${kb} KB)${fullPage ? ' [full page]' : ''}`,
        screenshotBase64: buf.toString('base64'),
      };
    }
    case 'hover': {
      const session = await requireSession();
      const selector = paramStr(action, 'selector', vars, interpolate(action.selector, vars)).trim();
      if (!selector) throw new Error('CSS selector is required for Hover.');
      await session.page.locator(selector).first().hover({ timeout });
      return { output: `Hovered "${selector}"` };
    }
    case 'dropdown': {
      const session = await requireSession();
      const selector = paramStr(action, 'selector', vars, interpolate(action.selector, vars)).trim();
      const value = paramStr(action, 'value', vars, interpolate(action.value, vars));
      if (!selector) throw new Error('CSS selector is required for Drop-down.');
      const selected = await session.page.locator(selector).first().selectOption(value, { timeout });
      return { output: `Selected [${selected.join(', ')}] in "${selector}"` };
    }
    case 'focus': {
      const session = await requireSession();
      const selector = paramStr(action, 'selector', vars, interpolate(action.selector, vars)).trim();
      if (!selector) throw new Error('CSS selector is required for Focus.');
      await session.page.locator(selector).first().focus({ timeout });
      return { output: `Focused "${selector}"` };
    }
    case 'click': {
      const session = await requireSession();
      const selector = paramStr(action, 'selector', vars, interpolate(action.selector, vars)).trim();
      if (!selector) throw new Error('CSS selector is required for Click.');
      const btnRaw = paramStr(action, 'button', vars, 'left');
      const button = btnRaw === 'right' || btnRaw === 'middle' ? btnRaw : 'left';
      const clickCount = Math.floor(paramNum(action, 'clickCount', 1, 1, 3));
      await session.page.locator(selector).first().click({ button, clickCount, timeout });
      session.setPageMeta(session.page.url(), await session.page.title().catch(() => ''));
      vars.current_url = session.page.url();
      return { output: `Clicked "${selector}" (${button}×${clickCount})` };
    }
    case 'input': {
      const session = await requireSession();
      const selector = paramStr(action, 'selector', vars, interpolate(action.selector, vars)).trim();
      const value = paramStr(action, 'value', vars, interpolate(action.value, vars));
      if (!selector) throw new Error('CSS selector is required for Input.');
      const clearFirst = paramBool(action, 'clearFirst', true);
      const delay = paramNum(action, 'delayMs', 0, 0, 250);
      const loc = session.page.locator(selector).first();
      if (clearFirst && delay === 0) {
        await loc.fill(value, { timeout });
      } else {
        if (clearFirst) await loc.fill('', { timeout });
        await loc.pressSequentially(value, { delay, timeout });
      }
      return { output: `Entered ${value.length} char(s) into "${selector}"` };
    }
    case 'scroll': {
      const session = await requireSession();
      const selector = paramStr(action, 'selector', vars).trim();
      if (selector) {
        await session.page.locator(selector).first().scrollIntoViewIfNeeded({ timeout });
        return { output: `Scrolled "${selector}" into view` };
      }
      const scrollY = paramNum(action, 'scrollY', Number(action.value) || 600, -20000, 20000);
      const scrollX = paramNum(action, 'scrollX', 0, -20000, 20000);
      const behavior = paramStr(action, 'behavior', vars, 'instant') === 'smooth' ? 'smooth' : 'instant';
      const pos = await session.page.evaluate(
        ({ dx, dy, beh }) => {
          window.scrollBy({ left: dx, top: dy, behavior: beh as ScrollBehavior });
          return { x: Math.round(window.scrollX), y: Math.round(window.scrollY), h: document.documentElement.scrollHeight };
        },
        { dx: scrollX, dy: scrollY, beh: behavior }
      );
      return { output: `Scrolled to (${pos.x}, ${pos.y}) / ${pos.h}px` };
    }
    case 'input_file': {
      const session = await requireSession();
      const selector = paramStr(action, 'selector', vars, interpolate(action.selector, vars)).trim();
      const fileName = paramStr(action, 'fileName', vars, action.value).trim();
      if (!selector || !fileName) throw new Error('Selector and filename (inside data/uploads/) are required.');
      const resolved = resolveSafeFile(UPLOADS_DIR, fileName);
      if (!fs.existsSync(resolved)) {
        throw new Error(`Upload file "${path.basename(resolved)}" not found in data/uploads/.`);
      }
      await session.page.locator(selector).first().setInputFiles(resolved, { timeout });
      return { output: `Attached "${path.basename(resolved)}" to "${selector}"` };
    }
    case 'eval_js': {
      const session = await requireSession();
      const script = paramStr(action, 'script', vars, action.value).trim();
      if (!script) throw new Error('JavaScript snippet is required.');
      const result = await session.page.evaluate((code) => {
        // Executed strictly inside the isolated browser tab context, never Node.
        const fn = new Function(code);
        return fn();
      }, script);
      const serialized =
        result === undefined
          ? 'undefined'
          : typeof result === 'string'
            ? result
            : JSON.stringify(result);
      return { output: `Result: ${serialized.slice(0, 300)}`, storedValue: serialized };
    }

    // --- Keyboard actions ---
    case 'keys':
    case 'key': {
      const session = await requireSession();
      const key = paramStr(action, 'key', vars, interpolate(action.value, vars) || 'Enter');
      const mode = paramStr(action, 'mode', vars, 'press');
      const delay = paramNum(action, 'delayMs', 20, 0, 200);
      if (mode === 'type') {
        await session.page.keyboard.type(key, { delay });
        return { output: `Typed "${key}"` };
      }
      await session.page.keyboard.press(key);
      return { output: `Pressed key "${key}"` };
    }
    case 'key_combo': {
      const session = await requireSession();
      const combo = paramStr(action, 'combo', vars, interpolate(action.value, vars) || 'Control+A').trim();
      await session.page.keyboard.press(combo);
      return { output: `Sent key combination "${combo}"` };
    }

    // --- Waits ---
    case 'wait_time':
    case 'wait': {
      const baseMs = paramNum(action, 'ms', Number(action.value) || 1000, 0, MAX_WAIT_MS);
      const scaled = Math.max(0, Math.min(MAX_WAIT_MS, Math.round(baseMs / Math.max(0.25, ctx.speed))));
      await sleepAbortable(scaled);
      return { output: `Waited ${scaled} ms (speed ${ctx.speed}×)` };
    }
    case 'wait_element': {
      const session = await requireSession();
      const selector = paramStr(action, 'selector', vars, interpolate(action.selector, vars)).trim();
      if (!selector) throw new Error('CSS selector is required.');
      const stateRaw = paramStr(action, 'state', vars, 'visible');
      const state = stateRaw === 'attached' || stateRaw === 'hidden' ? stateRaw : 'visible';
      await session.page.locator(selector).first().waitFor({ state, timeout });
      return { output: `Element "${selector}" is ${state}` };
    }
    case 'wait_request_finish': {
      const session = await requireSession();
      const urlPattern = paramStr(action, 'urlPattern', vars).trim();
      if (urlPattern) {
        await session.page.waitForResponse((r) => r.url().includes(urlPattern), { timeout });
        return { output: `Response matching "${urlPattern}" completed` };
      }
      await session.page.waitForLoadState('networkidle', { timeout });
      return { output: 'Network reached idle state' };
    }

    // --- Get data ---
    case 'get_url': {
      const session = await requireSession();
      const url = session.page.url();
      vars.current_url = url;
      return { output: `URL: ${url}`, storedValue: url };
    }
    case 'get_clipboard': {
      const session = await requireSession();
      const clip = await session.page.evaluate(async () => {
        try {
          return await navigator.clipboard.readText();
        } catch {
          return '';
        }
      });
      return {
        output: clip ? `Clipboard: "${clip.slice(0, 120)}"` : 'Clipboard empty or blocked by headless browser permissions.',
        storedValue: clip,
      };
    }
    case 'get_element': {
      const session = await requireSession();
      const selector = paramStr(action, 'selector', vars, interpolate(action.selector, vars)).trim();
      if (!selector) throw new Error('CSS selector is required.');
      const mode = paramStr(action, 'mode', vars, 'text');
      const loc = session.page.locator(selector);
      let extracted = '';
      if (mode === 'count') {
        extracted = String(await loc.count());
      } else if (mode === 'value') {
        extracted = await loc.first().inputValue({ timeout });
      } else if (mode === 'attribute') {
        const attr = paramStr(action, 'attribute', vars, 'href').trim();
        extracted = (await loc.first().getAttribute(attr, { timeout })) ?? '';
      } else {
        extracted = (await loc.first().innerText({ timeout })).trim();
      }
      return { output: `Captured ${extracted.length} char(s): "${extracted.slice(0, 160)}"`, storedValue: extracted };
    }
    case 'get_focused_element': {
      const session = await requireSession();
      const info = await session.page.evaluate(() => {
        const el = document.activeElement as HTMLInputElement | null;
        if (!el) return null;
        return {
          tag: el.tagName.toLowerCase(),
          id: el.id || null,
          name: el.getAttribute('name') || null,
          value: (el.value ?? el.textContent ?? '').slice(0, 160),
        };
      });
      const json = JSON.stringify(info);
      return { output: `Focused: ${json}`, storedValue: json };
    }
    case 'save_txt': {
      const filename = path.basename(paramStr(action, 'filename', vars, 'output.txt').trim()).replace(/[^a-zA-Z0-9._-]/g, '_') || 'output.txt';
      const content = paramStr(action, 'content', vars, action.value);
      if (Buffer.byteLength(content, 'utf-8') > MAX_EXPORT_BYTES) {
        throw new Error('Export content exceeds 1 MB limit.');
      }
      const target = resolveSafeFile(EXPORTS_DIR, filename);
      fs.writeFileSync(target, content, 'utf-8');
      ctx.run.exportedFiles.push({
        name: filename,
        sizeBytes: Buffer.byteLength(content, 'utf-8'),
        content,
        mime: 'text/plain;charset=utf-8',
      });
      return { output: `Prepared TXT export "${filename}" (${Buffer.byteLength(content, 'utf-8')} bytes)` };
    }
    case 'save_excel': {
      let filename = path.basename(paramStr(action, 'filename', vars, 'report.csv').trim()).replace(/[^a-zA-Z0-9._-]/g, '_') || 'report.csv';
      if (!filename.toLowerCase().endsWith('.csv')) filename += '.csv';
      const raw = paramStr(action, 'content', vars, action.value);
      const csv = convertToCsv(raw);
      if (Buffer.byteLength(csv, 'utf-8') > MAX_EXPORT_BYTES) {
        throw new Error('Export content exceeds 1 MB limit.');
      }
      const target = resolveSafeFile(EXPORTS_DIR, filename);
      fs.writeFileSync(target, csv, 'utf-8');
      ctx.run.exportedFiles.push({
        name: filename,
        sizeBytes: Buffer.byteLength(csv, 'utf-8'),
        content: csv,
        mime: 'text/csv;charset=utf-8',
      });
      return { output: `Prepared spreadsheet CSV "${filename}" (${Buffer.byteLength(csv, 'utf-8')} bytes)` };
    }
    case 'download_file': {
      const session = await requireSession();
      const selector = paramStr(action, 'selector', vars, interpolate(action.selector, vars)).trim();
      if (!selector) throw new Error('Download trigger selector is required.');
      ensureSubdir(EXPORTS_DIR);
      const [download] = await Promise.all([
        session.page.waitForEvent('download', { timeout }),
        session.page.locator(selector).first().click({ timeout }),
      ]);
      const suggested = path.basename(download.suggestedFilename()).replace(/[^a-zA-Z0-9._-]/g, '_') || 'download.bin';
      const savePath = resolveSafeFile(EXPORTS_DIR, suggested);
      await download.saveAs(savePath);
      const stat = fs.statSync(savePath);
      return { output: `Downloaded "${suggested}" (${stat.size} bytes) to data/exports/`, storedValue: suggested };
    }
    case 'import_txt':
    case 'import_excel': {
      const fileName = paramStr(action, 'fileName', vars, action.value).trim();
      if (!fileName) throw new Error('Filename inside data/uploads/ is required.');
      const resolved = resolveSafeFile(UPLOADS_DIR, fileName);
      if (!fs.existsSync(resolved)) {
        throw new Error(`File "${path.basename(resolved)}" not found in data/uploads/.`);
      }
      const content = fs.readFileSync(resolved, 'utf-8').slice(0, MAX_EXPORT_BYTES);
      return {
        output: `Loaded ${content.length} chars from "${path.basename(resolved)}"`,
        storedValue: content,
      };
    }
    case 'listen_requests': {
      const session = await requireSession();
      const filter = paramStr(action, 'urlFilter', vars).trim().toLowerCase();
      if (ctx.reqListener && ctx.listenerPage) {
        ctx.listenerPage.off('request', ctx.reqListener);
      }
      ctx.listenerPage = session.page;
      ctx.reqListener = (req: Request) => {
        if (ctx.networkLog.length >= 200) return;
        if (filter && !req.url().toLowerCase().includes(filter)) return;
        ctx.networkLog.push({ type: 'request', url: req.url(), method: req.method(), at: new Date().toISOString() });
      };
      session.page.on('request', ctx.reqListener);
      return { output: `Listening for outbound requests${filter ? ` matching "${filter}"` : ''}` };
    }
    case 'listen_responses': {
      const session = await requireSession();
      const filter = paramStr(action, 'urlFilter', vars).trim().toLowerCase();
      if (ctx.resListener && ctx.listenerPage) {
        ctx.listenerPage.off('response', ctx.resListener);
      }
      ctx.listenerPage = session.page;
      ctx.resListener = (res: Response) => {
        if (ctx.networkLog.length >= 200) return;
        if (filter && !res.url().toLowerCase().includes(filter)) return;
        ctx.networkLog.push({ type: 'response', url: res.url(), status: res.status(), at: new Date().toISOString() });
      };
      session.page.on('response', ctx.resListener);
      return { output: `Listening for HTTP responses${filter ? ` matching "${filter}"` : ''}` };
    }
    case 'stop_listening': {
      detachListeners(ctx);
      const snapshot = JSON.stringify(ctx.networkLog);
      const count = ctx.networkLog.length;
      ctx.networkLog = [];
      return { output: `Stopped listening (${count} events captured)`, storedValue: snapshot };
    }
    case 'get_cookie': {
      const session = await requireSession();
      const nameFilter = paramStr(action, 'nameFilter', vars).trim().toLowerCase();
      const url = session.page.url();
      const cookies = url && url.startsWith('http')
        ? await session.context.cookies([url])
        : await session.context.cookies();
      const filtered = nameFilter ? cookies.filter((c) => c.name.toLowerCase().includes(nameFilter)) : cookies;
      const json = JSON.stringify(filtered.map((c) => ({ name: c.name, value: c.value, domain: c.domain })));
      return { output: `Read ${filtered.length} cookie(s)`, storedValue: json };
    }
    case 'clear_cookie': {
      const session = await requireSession();
      const domain = paramStr(action, 'domain', vars).trim();
      if (domain) {
        const res = await clearProfileDomainCookies(ctx.profileId, domain);
        return { output: `Cleared ${res.removed} cookie(s) matching "${domain}"` };
      }
      await session.context.clearCookies();
      return { output: 'Cleared all cookies for this profile session' };
    }

    // --- Data processing ---
    case 'extract_txt': {
      const source = paramStr(action, 'source', vars);
      const pattern = paramStr(action, 'pattern', vars);
      const groupIdx = Math.floor(paramNum(action, 'group', 0, 0, 10));
      if (!isSimpleSafeRegex(pattern)) {
        throw new Error('Regex pattern is missing, too long, or contains unsafe nested quantifiers.');
      }
      const re = new RegExp(pattern);
      const match = re.exec(source);
      const result = match ? (match[groupIdx] ?? match[0] ?? '') : '';
      return { output: result ? `Matched: "${result.slice(0, 160)}"` : 'No match found', storedValue: result };
    }
    case 'convert_json': {
      const source = paramStr(action, 'source', vars).trim();
      const parsed = JSON.parse(source) as unknown;
      const formatted = JSON.stringify(parsed);
      return { output: `Parsed valid JSON (${formatted.length} chars)`, storedValue: formatted };
    }
    case 'extract_field': {
      const source = paramStr(action, 'source', vars).trim();
      const dotPath = paramStr(action, 'path', vars).trim();
      const parsed = JSON.parse(source) as unknown;
      const val = readJsonDotPath(parsed, dotPath);
      const str = val === undefined ? '' : typeof val === 'string' ? val : JSON.stringify(val);
      return { output: `${dotPath} → "${str.slice(0, 160)}"`, storedValue: str };
    }
    case 'random_extract': {
      const source = paramStr(action, 'source', vars);
      const sep = paramStr(action, 'separator', vars, 'newline');
      const items = (sep === 'comma' ? source.split(',') : source.split(/\r?\n/))
        .map((s) => s.trim())
        .filter(Boolean);
      if (items.length === 0) throw new Error('Source list contains no items.');
      const picked = items[crypto.randomInt(0, items.length)];
      return { output: `Picked "${picked}" from ${items.length} items`, storedValue: picked };
    }

    // --- Profile information ---
    case 'update_profile_remark': {
      const store = loadStore();
      const prof = store.browserProfiles.find((p) => p.id === ctx.profileId);
      if (!prof) throw new Error('Profile not found.');
      const remark = paramStr(action, 'remark', vars, action.value).trim();
      const append = paramBool(action, 'append', false);
      const next = append && prof.notes ? `${prof.notes} | ${remark}` : remark;
      updateProfile(ctx.profileId, { notes: next.slice(0, 240) });
      return { output: `Updated profile remark: "${next.slice(0, 80)}"` };
    }
    case 'update_profile_tag': {
      const store = loadStore();
      const prof = store.browserProfiles.find((p) => p.id === ctx.profileId);
      if (!prof) throw new Error('Profile not found.');
      const tag = paramStr(action, 'tag', vars, action.value).trim().replace(/[\[\]]/g, '');
      if (!tag) throw new Error('Tag name is required.');
      const marker = `[${tag}]`;
      const next = prof.notes.includes(marker) ? prof.notes : `${marker} ${prof.notes}`.trim();
      updateProfile(ctx.profileId, { notes: next.slice(0, 240) });
      return { output: `Applied profile tag ${marker}` };
    }

    // --- Process management ---
    case 'new_browser': {
      const url = paramStr(action, 'url', vars, action.value).trim();
      if (url) {
        const check = isSafePublicTargetUrl(url);
        if (!check.ok) throw new Error(check.reason);
        await assertPublicResolvedHost(check.url);
      }
      const existing = getActiveBrowserSession(ctx.profileId);
      if (!existing) {
        await launchProfile(ctx.profileId, { mode: 'headless', initialUrl: url || undefined });
        return { output: `Launched fresh browser session${url ? ` at ${url}` : ''}` };
      }
      const page = await existing.context.newPage();
      existing.setPage(page);
      if (url) {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout });
      }
      existing.setPageMeta(page.url(), await page.title().catch(() => ''));
      return { output: `Opened new page in active session${url ? ` → ${page.url()}` : ''}` };
    }
    case 'quit_browser': {
      detachListeners(ctx);
      await stopProfile(ctx.profileId);
      return { output: 'Closed browser session' };
    }

    // --- Config-required external connectors ---
    case 'get_email':
    case 'get_verification_code':
    case 'tool_2captcha':
    case 'tool_google_sheet':
    case 'tool_openai': {
      const allowedConnectorKeys = new Set(['IMAP_API_URL', 'OTP_WEBHOOK_URL']);
      const requestedEmailKey = paramStr(action, 'envKey', vars, 'IMAP_API_URL').trim();
      const requestedOtpKey = paramStr(action, 'envKey', vars, 'OTP_WEBHOOK_URL').trim();
      const envMap: Record<string, string> = {
        get_email: allowedConnectorKeys.has(requestedEmailKey) ? requestedEmailKey : 'IMAP_API_URL',
        get_verification_code: allowedConnectorKeys.has(requestedOtpKey) ? requestedOtpKey : 'OTP_WEBHOOK_URL',
        tool_2captcha: 'TWOCAPTCHA_API_KEY',
        tool_google_sheet: 'GOOGLE_SHEETS_ACCESS_TOKEN',
        tool_openai: 'OPENAI_API_KEY',
      };
      const envName = envMap[action.type];
      if (!process.env[envName]) {
        return {
          configRequired: true,
          output: `Configuration required: set server environment variable ${envName} to enable this integration.`,
        };
      }
      return {
        configRequired: true,
        output: `${envName} detected. Implement your provider-specific payload mapping in server/rpaEngine.ts for authorized production calls.`,
      };
    }

    default:
      throw new Error(`Unsupported step type: ${action.type}`);
  }
}

async function executeSequence(ctx: ExecContext, steps: RpaAction[], depth: number): Promise<void> {
  if (depth > MAX_RECURSION_DEPTH) {
    throw new Error(`Sub-process recursion limit (${MAX_RECURSION_DEPTH}) exceeded.`);
  }

  let i = 0;
  while (i < steps.length) {
    if (stopRequested) {
      ctx.run.status = 'stopped';
      return;
    }
    if (ctx.executedCount >= MAX_TOTAL_EXECUTED_STEPS) {
      throw new Error(`Execution safety cap reached (${MAX_TOTAL_EXECUTED_STEPS} steps).`);
    }

    const action = steps[i];
    ctx.run.currentStepIndex = i;
    const stepLabel = getOperationLabel(action.type, action.label);

    if (action.enabled === false) {
      ctx.run.skippedSteps += 1;
      ctx.run.results.push({
        stepId: action.id,
        index: i + 1,
        type: action.type,
        label: stepLabel,
        status: 'skipped',
        durationMs: 0,
        output: 'Disabled step skipped',
        timestamp: new Date().toISOString(),
      });
      i += 1;
      continue;
    }

    // Handle structured flow control
    if (action.type === 'exit_loop') {
      ctx.loopExitFlag = true;
      ctx.run.completedSteps += 1;
      ctx.run.results.push({
        stepId: action.id,
        index: i + 1,
        type: action.type,
        label: stepLabel,
        status: 'success',
        durationMs: 0,
        output: 'Exited enclosing loop',
        timestamp: new Date().toISOString(),
      });
      return;
    }

    if (action.type === 'if_statement') {
      const start = Date.now();
      const left = paramStr(action, 'left', ctx.run.variables);
      const op = paramStr(action, 'operator', ctx.run.variables, 'contains');
      const right = paramStr(action, 'right', ctx.run.variables);
      const skipN = Math.floor(paramNum(action, 'skipStepsIfFalse', 1, 1, 50));
      const session = getActiveBrowserSession(ctx.profileId);
      const passed = await evaluateCondition(session?.page ?? null, left, op, right);
      ctx.run.completedSteps += 1;
      ctx.run.results.push({
        stepId: action.id,
        index: i + 1,
        type: action.type,
        label: stepLabel,
        status: 'success',
        durationMs: Date.now() - start,
        output: passed ? 'Condition TRUE — continuing' : `Condition FALSE — skipping next ${skipN} step(s)`,
        timestamp: new Date().toISOString(),
      });
      i += passed ? 1 : 1 + skipN;
      continue;
    }

    if (action.type === 'for_times' || action.type === 'for_elements' || action.type === 'for_data' || action.type === 'while_loop') {
      const blockSize = Math.floor(paramNum(action, 'blockSize', 1, 1, 30));
      const body = steps.slice(i + 1, i + 1 + blockSize);
      const start = Date.now();

      if (action.type === 'for_times') {
        const count = Math.floor(paramNum(action, 'count', 1, 0, MAX_LOOP_ITERATIONS));
        for (let iter = 0; iter < count; iter += 1) {
          if (stopRequested) break;
          ctx.run.variables.loop_index = String(iter);
          await executeSequence(ctx, body, depth);
          if (ctx.loopExitFlag) {
            ctx.loopExitFlag = false;
            break;
          }
        }
        ctx.run.results.push({
          stepId: action.id,
          index: i + 1,
          type: action.type,
          label: stepLabel,
          status: 'success',
          durationMs: Date.now() - start,
          output: `Completed ${count} iteration(s) over ${body.length} step(s)`,
          timestamp: new Date().toISOString(),
        });
      } else if (action.type === 'for_elements') {
        const session = await ensureSession(ctx.profileId);
        const selector = paramStr(action, 'selector', ctx.run.variables, action.selector).trim();
        const maxIter = Math.floor(paramNum(action, 'maxIterations', 10, 0, MAX_LOOP_ITERATIONS));
        const total = selector ? await session.page.locator(selector).count() : 0;
        const count = Math.min(total, maxIter);
        if (action.outputVar) ctx.run.variables[action.outputVar] = String(total);
        for (let iter = 0; iter < count; iter += 1) {
          if (stopRequested) break;
          ctx.run.variables.loop_index = String(iter);
          ctx.run.variables.loop_count = String(total);
          await executeSequence(ctx, body, depth);
          if (ctx.loopExitFlag) {
            ctx.loopExitFlag = false;
            break;
          }
        }
        ctx.run.results.push({
          stepId: action.id,
          index: i + 1,
          type: action.type,
          label: stepLabel,
          status: 'success',
          durationMs: Date.now() - start,
          output: `Looped ${count}/${total} matched elements for "${selector}"`,
          outputVar: action.outputVar || undefined,
          timestamp: new Date().toISOString(),
        });
      } else if (action.type === 'for_data') {
        const source = paramStr(action, 'source', ctx.run.variables);
        const maxIter = Math.floor(paramNum(action, 'maxIterations', 20, 0, MAX_LOOP_ITERATIONS));
        let items: string[] = [];
        try {
          const parsed = JSON.parse(source) as unknown;
          if (Array.isArray(parsed)) {
            items = parsed.map((x) => (typeof x === 'string' ? x : JSON.stringify(x)));
          }
        } catch {
          items = source.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
        }
        const bounded = items.slice(0, maxIter);
        for (let iter = 0; iter < bounded.length; iter += 1) {
          if (stopRequested) break;
          ctx.run.variables.loop_index = String(iter);
          ctx.run.variables.loop_item = bounded[iter];
          await executeSequence(ctx, body, depth);
          if (ctx.loopExitFlag) {
            ctx.loopExitFlag = false;
            break;
          }
        }
        ctx.run.results.push({
          stepId: action.id,
          index: i + 1,
          type: action.type,
          label: stepLabel,
          status: 'success',
          durationMs: Date.now() - start,
          output: `Iterated ${bounded.length} data item(s)`,
          timestamp: new Date().toISOString(),
        });
      } else {
        const op = paramStr(action, 'operator', ctx.run.variables, 'not_equals');
        const maxIter = Math.floor(paramNum(action, 'maxIterations', 5, 1, MAX_WHILE_ITERATIONS));
        let ran = 0;
        while (ran < maxIter && !stopRequested) {
          const left = paramStr(action, 'left', ctx.run.variables);
          const right = paramStr(action, 'right', ctx.run.variables);
          const session = getActiveBrowserSession(ctx.profileId);
          const cond = await evaluateCondition(session?.page ?? null, left, op, right);
          if (!cond) break;
          ctx.run.variables.loop_index = String(ran);
          await executeSequence(ctx, body, depth);
          ran += 1;
          if (ctx.loopExitFlag) {
            ctx.loopExitFlag = false;
            break;
          }
        }
        ctx.run.results.push({
          stepId: action.id,
          index: i + 1,
          type: action.type,
          label: stepLabel,
          status: 'success',
          durationMs: Date.now() - start,
          output: `While loop finished after ${ran} iteration(s)`,
          timestamp: new Date().toISOString(),
        });
      }

      ctx.run.completedSteps += 1;
      i += 1 + blockSize;
      continue;
    }

    if (action.type === 'run_process') {
      const targetId = paramStr(action, 'processId', ctx.run.variables, action.value).trim();
      const target = loadStore().rpaRecordings.find((r) => r.id === targetId);
      if (!target) {
        const err = `Sub-process "${targetId}" not found.`;
        if (ctx.onError === 'stop') throw new Error(err);
        ctx.run.failedSteps += 1;
        ctx.run.results.push({
          stepId: action.id,
          index: i + 1,
          type: action.type,
          label: stepLabel,
          status: 'error',
          durationMs: 0,
          error: err,
          timestamp: new Date().toISOString(),
        });
      } else {
        await executeSequence(ctx, target.actions, depth + 1);
        ctx.run.completedSteps += 1;
        ctx.run.results.push({
          stepId: action.id,
          index: i + 1,
          type: action.type,
          label: stepLabel,
          status: 'success',
          durationMs: 0,
          output: `Executed sub-process "${target.name}" (${target.actions.length} steps)`,
          timestamp: new Date().toISOString(),
        });
      }
      i += 1;
      continue;
    }

    // Standard step with On-Error retry policy
    const maxAttempts = ctx.onError === 'retry' ? Math.max(2, Math.min(4, ctx.retryCount + 1)) : 1;
    let attempt = 0;
    let succeeded = false;
    let lastError = '';
    const start = Date.now();

    while (attempt < maxAttempts && !stopRequested) {
      attempt += 1;
      ctx.executedCount += 1;
      try {
        const out = await runSingleAction(ctx, action);
        if (out.configRequired) {
          ctx.run.results.push({
            stepId: action.id,
            index: i + 1,
            type: action.type,
            label: stepLabel,
            status: 'config-required',
            durationMs: Date.now() - start,
            output: out.output,
            error: out.output ?? 'Configuration required',
            attempts: attempt,
            timestamp: new Date().toISOString(),
          });
          ctx.run.skippedSteps += 1;
          succeeded = true;
          break;
        }
        if (action.outputVar && out.storedValue !== undefined) {
          ctx.run.variables[action.outputVar] = out.storedValue;
        }
        ctx.run.completedSteps += 1;
        ctx.run.results.push({
          stepId: action.id,
          index: i + 1,
          type: action.type,
          label: stepLabel,
          status: attempt > 1 ? 'retried' : 'success',
          durationMs: Date.now() - start,
          output: out.output,
          outputVar: action.outputVar || undefined,
          screenshotBase64: out.screenshotBase64,
          attempts: attempt,
          timestamp: new Date().toISOString(),
        });
        succeeded = true;
        break;
      } catch (err) {
        lastError = err instanceof Error ? err.message : 'Step execution failed.';
        if (attempt < maxAttempts) {
          await sleepAbortable(400);
        }
      }
    }

    if (!succeeded) {
      ctx.run.failedSteps += 1;
      ctx.run.results.push({
        stepId: action.id,
        index: i + 1,
        type: action.type,
        label: stepLabel,
        status: 'error',
        durationMs: Date.now() - start,
        error: lastError,
        attempts: attempt,
        timestamp: new Date().toISOString(),
      });
      if (ctx.onError === 'stop') {
        throw new Error(`Step ${i + 1} (${stepLabel}) failed: ${lastError}`);
      }
    }

    i += 1;
  }
}

export async function startRpaDebugRun(input: RunRpaInput): Promise<RpaDebugRun> {
  if (activeRun && activeRun.status === 'running') {
    throw new Error('Another RPA process is already running. Stop it before starting a new run.');
  }
  const store = loadStore();
  const profile = store.browserProfiles.find((p) => p.id === input.profileId);
  if (!profile) {
    throw new Error('Selected browser profile not found. Create or choose a profile in Browsers.');
  }

  stopRequested = false;
  const run: RpaDebugRun = {
    runId: crypto.randomUUID(),
    processId: input.processId ?? null,
    processName: input.processName || 'Untitled Process',
    profileId: profile.id,
    profileName: profile.name,
    status: 'running',
    startedAt: new Date().toISOString(),
    finishedAt: null,
    totalSteps: input.actions.length,
    completedSteps: 0,
    failedSteps: 0,
    skippedSteps: 0,
    currentStepIndex: 0,
    variables: input.targetUrl ? { target_url: input.targetUrl } : {},
    results: [],
    exportedFiles: [],
    error: null,
  };
  activeRun = run;

  const ctx: ExecContext = {
    profileId: profile.id,
    run,
    onError: input.onError ?? 'skip',
    retryCount: Math.max(1, Math.min(3, input.retryCount ?? 1)),
    speed: Math.max(0.25, Math.min(8, input.speed ?? 1)),
    networkLog: [],
    reqListener: null,
    resListener: null,
    listenerPage: null,
    executedCount: 0,
    loopExitFlag: false,
  };

  appendLog('INFO', 'RPA Engine', `Started process "${run.processName}" on profile "${profile.name}" (${input.actions.length} steps).`);

  try {
    await executeSequence(ctx, input.actions, 0);
    if (stopRequested) {
      run.status = 'stopped';
    } else if (run.failedSteps > 0 && ctx.onError === 'stop') {
      run.status = 'failed';
    } else {
      run.status = 'completed';
    }
  } catch (err) {
    run.status = 'failed';
    run.error = err instanceof Error ? err.message : 'Process failed.';
    appendLog('ERROR', 'RPA Engine', `"${run.processName}" stopped with error: ${run.error}`);
  } finally {
    detachListeners(ctx);

    // Apply After Task Completes policies
    const session = getActiveBrowserSession(profile.id);
    if (session && input.afterTab === 'clear' && input.afterBrowser !== 'quit') {
      try {
        const blank = await session.context.newPage();
        for (const p of session.context.pages()) {
          if (p !== blank) await p.close().catch(() => {});
        }
        session.setPage(blank);
        session.setPageMeta(blank.url(), '');
      } catch {
        // best effort cleanup
      }
    }
    if (input.afterBrowser === 'quit' && getActiveBrowserSession(profile.id)) {
      await stopProfile(profile.id).catch(() => {});
    }

    run.finishedAt = new Date().toISOString();

    if (input.processId) {
      const freshStore = loadStore();
      const rec = freshStore.rpaRecordings.find((r) => r.id === input.processId);
      if (rec) {
        rec.lastPlayedAt = run.finishedAt;
        saveStore(freshStore);
      }
    }

    runHistory.unshift({ ...run, exportedFiles: run.exportedFiles.map((f) => ({ ...f })) });
    if (runHistory.length > MAX_SAVED_RUNS) {
      runHistory.length = MAX_SAVED_RUNS;
    }

    appendLog(
      run.status === 'completed' ? 'SUCCESS' : run.status === 'stopped' ? 'WARNING' : 'ERROR',
      'RPA Engine',
      `Finished "${run.processName}": ${run.completedSteps} ok, ${run.failedSteps} failed, ${run.skippedSteps} skipped.`
    );
  }

  return run;
}
