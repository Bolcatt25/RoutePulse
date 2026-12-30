import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { chromium, firefox, type BrowserContext, type Page } from 'playwright';
import type {
  AccessibilityAuditResult,
  AccessibilityIssue,
  BrowserCommandRecord,
  BrowserCommandType,
  BrowserDashboardSummary,
  BrowserProfile,
  CookieEntry,
  DetectedBrowserInfo,
  ManagedBrowserId,
  ProfileAdvancedConfig,
  ProfileCustomProxy,
  ProfileExtensionMode,
  ProfileFingerprintConfig,
  ProfileOs,
  ProfilePlatformAccount,
  ProfileProxyMode,
  ProxyRecord,
  StoredBrowserProfile,
} from '../shared/types.ts';
import { createDefaultProfileFingerprint } from '../shared/extensionsCatalog.ts';
import { appendLog, DATA_DIR, loadStore, saveStore } from './store.ts';
import {
  assertPublicResolvedHost,
  isPrivateOrBlockedIp,
  isSafePublicTargetUrl,
  pickNextProxy,
} from './proxyService.ts';

const PROFILES_ROOT = path.join(DATA_DIR, 'profiles');
const MAX_COMMAND_HISTORY = 200;

interface ActiveSession {
  profileId: string;
  browserId: ManagedBrowserId;
  context: BrowserContext;
  page: Page;
  mode: 'visible' | 'headless';
  proxyLabel: string | null;
  startedAt: string;
  lockPath: string;
  currentUrl: string | null;
  currentTitle: string | null;
  lastError: string | null;
  pid: number | null;
}

function buildPlaywrightProxy(proxy: ProxyRecord): {
  server: string;
  username?: string;
  password?: string;
} {
  if (!Number.isInteger(proxy.port) || proxy.port < 1 || proxy.port > 65535) {
    throw new Error('Selected proxy has an invalid port.');
  }
  if (isPrivateOrBlockedIp(proxy.ip)) {
    throw new Error('Selected proxy points to a private or restricted IP address.');
  }
  const protocol = ['http', 'https', 'socks4', 'socks5'].includes(proxy.primaryProtocol)
    ? proxy.primaryProtocol
    : 'http';
  const host = proxy.ip.includes(':') && !proxy.ip.startsWith('[') ? `[${proxy.ip}]` : proxy.ip;
  return {
    server: `${protocol}://${host}:${proxy.port}`,
    ...(proxy.username ? { username: proxy.username } : {}),
    ...(proxy.password ? { password: proxy.password } : {}),
  };
}

function formatProxyLabel(proxy: ProxyRecord): string {
  return `${proxy.primaryProtocol.toUpperCase()} ${proxy.hostPort} · ${proxy.country || '—'} (${proxy.status})`;
}

const activeSessions = new Map<string, ActiveSession>();
const lastErrors = new Map<string, string>();

function ensureProfilesRoot(): void {
  if (!fs.existsSync(PROFILES_ROOT)) {
    fs.mkdirSync(PROFILES_ROOT, { recursive: true });
  }
}

export function resolveSafeProfileDir(storageDirName: string): string {
  ensureProfilesRoot();
  const safeName = path.basename(storageDirName).replace(/[^a-zA-Z0-9._-]/g, '');
  if (!safeName) {
    throw new Error('Invalid profile directory identifier.');
  }
  const resolved = path.resolve(PROFILES_ROOT, safeName);
  if (!resolved.startsWith(PROFILES_ROOT + path.sep)) {
    throw new Error('Profile directory path escapes allowed storage root.');
  }
  return resolved;
}

function getLockFilePath(profileDir: string): string {
  return path.join(profileDir, '.routepulse.lock');
}

function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function isProfileLocked(profileDir: string, profileId: string): boolean {
  if (activeSessions.has(profileId)) return true;
  const lockPath = getLockFilePath(profileDir);
  if (!fs.existsSync(lockPath)) return false;
  try {
    const raw = JSON.parse(fs.readFileSync(lockPath, 'utf-8')) as { pid?: number };
    if (typeof raw.pid === 'number' && !isPidAlive(raw.pid)) {
      fs.unlinkSync(lockPath);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function acquireLock(profileDir: string, profileId: string): string {
  if (!fs.existsSync(profileDir)) {
    fs.mkdirSync(profileDir, { recursive: true });
  }
  const lockPath = getLockFilePath(profileDir);
  if (isProfileLocked(profileDir, profileId)) {
    throw new Error('Profile directory is currently locked by another active browser session.');
  }
  const payload = JSON.stringify({
    profileId,
    pid: process.pid,
    acquiredAt: new Date().toISOString(),
  });
  fs.writeFileSync(lockPath, payload, { encoding: 'utf-8', flag: 'wx' });
  return lockPath;
}

function releaseLock(lockPath: string): void {
  try {
    if (fs.existsSync(lockPath)) {
      fs.unlinkSync(lockPath);
    }
  } catch {
    // Best-effort cleanup
  }
}

function getDirectorySizeBytes(dirPath: string): number {
  if (!fs.existsSync(dirPath)) return 0;
  let total = 0;
  const stack: string[] = [dirPath];
  let visited = 0;
  while (stack.length > 0 && visited < 4000) {
    const current = stack.pop()!;
    visited += 1;
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      try {
        if (entry.isDirectory()) {
          stack.push(full);
        } else if (entry.isFile()) {
          total += fs.statSync(full).size;
        }
      } catch {
        // ignore transient cache files
      }
    }
  }
  return total;
}

export function isDisplayAvailable(): boolean {
  if (process.platform === 'win32' || process.platform === 'darwin') return true;
  return Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY);
}

function firstExistingPath(candidates: string[]): string | null {
  for (const p of candidates) {
    if (!p) continue;
    try {
      if (fs.existsSync(p) && fs.statSync(p).isFile()) {
        return p;
      }
    } catch {
      // skip inaccessible paths
    }
  }
  return null;
}

function resolveBrandingDir(): string | null {
  const candidates = [
    process.env.ROUTEPULSE_ASSETS_DIR || '',
    path.resolve(process.cwd(), 'assets', 'branding'),
  ].filter(Boolean);
  for (const dir of candidates) {
    try {
      if (fs.existsSync(dir)) return dir;
    } catch {
      // skip inaccessible dirs
    }
  }
  return null;
}

function resolveChromiumExtensionDir(): string | null {
  const brandingDir = resolveBrandingDir();
  if (!brandingDir) return null;
  const extDir = path.join(brandingDir, 'chromium-extension');
  if (fs.existsSync(path.join(extDir, 'manifest.json'))) {
    return extDir;
  }
  return null;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function loadRoutePulseLogoSvg(): string {
  const brandingDir = resolveBrandingDir();
  if (brandingDir) {
    const svgPath = path.join(brandingDir, 'routepulse-logo.svg');
    try {
      if (fs.existsSync(svgPath)) return fs.readFileSync(svgPath, 'utf8');
    } catch {
      // fall through to inline fallback
    }
  }
  return `<svg width="64" height="64" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg"><rect x="0.5" y="0.5" width="31" height="31" rx="7.5" fill="#0F172A" stroke="#1E293B"/><path d="M7 18H11.5L14 11L18 22L20.8 16H25" stroke="#2DD4BF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="25" cy="16" r="1.8" fill="#FFFFFF"/></svg>`;
}

function buildBrandedLaunchHtml(profileName: string, browserName: string, proxyLabel: string | null): string {
  const svg = loadRoutePulseLogoSvg();
  const faviconData = `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
  const safeProfile = escapeHtml(profileName);
  const safeBrowser = escapeHtml(browserName);
  const safeProxy = escapeHtml(proxyLabel || 'Direct connection');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>RoutePulse · ${safeProfile}</title>
  <link rel="icon" type="image/svg+xml" href="${faviconData}" />
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0B0F17;color:#E2E8F0;padding:24px}
    .card{max-width:440px;width:100%;background:#111827;border:1px solid #1E293B;border-radius:16px;padding:32px;text-align:center;box-shadow:0 20px 50px rgba(0,0,0,.45)}
    .logo{width:64px;height:64px;margin:0 auto 18px;display:block}
    .logo svg{width:64px;height:64px;display:block}
    h1{font-size:20px;font-weight:700;letter-spacing:-.02em;color:#F8FAFC}
    .sub{margin-top:6px;font-size:13px;color:#94A3B8}
    .meta{margin-top:22px;display:grid;gap:8px;text-align:left;background:#0B0F17;border:1px solid #1E293B;border-radius:10px;padding:12px 14px;font-size:12px}
    .row{display:flex;justify-content:space-between;gap:12px}
    .k{color:#64748B}
    .v{color:#E2E8F0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;text-align:right;word-break:break-all}
    .status{margin-top:18px;font-size:12px;color:#2DD4BF;font-weight:600}
    .copy{margin-top:16px;font-size:11px;color:#475569}
  </style>
</head>
<body>
  <div class="card">
    <div class="logo">${svg}</div>
    <h1>RoutePulse Task Browser</h1>
    <p class="sub">Isolated session window ready for authorized tasks.</p>
    <div class="meta">
      <div class="row"><span class="k">Profile</span><span class="v">${safeProfile}</span></div>
      <div class="row"><span class="k">Engine</span><span class="v">${safeBrowser}</span></div>
      <div class="row"><span class="k">Network</span><span class="v">${safeProxy}</span></div>
    </div>
    <div class="status">Ready — waiting for task navigation</div>
    <div class="copy">Copyright &copy; 2026 Route Pulse. All Rights Reserved.</div>
  </div>
</body>
</html>`;
}

function findPlaywrightBinary(pattern: 'chromium' | 'firefox'): string | null {
  const roots = [
    process.env.ROUTEPULSE_BROWSERS_PATH || '',
    process.env.PLAYWRIGHT_BROWSERS_PATH || '',
    path.resolve(process.cwd(), 'vendor', 'ms-playwright'),
    '/ms-playwright',
    path.join(process.env.HOME || '', '.cache', 'ms-playwright'),
    path.join(process.env.LOCALAPPDATA || '', 'ms-playwright'),
  ].filter(Boolean);

  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    if (pattern === 'chromium') {
      const direct = firstExistingPath([
        path.join(root, 'chrome-headless-shell-linux64', 'chrome-headless-shell'),
      ]);
      if (direct) return direct;
    }
    try {
      const dirs = fs.readdirSync(root);
      for (const dir of dirs) {
        if (pattern === 'chromium' && (dir.startsWith('chromium-') || dir.startsWith('chromium_headless_shell-'))) {
          const hit = firstExistingPath([
            path.join(root, dir, 'chrome-linux64', 'chrome'),
            path.join(root, dir, 'chrome-linux', 'chrome'),
            path.join(root, dir, 'chrome-win', 'chrome.exe'),
            path.join(root, dir, 'chrome-win64', 'chrome.exe'),
            path.join(root, dir, 'chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'),
            path.join(root, dir, 'chrome-headless-shell-linux64', 'chrome-headless-shell'),
          ]);
          if (hit) return hit;
        }
        if (pattern === 'firefox' && dir.startsWith('firefox-')) {
          const hit = firstExistingPath([
            path.join(root, dir, 'firefox', 'firefox'),
            path.join(root, dir, 'firefox', 'firefox.exe'),
            path.join(root, dir, 'firefox', 'Nightly.app', 'Contents', 'MacOS', 'firefox'),
          ]);
          if (hit) return hit;
        }
      }
    } catch {
      // ignore permission errors
    }
  }
  return null;
}

export function detectInstalledBrowsers(): DetectedBrowserInfo[] {
  const displayOk = isDisplayAvailable();
  const programFiles = process.env.PROGRAMFILES || 'C:\\Program Files';
  const programFilesX86 = process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)';
  const localAppData = process.env.LOCALAPPDATA || '';

  // Chromium
  const sysChromium = firstExistingPath([
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/snap/bin/chromium',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    path.join(programFiles, 'Chromium', 'Application', 'chrome.exe'),
    path.join(localAppData, 'Chromium', 'Application', 'chrome.exe'),
  ]);
  const pwChromium = findPlaywrightBinary('chromium');
  let defaultPwChromium: string | null = null;
  try {
    const candidate = chromium.executablePath();
    if (fs.existsSync(candidate)) defaultPwChromium = candidate;
  } catch {
    // ignore
  }
  const chromiumPath = sysChromium || defaultPwChromium || pwChromium;
  const chromiumIsShell = Boolean(chromiumPath && chromiumPath.includes('headless-shell'));

  // Google Chrome
  const chromePath = firstExistingPath([
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/opt/google/chrome/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    path.join(programFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(programFilesX86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe'),
  ]);

  // Microsoft Edge
  const edgePath = firstExistingPath([
    '/usr/bin/microsoft-edge',
    '/usr/bin/microsoft-edge-stable',
    '/opt/microsoft/msedge/msedge',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    path.join(programFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(programFilesX86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(localAppData, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  ]);

  // Firefox
  const sysFirefox = firstExistingPath([
    '/usr/bin/firefox',
    '/snap/bin/firefox',
    '/Applications/Firefox.app/Contents/MacOS/firefox',
    path.join(programFiles, 'Mozilla Firefox', 'firefox.exe'),
    path.join(programFilesX86, 'Mozilla Firefox', 'firefox.exe'),
  ]);
  const pwFirefox = findPlaywrightBinary('firefox');
  let defaultPwFirefox: string | null = null;
  try {
    const candidate = firefox.executablePath();
    if (fs.existsSync(candidate)) defaultPwFirefox = candidate;
  } catch {
    // ignore
  }
  const firefoxPath = sysFirefox || defaultPwFirefox || pwFirefox;

  return [
    {
      id: 'chromium',
      name: 'Chromium',
      engine: 'Chromium',
      installed: Boolean(chromiumPath),
      executablePath: chromiumPath,
      source: sysChromium ? 'system' : chromiumPath ? 'playwright' : 'none',
      supportsHeadless: Boolean(chromiumPath),
      supportsVisibleGui: Boolean(chromiumPath && !chromiumIsShell && displayOk),
      note: !chromiumPath
        ? 'Not installed. Run "npx playwright install chromium" on a local host.'
        : chromiumIsShell
          ? 'Playwright headless-shell binary detected. Full headless automation active; visible GUI windows require a desktop display.'
          : displayOk
            ? 'Ready for visible and headless launch.'
            : 'Installed. Display server unavailable in this container (headless mode active).',
    },
    {
      id: 'chrome',
      name: 'Google Chrome',
      engine: 'Chromium',
      installed: Boolean(chromePath),
      executablePath: chromePath,
      source: chromePath ? 'system' : 'none',
      supportsHeadless: Boolean(chromePath),
      supportsVisibleGui: Boolean(chromePath && displayOk),
      note: chromePath
        ? displayOk
          ? 'System Chrome detected.'
          : 'System Chrome detected (headless mode only without display).'
        : 'Not installed on this Linux container. Automatically detected when run on Windows with Chrome installed.',
    },
    {
      id: 'edge',
      name: 'Microsoft Edge',
      engine: 'Chromium',
      installed: Boolean(edgePath),
      executablePath: edgePath,
      source: edgePath ? 'system' : 'none',
      supportsHeadless: Boolean(edgePath),
      supportsVisibleGui: Boolean(edgePath && displayOk),
      note: edgePath
        ? displayOk
          ? 'System Edge detected.'
          : 'System Edge detected (headless mode only without display).'
        : 'Not installed on this Linux container. Automatically detected when run on Windows with Edge installed.',
    },
    {
      id: 'firefox',
      name: 'Firefox',
      engine: 'Firefox',
      installed: Boolean(firefoxPath),
      executablePath: firefoxPath,
      source: sysFirefox ? 'system' : firefoxPath ? 'playwright' : 'none',
      supportsHeadless: Boolean(firefoxPath),
      supportsVisibleGui: Boolean(firefoxPath && displayOk),
      note: firefoxPath
        ? displayOk
          ? 'Firefox ready for launch.'
          : 'Firefox installed (headless mode only without display).'
        : 'Not installed on this host. Run "npx playwright install firefox" or install Mozilla Firefox locally.',
    },
  ];
}

function hydrateProfile(stored: StoredBrowserProfile): BrowserProfile {
  const dir = resolveSafeProfileDir(stored.storageDirName);
  const session = activeSessions.get(stored.id);
  return {
    ...stored,
    running: Boolean(session),
    locked: isProfileLocked(dir, stored.id),
    storageBytes: getDirectorySizeBytes(dir),
    currentUrl: session?.currentUrl ?? null,
    currentTitle: session?.currentTitle ?? null,
    activeMode: session?.mode ?? null,
    activeProxyLabel: session?.proxyLabel ?? null,
    lastError: session?.lastError ?? lastErrors.get(stored.id) ?? null,
    pid: session?.pid ?? null,
  };
}

export function listProfiles(): BrowserProfile[] {
  const store = loadStore();
  return store.browserProfiles.map(hydrateProfile);
}

export interface ProfileConfigInput {
  name?: string;
  browserId?: ManagedBrowserId;
  notes?: string;
  proxyId?: string | null;
  os?: ProfileOs;
  userAgent?: string;
  group?: string;
  tags?: string[];
  cookieImport?: string;
  proxyMode?: ProfileProxyMode;
  customProxy?: ProfileCustomProxy | null;
  platformTabs?: string[];
  platformAccounts?: ProfilePlatformAccount[];
  fingerprint?: ProfileFingerprintConfig;
  extensionMode?: ProfileExtensionMode;
  customExtensionIds?: string[];
  advanced?: ProfileAdvancedConfig;
}

function validateCustomProxy(custom: ProfileCustomProxy): ProfileCustomProxy {
  const host = custom.host.trim();
  if (!host) throw new Error('Custom proxy host is required.');
  if (!Number.isInteger(custom.port) || custom.port < 1 || custom.port > 65535) {
    throw new Error('Custom proxy port must be between 1 and 65535.');
  }
  if (isPrivateOrBlockedIp(host)) {
    throw new Error('Custom proxy cannot point to a private or loopback IP address.');
  }
  return {
    protocol: ['http', 'https', 'socks4', 'socks5'].includes(custom.protocol) ? custom.protocol : 'http',
    host,
    port: custom.port,
    ...(custom.username?.trim() ? { username: custom.username.trim() } : {}),
    ...(custom.password ? { password: custom.password } : {}),
  };
}

function normalizePlatformTabs(tabs?: string[]): string[] {
  if (!Array.isArray(tabs)) return [];
  return tabs
    .map((u) => u.trim())
    .filter(Boolean)
    .slice(0, 15);
}

export function createProfile(input: ProfileConfigInput & { name: string; browserId: ManagedBrowserId }): BrowserProfile {
  const store = loadStore();
  const id = crypto.randomUUID();
  const storageDirName = `profile-${id.slice(0, 12)}`;
  const dir = resolveSafeProfileDir(storageDirName);
  fs.mkdirSync(dir, { recursive: true });

  const normalizedProxyId = input.proxyId?.trim() || null;
  if (normalizedProxyId && !store.proxies.some((p) => p.id === normalizedProxyId)) {
    throw new Error('Selected proxy was not found in the proxy pool.');
  }

  const normalizedCustomProxy = input.customProxy ? validateCustomProxy(input.customProxy) : null;
  const resolvedProxyMode: ProfileProxyMode =
    input.proxyMode ?? (normalizedProxyId ? 'saved' : normalizedCustomProxy ? 'custom' : 'direct');

  const stored: StoredBrowserProfile = {
    id,
    name: input.name.trim(),
    browserId: input.browserId,
    storageDirName,
    createdAt: new Date().toISOString(),
    lastUsedAt: null,
    notes: (input.notes ?? '').trim(),
    proxyId: resolvedProxyMode === 'saved' ? normalizedProxyId : null,
    os: input.os ?? 'windows',
    userAgent: (input.userAgent ?? '').trim(),
    group: (input.group ?? 'Ungrouped').trim() || 'Ungrouped',
    tags: Array.isArray(input.tags) ? input.tags.map((t) => t.trim()).filter(Boolean).slice(0, 20) : [],
    cookieImport: (input.cookieImport ?? '').trim(),
    proxyMode: resolvedProxyMode,
    customProxy: resolvedProxyMode === 'custom' ? normalizedCustomProxy : null,
    platformTabs: normalizePlatformTabs(input.platformTabs),
    platformAccounts: Array.isArray(input.platformAccounts) ? input.platformAccounts.slice(0, 20) : [],
    fingerprint: input.fingerprint ?? createDefaultProfileFingerprint(),
    extensionMode: input.extensionMode ?? 'team',
    customExtensionIds: Array.isArray(input.customExtensionIds) ? input.customExtensionIds : [],
    advanced: input.advanced ?? {
      dataSyncMode: 'global',
      browserSettingsMode: 'global',
      randomFingerprintOnLaunch: false,
    },
  };

  store.browserProfiles.unshift(stored);
  saveStore(store);
  appendLog('SUCCESS', 'Browser Profiles', `Created profile "${stored.name}" (${stored.browserId}).`);
  return hydrateProfile(stored);
}

export function updateProfile(profileId: string, patch: ProfileConfigInput): BrowserProfile {
  const store = loadStore();
  const target = store.browserProfiles.find((p) => p.id === profileId);
  if (!target) {
    throw new Error('Profile not found.');
  }
  if (patch.browserId && patch.browserId !== target.browserId && activeSessions.has(profileId)) {
    throw new Error('Stop the profile before changing its assigned browser.');
  }
  if (patch.proxyId !== undefined) {
    const normalizedProxyId = patch.proxyId?.trim() || null;
    if (normalizedProxyId && !store.proxies.some((p) => p.id === normalizedProxyId)) {
      throw new Error('Selected proxy was not found in the proxy pool.');
    }
    target.proxyId = normalizedProxyId;
  }
  if (patch.customProxy !== undefined) {
    target.customProxy = patch.customProxy ? validateCustomProxy(patch.customProxy) : null;
  }
  if (patch.proxyMode !== undefined) {
    target.proxyMode = patch.proxyMode;
    if (patch.proxyMode === 'direct' || patch.proxyMode === 'rotating') {
      target.proxyId = null;
    }
  }
  if (patch.name !== undefined) target.name = patch.name.trim();
  if (patch.browserId !== undefined) target.browserId = patch.browserId;
  if (patch.notes !== undefined) target.notes = patch.notes.trim();
  if (patch.os !== undefined) target.os = patch.os;
  if (patch.userAgent !== undefined) target.userAgent = patch.userAgent.trim();
  if (patch.group !== undefined) target.group = patch.group.trim() || 'Ungrouped';
  if (patch.tags !== undefined) target.tags = patch.tags.map((t) => t.trim()).filter(Boolean).slice(0, 20);
  if (patch.cookieImport !== undefined) target.cookieImport = patch.cookieImport.trim();
  if (patch.platformTabs !== undefined) target.platformTabs = normalizePlatformTabs(patch.platformTabs);
  if (patch.platformAccounts !== undefined) target.platformAccounts = patch.platformAccounts.slice(0, 20);
  if (patch.fingerprint !== undefined) target.fingerprint = patch.fingerprint;
  if (patch.extensionMode !== undefined) target.extensionMode = patch.extensionMode;
  if (patch.customExtensionIds !== undefined) target.customExtensionIds = patch.customExtensionIds;
  if (patch.advanced !== undefined) target.advanced = patch.advanced;
  saveStore(store);
  appendLog('INFO', 'Browser Profiles', `Updated profile "${target.name}".`);
  return hydrateProfile(target);
}

export async function deleteProfile(profileId: string): Promise<void> {
  const store = loadStore();
  const idx = store.browserProfiles.findIndex((p) => p.id === profileId);
  if (idx === -1) {
    throw new Error('Profile not found.');
  }
  const target = store.browserProfiles[idx];
  if (activeSessions.has(profileId)) {
    await stopProfile(profileId);
  }
  const dir = resolveSafeProfileDir(target.storageDirName);
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  store.browserProfiles.splice(idx, 1);
  lastErrors.delete(profileId);
  saveStore(store);
  appendLog('WARNING', 'Browser Profiles', `Deleted profile "${target.name}" and its storage directory.`);
}

export async function clearProfileData(profileId: string): Promise<BrowserProfile> {
  const store = loadStore();
  const target = store.browserProfiles.find((p) => p.id === profileId);
  if (!target) throw new Error('Profile not found.');
  if (activeSessions.has(profileId)) {
    throw new Error('Stop the running profile before wiping its storage directory.');
  }
  const dir = resolveSafeProfileDir(target.storageDirName);
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  fs.mkdirSync(dir, { recursive: true });
  appendLog('WARNING', 'Browser Profiles', `Cleared all stored data for profile "${target.name}".`);
  return hydrateProfile(target);
}

export async function launchProfile(
  profileId: string,
  options?: { mode?: 'visible' | 'headless'; initialUrl?: string; proxyId?: string | null }
): Promise<BrowserProfile> {
  const store = loadStore();
  const stored = store.browserProfiles.find((p) => p.id === profileId);
  if (!stored) throw new Error('Profile not found.');

  if (activeSessions.has(profileId)) {
    throw new Error(`Profile "${stored.name}" is already running.`);
  }

  const detected = detectInstalledBrowsers();
  const browserInfo = detected.find((b) => b.id === stored.browserId);
  if (!browserInfo || !browserInfo.installed || !browserInfo.executablePath) {
    const errMsg = `${browserInfo?.name ?? stored.browserId} is not installed on this host. ${browserInfo?.note ?? ''}`.trim();
    lastErrors.set(profileId, errMsg);
    appendLog('ERROR', 'Browser Launcher', `Failed to launch "${stored.name}": ${errMsg}`);
    throw new Error(errMsg);
  }

  const requestedMode = options?.mode ?? (browserInfo.supportsVisibleGui ? 'visible' : 'headless');
  const effectiveMode: 'visible' | 'headless' =
    requestedMode === 'visible' && !browserInfo.supportsVisibleGui ? 'headless' : requestedMode;

  if (requestedMode === 'visible' && effectiveMode === 'headless') {
    appendLog(
      'WARNING',
      'Browser Launcher',
      `Visible GUI unavailable for ${browserInfo.name} in this container; launching in headless mode.`
    );
  }

  if (options?.initialUrl?.trim()) {
    const safeCheck = isSafePublicTargetUrl(options.initialUrl.trim());
    if (!safeCheck.ok) {
      throw new Error(`Blocked initial URL: ${safeCheck.reason}`);
    }
    await assertPublicResolvedHost(safeCheck.url);
  }

  const effectiveProxyMode: ProfileProxyMode =
    options?.proxyId !== undefined
      ? (options.proxyId?.trim() ? 'saved' : 'direct')
      : (stored.proxyMode ?? (stored.proxyId ? 'saved' : stored.customProxy ? 'custom' : 'direct'));

  let playwrightProxy: { server: string; username?: string; password?: string } | undefined;
  let proxyLabel: string | null = null;

  if (effectiveProxyMode === 'saved') {
    const effectiveProxyId =
      options?.proxyId !== undefined ? (options.proxyId?.trim() || null) : (stored.proxyId ?? null);
    if (effectiveProxyId) {
      const proxyRecord = store.proxies.find((p) => p.id === effectiveProxyId);
      if (!proxyRecord) {
        throw new Error('Assigned proxy was not found in the proxy pool. Clear or update the proxy selection.');
      }
      playwrightProxy = buildPlaywrightProxy(proxyRecord);
      proxyLabel = formatProxyLabel(proxyRecord);
      if (proxyRecord.status === 'dead' || proxyRecord.status === 'untested') {
        appendLog(
          'WARNING',
          'Browser Launcher',
          `Launching "${stored.name}" with ${proxyRecord.status} proxy ${proxyRecord.hostPort} — connection errors may occur.`
        );
      }
    }
  } else if (effectiveProxyMode === 'custom' && stored.customProxy) {
    const safeCustom = validateCustomProxy(stored.customProxy);
    const host = safeCustom.host.includes(':') && !safeCustom.host.startsWith('[')
      ? `[${safeCustom.host}]`
      : safeCustom.host;
    playwrightProxy = {
      server: `${safeCustom.protocol}://${host}:${safeCustom.port}`,
      ...(safeCustom.username ? { username: safeCustom.username } : {}),
      ...(safeCustom.password ? { password: safeCustom.password } : {}),
    };
    proxyLabel = `${safeCustom.protocol.toUpperCase()} ${safeCustom.host}:${safeCustom.port} (custom)`;
  } else if (effectiveProxyMode === 'rotating') {
    const picked = pickNextProxy(Boolean(store.settings.advanced.allowDeadProxies));
    if (picked) {
      playwrightProxy = buildPlaywrightProxy(picked);
      proxyLabel = `${formatProxyLabel(picked)} [rotating]`;
    } else {
      appendLog('WARNING', 'Browser Launcher', `No proxy available for rotating mode on "${stored.name}"; launching direct.`);
    }
  }

  const profileDir = resolveSafeProfileDir(stored.storageDirName);
  const lockPath = acquireLock(profileDir, profileId);

  try {
    const extDirs: string[] = [];
    if (browserInfo.engine === 'Chromium') {
      const builtInExtDir = resolveChromiumExtensionDir();
      if (builtInExtDir) extDirs.push(builtInExtDir);

      const extMode: ProfileExtensionMode = stored.extensionMode ?? 'team';
      if (extMode !== 'builtin') {
        const candidateExts = (store.extensions ?? []).filter((ext) => {
          if (!ext.enabled || !ext.localPath?.trim()) return false;
          if (extMode === 'custom') return (stored.customExtensionIds ?? []).includes(ext.id);
          return true;
        });
        for (const ext of candidateExts) {
          const resolvedLocal = path.resolve(ext.localPath!.trim());
          if (fs.existsSync(path.join(resolvedLocal, 'manifest.json'))) {
            extDirs.push(resolvedLocal);
          }
        }
      }
    }

    const launchArgs =
      browserInfo.engine === 'Chromium'
        ? [
            '--no-sandbox',
            '--disable-dev-shm-usage',
            '--disable-gpu',
            ...(extDirs.length > 0 ? [`--load-extension=${extDirs.join(',')}`] : []),
          ]
        : [];

    const fp = stored.fingerprint;
    const viewport =
      fp && fp.screenWidth >= 320 && fp.screenHeight >= 240
        ? { width: Math.min(3840, Math.round(fp.screenWidth)), height: Math.min(2160, Math.round(fp.screenHeight)) }
        : { width: 1280, height: 800 };

    const contextOptions: Record<string, unknown> = {
      executablePath: browserInfo.executablePath,
      headless: effectiveMode === 'headless',
      viewport,
      ...(playwrightProxy ? { proxy: playwrightProxy } : {}),
      ...(stored.userAgent?.trim() ? { userAgent: stored.userAgent.trim() } : {}),
      ...(fp?.timezoneMode === 'custom' && fp.customTimezone?.trim()
        ? { timezoneId: fp.customTimezone.trim() }
        : {}),
      ...(fp?.languageMode === 'custom' && fp.customLanguage?.trim()
        ? { locale: fp.customLanguage.trim() }
        : {}),
      ...(fp?.locationMode === 'custom' &&
      Number.isFinite(fp.customLat) &&
      Number.isFinite(fp.customLng) &&
      Math.abs(fp.customLat) <= 90 &&
      Math.abs(fp.customLng) <= 180
        ? {
            geolocation: { latitude: fp.customLat, longitude: fp.customLng },
            permissions: ['geolocation'],
          }
        : {}),
    };

    const context =
      browserInfo.engine === 'Firefox'
        ? await firefox.launchPersistentContext(profileDir, contextOptions)
        : await chromium.launchPersistentContext(profileDir, { ...contextOptions, args: launchArgs });

    const page = context.pages()[0] ?? (await context.newPage());

    const session: ActiveSession = {
      profileId,
      browserId: stored.browserId,
      context,
      page,
      mode: effectiveMode,
      proxyLabel,
      startedAt: new Date().toISOString(),
      lockPath,
      currentUrl: page.url(),
      currentTitle: null,
      lastError: null,
      pid: null,
    };

    context.once('close', () => {
      if (activeSessions.get(profileId) === session) {
        activeSessions.delete(profileId);
        releaseLock(lockPath);
        appendLog('INFO', 'Browser Launcher', `Profile "${stored.name}" browser context closed.`);
      }
    });

    activeSessions.set(profileId, session);
    lastErrors.delete(profileId);
    stored.lastUsedAt = new Date().toISOString();
    saveStore(store);

    const startupTabs = (stored.platformTabs ?? []).filter(Boolean);
    if (options?.initialUrl?.trim()) {
      await page.goto(options.initialUrl.trim(), { waitUntil: 'domcontentloaded', timeout: 25000 });
      session.currentUrl = page.url();
      session.currentTitle = await page.title();
    } else if (startupTabs.length > 0) {
      let navigatedFirst = false;
      for (const rawUrl of startupTabs.slice(0, 5)) {
        const candidate = rawUrl.startsWith('http://') || rawUrl.startsWith('https://') ? rawUrl : `https://${rawUrl}`;
        const safeCheck = isSafePublicTargetUrl(candidate);
        if (!safeCheck.ok) continue;
        try {
          await assertPublicResolvedHost(safeCheck.url);
          const tabPage = navigatedFirst ? await context.newPage() : page;
          await tabPage.goto(safeCheck.url.toString(), { waitUntil: 'domcontentloaded', timeout: 20000 });
          if (!navigatedFirst) {
            session.currentUrl = tabPage.url();
            session.currentTitle = await tabPage.title();
            navigatedFirst = true;
          }
        } catch {
          // Non-fatal: continue loading remaining startup tabs
        }
      }
      if (!navigatedFirst) {
        try {
          await page.setContent(buildBrandedLaunchHtml(stored.name, browserInfo.name, proxyLabel), {
            waitUntil: 'domcontentloaded',
          });
          session.currentTitle = await page.title();
        } catch {
          // Non-fatal
        }
      }
    } else {
      try {
        await page.setContent(buildBrandedLaunchHtml(stored.name, browserInfo.name, proxyLabel), {
          waitUntil: 'domcontentloaded',
        });
        session.currentTitle = await page.title();
      } catch {
        // Non-fatal: leave blank page if content injection is unsupported
      }
    }

    appendLog(
      'SUCCESS',
      'Browser Launcher',
      `Launched ${browserInfo.name} (${effectiveMode}) for profile "${stored.name}"${proxyLabel ? ` via ${proxyLabel}` : ' (direct connection)'}.`
    );

    return hydrateProfile(stored);
  } catch (err) {
    releaseLock(lockPath);
    const msg = err instanceof Error ? err.message : 'Failed to launch browser.';
    lastErrors.set(profileId, msg);
    appendLog('ERROR', 'Browser Launcher', `Launch error for "${stored.name}": ${msg}`);
    throw new Error(msg);
  }
}

export async function stopProfile(profileId: string): Promise<BrowserProfile> {
  const store = loadStore();
  const stored = store.browserProfiles.find((p) => p.id === profileId);
  if (!stored) throw new Error('Profile not found.');

  const session = activeSessions.get(profileId);
  if (session) {
    activeSessions.delete(profileId);
    try {
      await session.context.close();
    } catch {
      // ignore close errors
    } finally {
      releaseLock(session.lockPath);
    }
    appendLog('INFO', 'Browser Launcher', `Stopped browser for profile "${stored.name}".`);
  } else {
    const dir = resolveSafeProfileDir(stored.storageDirName);
    releaseLock(getLockFilePath(dir));
  }
  return hydrateProfile(stored);
}

export async function restartProfile(
  profileId: string,
  options?: { mode?: 'visible' | 'headless'; initialUrl?: string; proxyId?: string | null }
): Promise<BrowserProfile> {
  const prevUrl = activeSessions.get(profileId)?.currentUrl ?? undefined;
  await stopProfile(profileId);
  return launchProfile(profileId, {
    mode: options?.mode,
    proxyId: options?.proxyId,
    initialUrl: options?.initialUrl ?? (prevUrl && prevUrl !== 'about:blank' ? prevUrl : undefined),
  });
}

function recordCommand(entry: Omit<BrowserCommandRecord, 'id' | 'timestamp'>): BrowserCommandRecord {
  const store = loadStore();
  const full: BrowserCommandRecord = {
    ...entry,
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
  };
  store.browserCommandHistory.unshift(full);
  if (store.browserCommandHistory.length > MAX_COMMAND_HISTORY) {
    store.browserCommandHistory = store.browserCommandHistory.slice(0, MAX_COMMAND_HISTORY);
  }
  saveStore(store);
  return full;
}

export async function executeBrowserCommand(input: {
  profileId: string;
  command: BrowserCommandType;
  url?: string;
  selector?: string;
  text?: string;
  value?: string;
  scrollY?: number;
  fullPage?: boolean;
  timeoutMs?: number;
}): Promise<{ record: BrowserCommandRecord; data?: Record<string, unknown>; screenshotBase64?: string }> {
  const store = loadStore();
  const stored = store.browserProfiles.find((p) => p.id === input.profileId);
  if (!stored) throw new Error('Profile not found.');

  const session = activeSessions.get(input.profileId);
  if (!session) {
    const errMsg = `Profile "${stored.name}" is not running. Launch it first.`;
    recordCommand({
      profileId: stored.id,
      profileName: stored.name,
      browserId: stored.browserId,
      command: input.command,
      params: { url: input.url, selector: input.selector },
      status: 'error',
      durationMs: 0,
      resultSummary: 'Profile stopped',
      error: errMsg,
    });
    throw new Error(errMsg);
  }

  const start = Date.now();
  const timeout = Math.max(1000, Math.min(30000, input.timeoutMs ?? 15000));
  const page = session.page;

  try {
    let resultSummary = '';
    let data: Record<string, unknown> | undefined;
    let screenshotBase64: string | undefined;

    switch (input.command) {
      case 'OPEN_URL': {
        if (!input.url?.trim()) throw new Error('URL is required for OPEN_URL.');
        const check = isSafePublicTargetUrl(input.url.trim());
        if (!check.ok) throw new Error(check.reason);
        await assertPublicResolvedHost(check.url);
        const resp = await page.goto(check.url.toString(), { waitUntil: 'domcontentloaded', timeout });
        session.currentUrl = page.url();
        session.currentTitle = await page.title();
        const status = resp?.status() ?? null;
        resultSummary = `Loaded ${session.currentUrl} (HTTP ${status ?? '—'})`;
        data = { url: session.currentUrl, title: session.currentTitle, status };
        break;
      }
      case 'CLICK_ELEMENT': {
        if (!input.selector?.trim()) throw new Error('CSS selector is required for CLICK_ELEMENT.');
        await page.locator(input.selector.trim()).first().click({ timeout });
        session.currentUrl = page.url();
        session.currentTitle = await page.title();
        resultSummary = `Clicked "${input.selector.trim()}"`;
        data = { url: session.currentUrl };
        break;
      }
      case 'TYPE_TEXT': {
        if (!input.selector?.trim()) throw new Error('CSS selector is required for TYPE_TEXT.');
        await page.locator(input.selector.trim()).first().fill(input.text ?? '', { timeout });
        resultSummary = `Filled "${input.selector.trim()}" (${(input.text ?? '').length} chars)`;
        break;
      }
      case 'SCROLL_PAGE': {
        const y = Number.isFinite(input.scrollY) ? Number(input.scrollY) : 600;
        const pos = await page.evaluate((delta) => {
          window.scrollBy({ top: delta, behavior: 'instant' as ScrollBehavior });
          return { scrollY: Math.round(window.scrollY), scrollHeight: document.documentElement.scrollHeight };
        }, y);
        resultSummary = `Scrolled by ${y}px (now at ${pos.scrollY} / ${pos.scrollHeight}px)`;
        data = pos;
        break;
      }
      case 'SELECT_OPTION': {
        if (!input.selector?.trim()) throw new Error('CSS selector is required for SELECT_OPTION.');
        const selected = await page
          .locator(input.selector.trim())
          .first()
          .selectOption(input.value ?? '', { timeout });
        resultSummary = `Selected [${selected.join(', ')}] in "${input.selector.trim()}"`;
        data = { selected };
        break;
      }
      case 'TAKE_SCREENSHOT': {
        const buffer = await page.screenshot({ fullPage: Boolean(input.fullPage), type: 'png', timeout });
        screenshotBase64 = buffer.toString('base64');
        resultSummary = `Captured PNG screenshot (${Math.round(buffer.length / 1024)} KB)`;
        data = { bytes: buffer.length, url: page.url(), fullPage: Boolean(input.fullPage) };
        break;
      }
      case 'GET_PAGE_TITLE': {
        const title = await page.title();
        session.currentTitle = title;
        resultSummary = title ? `Title: "${title}"` : 'Title is empty';
        data = { title };
        break;
      }
      case 'GET_PAGE_URL': {
        const url = page.url();
        session.currentUrl = url;
        resultSummary = `URL: ${url}`;
        data = { url };
        break;
      }
      case 'WAIT_FOR_ELEMENT': {
        if (!input.selector?.trim()) throw new Error('CSS selector is required for WAIT_FOR_ELEMENT.');
        await page.locator(input.selector.trim()).first().waitFor({ state: 'visible', timeout });
        resultSummary = `Element "${input.selector.trim()}" became visible`;
        break;
      }
      case 'CLOSE_BROWSER': {
        await stopProfile(input.profileId);
        resultSummary = `Closed browser for profile "${stored.name}"`;
        break;
      }
    }

    stored.lastUsedAt = new Date().toISOString();
    saveStore(store);

    const record = recordCommand({
      profileId: stored.id,
      profileName: stored.name,
      browserId: stored.browserId,
      command: input.command,
      params: {
        url: input.url,
        selector: input.selector,
        text: input.text ? `[${input.text.length} chars]` : undefined,
        value: input.value,
        scrollY: input.scrollY,
        fullPage: input.fullPage,
      },
      status: 'success',
      durationMs: Date.now() - start,
      resultSummary,
      error: null,
    });
    appendLog('SUCCESS', 'Browser Command', `[${stored.name}] ${input.command}: ${resultSummary}`);
    return { record, data, screenshotBase64 };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Command execution failed.';
    session.lastError = msg;
    lastErrors.set(input.profileId, msg);
    const record = recordCommand({
      profileId: stored.id,
      profileName: stored.name,
      browserId: stored.browserId,
      command: input.command,
      params: { url: input.url, selector: input.selector },
      status: 'error',
      durationMs: Date.now() - start,
      resultSummary: 'Failed',
      error: msg,
    });
    appendLog('ERROR', 'Browser Command', `[${stored.name}] ${input.command} failed: ${msg}`);
    return { record };
  }
}

export async function runAccessibilityAudit(profileId: string): Promise<AccessibilityAuditResult> {
  const session = activeSessions.get(profileId);
  if (!session) {
    throw new Error('Launch the selected profile and open a URL before running page validation.');
  }
  const page = session.page;
  const audit = await page.evaluate(() => {
    const imgsMissingAlt = Array.from(document.querySelectorAll('img')).filter((img) => {
      const alt = img.getAttribute('alt');
      return alt === null || alt.trim() === '';
    }).length;

    const unlabeledInputs = Array.from(document.querySelectorAll('input, select, textarea')).filter((el) => {
      const input = el as HTMLInputElement;
      if (input.type === 'hidden' || input.type === 'submit' || input.type === 'button') return false;
      const hasAria = Boolean(el.getAttribute('aria-label') || el.getAttribute('aria-labelledby'));
      const id = el.getAttribute('id');
      const hasLabelFor = Boolean(id && document.querySelector(`label[for="${CSS.escape(id)}"]`));
      const wrappedInLabel = Boolean(el.closest('label'));
      return !hasAria && !hasLabelFor && !wrappedInLabel;
    }).length;

    const emptyButtons = Array.from(document.querySelectorAll('button')).filter(
      (b) => !b.textContent?.trim() && !b.getAttribute('aria-label') && !b.getAttribute('title')
    ).length;

    const emptyLinks = Array.from(document.querySelectorAll('a[href]')).filter(
      (a) => !a.textContent?.trim() && !a.getAttribute('aria-label') && !a.querySelector('img[alt]')
    ).length;

    return {
      url: location.href,
      title: document.title,
      lang: document.documentElement.getAttribute('lang'),
      hasMainLandmark: Boolean(document.querySelector('main, [role="main"]')),
      h1Count: document.querySelectorAll('h1').length,
      headingCount: document.querySelectorAll('h1,h2,h3,h4,h5,h6').length,
      formCount: document.querySelectorAll('form').length,
      inputCount: document.querySelectorAll('input, select, textarea').length,
      linkCount: document.querySelectorAll('a[href]').length,
      buttonCount: document.querySelectorAll('button').length,
      imageCount: document.querySelectorAll('img').length,
      imgsMissingAlt,
      unlabeledInputs,
      emptyButtons,
      emptyLinks,
    };
  });

  const issues: AccessibilityIssue[] = [];
  if (!audit.title?.trim()) {
    issues.push({ severity: 'error', rule: 'document-title', message: 'Page is missing a <title> element.', count: 1 });
  }
  if (!audit.lang?.trim()) {
    issues.push({ severity: 'warning', rule: 'html-has-lang', message: '<html> element is missing a lang attribute.', count: 1 });
  }
  if (audit.h1Count === 0) {
    issues.push({ severity: 'warning', rule: 'page-has-heading-one', message: 'Page has no <h1> heading.', count: 1 });
  } else if (audit.h1Count > 1) {
    issues.push({ severity: 'info', rule: 'multiple-h1', message: `Found ${audit.h1Count} <h1> elements on the page.`, count: audit.h1Count });
  }
  if (!audit.hasMainLandmark) {
    issues.push({ severity: 'info', rule: 'landmark-main', message: 'No <main> landmark element detected.', count: 1 });
  }
  if (audit.imgsMissingAlt > 0) {
    issues.push({ severity: 'error', rule: 'image-alt', message: 'Images missing descriptive alt text.', count: audit.imgsMissingAlt });
  }
  if (audit.unlabeledInputs > 0) {
    issues.push({ severity: 'error', rule: 'label', message: 'Form inputs missing associated <label> or aria-label.', count: audit.unlabeledInputs });
  }
  if (audit.emptyButtons > 0) {
    issues.push({ severity: 'error', rule: 'button-name', message: 'Buttons missing accessible text or aria-label.', count: audit.emptyButtons });
  }
  if (audit.emptyLinks > 0) {
    issues.push({ severity: 'warning', rule: 'link-name', message: 'Links missing accessible text.', count: audit.emptyLinks });
  }

  appendLog('INFO', 'Accessibility Audit', `Audited ${audit.url} (${issues.length} findings).`);

  return {
    url: audit.url,
    title: audit.title,
    lang: audit.lang,
    hasMainLandmark: audit.hasMainLandmark,
    h1Count: audit.h1Count,
    headingCount: audit.headingCount,
    formCount: audit.formCount,
    inputCount: audit.inputCount,
    linkCount: audit.linkCount,
    buttonCount: audit.buttonCount,
    imageCount: audit.imageCount,
    issues,
    auditedAt: new Date().toISOString(),
  };
}

export async function getProfileCookies(profileId: string): Promise<CookieEntry[]> {
  const session = activeSessions.get(profileId);
  if (!session) {
    throw new Error('Launch this profile to inspect its live cookies.');
  }
  const cookies = await session.context.cookies();
  return cookies.map((c) => ({
    name: c.name,
    value: c.value,
    domain: c.domain,
    path: c.path,
    expires: c.expires,
    expiresLabel: c.expires && c.expires > 0 ? new Date(c.expires * 1000).toISOString() : 'Session',
    httpOnly: c.httpOnly,
    secure: c.secure,
    sameSite: c.sameSite,
  }));
}

export async function clearProfileDomainCookies(profileId: string, domain: string): Promise<{ removed: number }> {
  const session = activeSessions.get(profileId);
  if (!session) {
    throw new Error('Launch this profile before clearing site cookies.');
  }
  const cleanDomain = domain.trim().toLowerCase();
  if (!cleanDomain) throw new Error('Domain is required.');

  const all = await session.context.cookies();
  const matching = all.filter((c) => c.domain.toLowerCase().includes(cleanDomain));
  const keep = all.filter((c) => !c.domain.toLowerCase().includes(cleanDomain));

  await session.context.clearCookies();
  if (keep.length > 0) {
    await session.context.addCookies(keep);
  }
  appendLog('INFO', 'Session Manager', `Cleared ${matching.length} cookies matching "${cleanDomain}".`);
  return { removed: matching.length };
}

export async function exportProfileBackup(profileId: string): Promise<Record<string, unknown>> {
  const store = loadStore();
  const stored = store.browserProfiles.find((p) => p.id === profileId);
  if (!stored) throw new Error('Profile not found.');

  const session = activeSessions.get(profileId);
  let cookies: CookieEntry[] = [];
  let localStorageSnapshot: Record<string, string> = {};
  if (session) {
    cookies = await getProfileCookies(profileId);
    try {
      localStorageSnapshot = await session.page.evaluate(() => {
        const out: Record<string, string> = {};
        for (let i = 0; i < window.localStorage.length; i += 1) {
          const key = window.localStorage.key(i);
          if (key) out[key] = window.localStorage.getItem(key) ?? '';
        }
        return out;
      });
    } catch {
      // about:blank or restricted origin
    }
  }

  return {
    exportedAt: new Date().toISOString(),
    profile: hydrateProfile(stored),
    cookies,
    localStorageOrigin: session?.currentUrl ?? null,
    localStorage: localStorageSnapshot,
    commandHistory: store.browserCommandHistory.filter((c) => c.profileId === profileId),
  };
}

export function getBrowserDashboardSummary(): BrowserDashboardSummary {
  const store = loadStore();
  const browsers = detectInstalledBrowsers();
  const profiles = listProfiles();
  const runningProfiles = profiles.filter((p) => p.running);
  const activeBrowserSet = new Set(runningProfiles.map((p) => p.browserId));
  const totalStorageBytes = profiles.reduce((acc, p) => acc + p.storageBytes, 0);
  const failedCommands = store.browserCommandHistory.filter((c) => c.status === 'error').length;

  return {
    installedBrowsers: browsers.filter((b) => b.installed).length,
    activeBrowsers: activeBrowserSet.size,
    totalProfiles: profiles.length,
    runningProfiles: runningProfiles.length,
    stoppedProfiles: profiles.length - runningProfiles.length,
    failedCommands,
    totalStorageBytes,
    displayAvailable: isDisplayAvailable(),
    platform: process.platform,
    preferredBrowser: store.preferredBrowser,
    recentActivity: store.browserCommandHistory.slice(0, 8),
  };
}

export function getActiveBrowserSession(profileId: string): {
  profileId: string;
  browserId: ManagedBrowserId;
  context: BrowserContext;
  page: Page;
  mode: 'visible' | 'headless';
  setPage: (next: Page) => void;
  setPageMeta: (url: string | null, title: string | null) => void;
} | null {
  const session = activeSessions.get(profileId);
  if (!session) return null;
  return {
    profileId: session.profileId,
    browserId: session.browserId,
    context: session.context,
    page: session.page,
    mode: session.mode,
    setPage: (next: Page) => {
      session.page = next;
    },
    setPageMeta: (url: string | null, title: string | null) => {
      session.currentUrl = url;
      session.currentTitle = title;
    },
  };
}

export async function closeAllBrowsers(): Promise<void> {
  const ids = Array.from(activeSessions.keys());
  for (const id of ids) {
    try {
      await stopProfile(id);
    } catch {
      // best effort
    }
  }
}
