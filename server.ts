import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { z } from 'zod';
import { appendLog, DATA_DIR, loadStore, resetAllSettings, saveStore } from './server/store.ts';
import {
  getValidationProgress,
  getWorkingProxiesSorted,
  importManualProxies,
  isSafePublicTargetUrl,
  scrapeGeoNodeProxies,
  startProxyValidation,
  stopValidation,
} from './server/proxyService.ts';
import { getEngineStatus, startCampaignRun, stopCampaignRun } from './server/campaignEngine.ts';
import {
  clearProfileData,
  clearProfileDomainCookies,
  closeAllBrowsers,
  createProfile,
  deleteProfile,
  detectInstalledBrowsers,
  executeBrowserCommand,
  exportProfileBackup,
  getBrowserDashboardSummary,
  getProfileCookies,
  launchProfile,
  listProfiles,
  restartProfile,
  runAccessibilityAudit,
  stopProfile,
  updateProfile,
} from './server/browserEngine.ts';
import { getRpaRunStatus, requestStopRpaRun, startRpaDebugRun } from './server/rpaEngine.ts';
import { PRIVACY_CONTROLS } from './shared/catalogs.ts';
import {
  BUILT_IN_ROUTEPULSE_EXTENSION,
  EXTENSION_CATEGORIES,
  RECOMMENDED_EXTENSIONS,
} from './shared/extensionsCatalog.ts';
import type { ExtensionCategory, ExtensionRecord, RpaAction, RpaOperationCategory, RpaOperationType } from './shared/types.ts';

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

// Security headers (no X-Frame-Options so iframe preview continues to work)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  if (req.path.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  }
  next();
});

// Block direct HTTP probes targeting server code, local store, env files, or hidden dirs.
// In dev mode, Vite middleware serves pre-bundled deps from /node_modules/.vite/ and shared catalogs from /shared/.
const isProd = process.env.NODE_ENV === 'production';
app.use((req, res, next) => {
  if (/^\/(\.env|\.git|data|server)(\/|$)/i.test(req.path)) {
    res.status(404).end();
    return;
  }
  if (isProd && /^\/(shared|node_modules)(\/|$)/i.test(req.path)) {
    res.status(404).end();
    return;
  }
  next();
});

// Same-origin check for browser-initiated state-changing API requests
app.use('/api', (req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }
  const originHeader = req.get('origin');
  if (!originHeader) {
    next();
    return;
  }
  const expectedHost = (req.get('x-forwarded-host') || req.get('host') || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  try {
    const originHost = new URL(originHeader).host.toLowerCase();
    if (!expectedHost || originHost !== expectedHost) {
      res.status(403).json({ error: 'Cross-origin request blocked.' });
      return;
    }
  } catch {
    res.status(403).json({ error: 'Invalid Origin header.' });
    return;
  }
  next();
});

// Sliding-window per-IP rate limiter for API routes (protects against scraping/abuse bursts)
const RATE_WINDOW_MS = 60_000;
const HEAVY_RATE_LIMIT = 40;
const GENERAL_RATE_LIMIT = 300;
const HEAVY_PATHS = new Set([
  '/proxies/scrape',
  '/proxies/validate',
  '/browser-engine/commands',
  '/rpa/run',
  '/backup/export',
]);
const rateBuckets = new Map<string, number[]>();

const pruneRateBuckets = (now: number) => {
  if (rateBuckets.size < 500) return;
  for (const [key, stamps] of rateBuckets) {
    const recent = stamps.filter((t) => now - t < RATE_WINDOW_MS);
    if (recent.length === 0) rateBuckets.delete(key);
    else rateBuckets.set(key, recent);
  }
};

app.use('/api', (req, res, next) => {
  const now = Date.now();
  pruneRateBuckets(now);
  const ip = (req.get('x-forwarded-for') || req.ip || 'unknown').split(',')[0].trim();
  const isHeavy = HEAVY_PATHS.has(req.path);
  const limit = isHeavy ? HEAVY_RATE_LIMIT : GENERAL_RATE_LIMIT;
  const bucketKey = `${isHeavy ? 'h' : 'g'}:${ip}`;
  const existing = rateBuckets.get(bucketKey) ?? [];
  const active = existing.filter((t) => now - t < RATE_WINDOW_MS);
  if (active.length >= limit) {
    const retryAfterSec = Math.max(1, Math.ceil((RATE_WINDOW_MS - (now - active[0])) / 1000));
    res.setHeader('Retry-After', String(retryAfterSec));
    res.status(429).json({ error: 'Too many requests. Please slow down and try again.' });
    return;
  }
  active.push(now);
  rateBuckets.set(bucketKey, active);
  next();
});

// --- Health & State ---
app.get('/api/health', (_req, res) => {
  const store = loadStore();
  res.json({
    ok: true,
    timestamp: new Date().toISOString(),
    proxiesTotal: store.proxies.length,
    proxiesWorking: store.proxies.filter((p) => p.status === 'working').length,
    engineRunning: getEngineStatus().running,
    rpaRunning: getRpaRunStatus().active?.status === 'running',
  });
});

app.get('/api/state', (_req, res) => {
  const store = loadStore();
  res.json({
    store,
    engine: getEngineStatus(),
    validation: getValidationProgress(),
    browserSummary: getBrowserDashboardSummary(),
  });
});

// --- Dashboard Config / Timing / Search Engines ---
app.put('/api/dashboard-config', (req, res) => {
  const schema = z.object({
    targetUrl: z.string().max(500).optional(),
    sessions: z.number().int().min(1).max(100000).optional(),
    pagesPerSession: z.number().int().min(1).max(50).optional(),
    delayMinSec: z.number().min(0).max(600).optional(),
    delayMaxSec: z.number().min(0).max(600).optional(),
    maxVisits: z.number().int().min(1).max(1000000).optional(),
    threads: z.number().int().min(1).max(100).optional(),
    browserMode: z.enum(['visible', 'headless']).optional(),
    trafficMode: z.enum(['organic', 'direct', 'referral', 'maps']).optional(),
    deviceType: z.enum(['desktop', 'mobile']).optional(),
    selectedUserAgent: z.string().max(120).optional(),
    autoLoop: z.boolean().optional(),
    mapsBusinessName: z.string().max(200).optional(),
    mapsBusinessUrl: z.string().max(500).optional(),
    primarySearchEngine: z.string().max(60).optional(),
    keywords: z.array(z.string().max(120)).max(200).optional(),
    referrerPlatform: z.string().max(80).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid dashboard configuration.' });
    return;
  }
  const store = loadStore();
  store.dashboardConfig = { ...store.dashboardConfig, ...parsed.data };
  saveStore(store);
  res.json(store.dashboardConfig);
});

app.put('/api/visit-timing', (req, res) => {
  const schema = z.object({
    mainPageSeconds: z.number().int().min(1).max(3600),
    internalLinkSeconds: z.number().int().min(1).max(3600),
    mapsLoadWaitSec: z.number().int().min(1).max(300),
    searchResultWaitSec: z.number().int().min(1).max(300),
    websiteLoadWaitSec: z.number().int().min(1).max(300),
    typingSpeedMs: z.number().int().min(10).max(1000),
    retryAttempts: z.number().int().min(0).max(10),
    retryDelaySec: z.number().int().min(1).max(300),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid timing settings.' });
    return;
  }
  const store = loadStore();
  store.visitTiming = parsed.data;
  saveStore(store);
  appendLog('SUCCESS', 'Timing', `Visit timing saved (main: ${parsed.data.mainPageSeconds}s, internal: ${parsed.data.internalLinkSeconds}s).`);
  res.json(store.visitTiming);
});

app.post('/api/search-engines', (req, res) => {
  const schema = z.object({
    name: z.string().min(1).max(40),
    url: z.string().min(4).max(300),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid search engine payload.' });
    return;
  }
  const safe = isSafePublicTargetUrl(parsed.data.url.replace('{query}', 'test'));
  if (!safe.ok) {
    res.status(400).json({ error: safe.reason });
    return;
  }
  const store = loadStore();
  const id = parsed.data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + crypto.randomBytes(2).toString('hex');
  store.searchEngines.push({ id, name: parsed.data.name.trim(), url: parsed.data.url.trim(), enabled: true });
  saveStore(store);
  appendLog('INFO', 'Search Engines', `Added search engine "${parsed.data.name.trim()}".`);
  res.json(store.searchEngines);
});

app.patch('/api/search-engines/:id', (req, res) => {
  const parsed = z.object({ enabled: z.boolean().optional() }).safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid search engine update.' });
    return;
  }
  const store = loadStore();
  const item = store.searchEngines.find((s) => s.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'Search engine not found.' });
    return;
  }
  if (typeof parsed.data.enabled === 'boolean') item.enabled = parsed.data.enabled;
  saveStore(store);
  res.json(store.searchEngines);
});

app.delete('/api/search-engines/:id', (req, res) => {
  const store = loadStore();
  store.searchEngines = store.searchEngines.filter((s) => s.id !== req.params.id);
  saveStore(store);
  res.json(store.searchEngines);
});

// --- Engine Controls ---
app.get('/api/engine/status', (_req, res) => {
  res.json(getEngineStatus());
});

app.post('/api/engine/start', (req, res) => {
  const parsed = z.object({ campaignId: z.string().min(1).max(120).optional() }).safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'Invalid campaign identifier.' });
    return;
  }
  const result = startCampaignRun(parsed.data.campaignId);
  res.status(result.ok ? 200 : 400).json(result);
});

app.post('/api/engine/stop', (_req, res) => {
  res.json({ ok: true, status: stopCampaignRun() });
});

// --- Campaigns ---
app.get('/api/campaigns', (_req, res) => {
  res.json(loadStore().campaigns);
});

app.post('/api/campaigns', (req, res) => {
  const schema = z.object({
    name: z.string().min(1).max(100),
    category: z.string().max(60).default('General'),
    url: z.string().min(4).max(500),
    trafficMode: z.enum(['organic', 'direct', 'referral', 'maps']).default('direct'),
    sessionsTarget: z.number().int().min(1).max(100000).default(100),
    pagesPerSession: z.number().int().min(1).max(50).default(4),
    delayMinSec: z.number().min(0).max(600).default(3),
    delayMaxSec: z.number().min(0).max(600).default(8),
    threads: z.number().int().min(1).max(100).default(5),
    browserMode: z.enum(['visible', 'headless']).default('headless'),
    deviceType: z.enum(['desktop', 'mobile']).default('desktop'),
    keyword: z.string().max(200).default(''),
    referrer: z.string().max(120).default('Random'),
    mapsBusinessName: z.string().max(200).default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid campaign fields.' });
    return;
  }
  const safe = isSafePublicTargetUrl(parsed.data.url);
  if (!safe.ok) {
    res.status(400).json({ error: safe.reason });
    return;
  }
  const store = loadStore();
  const now = new Date().toISOString();
  const campaign = {
    id: crypto.randomUUID(),
    ...parsed.data,
    status: 'idle' as const,
    sessionsCompleted: 0,
    visitsTarget: parsed.data.sessionsTarget * parsed.data.pagesPerSession,
    visitsCompleted: 0,
    createdAt: now,
    updatedAt: now,
    lastRunAt: null,
  };
  store.campaigns.unshift(campaign);
  saveStore(store);
  appendLog('SUCCESS', 'Campaigns', `Created campaign "${campaign.name}".`);
  res.status(201).json(campaign);
});

app.delete('/api/campaigns/:id', (req, res) => {
  const store = loadStore();
  const before = store.campaigns.length;
  const target = store.campaigns.find((c) => c.id === req.params.id);
  store.campaigns = store.campaigns.filter((c) => c.id !== req.params.id);
  if (store.campaigns.length === before) {
    res.status(404).json({ error: 'Campaign not found.' });
    return;
  }
  if (getEngineStatus().activeCampaignId === req.params.id) {
    stopCampaignRun();
  }
  saveStore(store);
  appendLog('WARNING', 'Campaigns', `Deleted campaign "${target?.name ?? req.params.id}".`);
  res.json({ ok: true });
});

// --- Proxies (Real GeoNode Scraper & Live Validator) ---
app.get('/api/proxies', (_req, res) => {
  const store = loadStore();
  res.json({
    proxies: store.proxies,
    validation: getValidationProgress(),
    workingCount: store.proxies.filter((p) => p.status === 'working').length,
    deadCount: store.proxies.filter((p) => p.status === 'dead').length,
  });
});

app.get('/api/proxies/working', (_req, res) => {
  res.json(getWorkingProxiesSorted());
});

app.post('/api/proxies/scrape', async (req, res) => {
  const schema = z.object({
    page: z.number().int().min(1).max(20).optional(),
    limit: z.number().int().min(10).max(1000).optional(),
    protocol: z.string().max(20).optional(),
    country: z.string().max(4).optional(),
    mode: z.enum(['tcp', 'http']).optional(),
    onlyWorking: z.boolean().optional(),
    concurrency: z.number().int().min(1).max(80).optional(),
    timeoutMs: z.number().int().min(1000).max(15000).optional(),
    wait: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid scrape options.' });
    return;
  }
  try {
    const result = await scrapeGeoNodeProxies(parsed.data);
    res.json({ ok: true, ...result, validation: getValidationProgress(), proxies: loadStore().proxies });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to scrape GeoNode proxy list.',
    });
  }
});

app.post('/api/proxies/import', (req, res) => {
  const schema = z.object({
    list: z.string().min(1).max(200000),
    protocol: z.enum(['http', 'https', 'socks4', 'socks5']).default('http'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid proxy list payload.' });
    return;
  }
  const result = importManualProxies(parsed.data.list, parsed.data.protocol);
  res.json({ ok: true, ...result, proxies: loadStore().proxies });
});

app.post('/api/proxies/validate', (req, res) => {
  const schema = z.object({
    mode: z.enum(['tcp', 'http']).optional(),
    limit: z.number().int().min(1).max(1000).optional(),
    onlyUntested: z.boolean().optional(),
    concurrency: z.number().int().min(1).max(60).optional(),
    timeoutMs: z.number().int().min(1000).max(15000).optional(),
  });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid validation options.' });
    return;
  }
  const result = startProxyValidation(parsed.data);
  res.status(result.started ? 200 : 400).json(result);
});

app.post('/api/proxies/validate/stop', (_req, res) => {
  stopValidation();
  res.json({ ok: true, progress: getValidationProgress() });
});

app.get('/api/proxies/validate/status', (_req, res) => {
  const store = loadStore();
  res.json({
    progress: getValidationProgress(),
    workingCount: store.proxies.filter((p) => p.status === 'working').length,
    deadCount: store.proxies.filter((p) => p.status === 'dead').length,
    totalCount: store.proxies.length,
  });
});

app.delete('/api/proxies/dead', (_req, res) => {
  const store = loadStore();
  const before = store.proxies.length;
  store.proxies = store.proxies.filter((p) => p.status !== 'dead');
  const removed = before - store.proxies.length;
  saveStore(store);
  appendLog('INFO', 'Proxy Manager', `Purged ${removed} dead proxies.`);
  res.json({ ok: true, removed, proxies: store.proxies });
});

app.delete('/api/proxies', (_req, res) => {
  stopValidation();
  const store = loadStore();
  store.proxies = [];
  saveStore(store);
  appendLog('WARNING', 'Proxy Manager', 'Cleared entire proxy pool.');
  res.json({ ok: true });
});

// --- Scroll System & Internal Links ---
app.put('/api/scroll', (req, res) => {
  const schema = z.object({
    enabled: z.boolean(),
    mode: z.enum(['natural', 'smooth', 'instant', 'stepped']),
    direction: z.enum(['down', 'up', 'both']),
    distancePx: z.number().int().min(100).max(20000),
    cruiseDurationMs: z.number().int().min(500).max(600000),
    pagesToOpen: z.number().int().min(1).max(20),
    readTimeMs: z.number().int().min(500).max(600000),
    scrollAmountPx: z.number().int().min(10).max(2000),
    stayTimeMs: z.number().int().min(1000).max(3600000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid scroll configuration.' });
    return;
  }
  const store = loadStore();
  store.scroll = parsed.data;
  saveStore(store);
  appendLog('INFO', 'Scroll System', `Scroll system ${parsed.data.enabled ? 'enabled' : 'disabled'} (${parsed.data.mode}, ${parsed.data.direction}).`);
  res.json(store.scroll);
});

app.put('/api/internal-links', (req, res) => {
  const schema = z.object({
    enabled: z.boolean(),
    linksToOpen: z.number().int().min(1).max(20),
    openDelayMs: z.number().int().min(100).max(60000),
    readingTimeMs: z.number().int().min(500).max(300000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid internal links configuration.' });
    return;
  }
  const store = loadStore();
  store.internalLinks = parsed.data;
  saveStore(store);
  appendLog('INFO', 'Internal Links', `Internal link navigator ${parsed.data.enabled ? 'enabled' : 'disabled'} (${parsed.data.linksToOpen} links).`);
  res.json(store.internalLinks);
});

// --- Resolutions & User Agents ---
app.put('/api/resolutions', (req, res) => {
  const schema = z.object({
    activeCategory: z.enum(['desktop', 'mobile']),
    currentWidth: z.number().int().min(240).max(7680),
    currentHeight: z.number().int().min(240).max(4320),
    autoRotate: z.boolean(),
    rotatePerThread: z.number().int().min(1).max(100),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid resolution configuration.' });
    return;
  }
  const store = loadStore();
  store.resolutions = parsed.data;
  saveStore(store);
  appendLog('SUCCESS', 'Resolutions', `Viewport set to ${parsed.data.currentWidth} × ${parsed.data.currentHeight} (${parsed.data.activeCategory}).`);
  res.json(store.resolutions);
});

app.put('/api/user-agents', (req, res) => {
  const schema = z.object({
    selectedIds: z.array(z.string().max(80)).max(200),
    autoRotate: z.boolean(),
    rotateMode: z.enum(['random', 'sequential', 'weighted']),
    rotatePerThread: z.number().int().min(1).max(100),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid user-agent configuration.' });
    return;
  }
  const store = loadStore();
  store.userAgents = parsed.data;
  saveStore(store);
  appendLog('INFO', 'User Agents', `Updated pool (${parsed.data.selectedIds.length} active, auto-rotate ${parsed.data.autoRotate ? 'ON' : 'OFF'}).`);
  res.json(store.userAgents);
});

// --- Privacy Shield ---
app.put('/api/privacy', (req, res) => {
  const validIds = new Set(PRIVACY_CONTROLS.map((c) => c.id));
  const raw = req.body?.toggles;
  if (!raw || typeof raw !== 'object') {
    res.status(400).json({ error: 'Invalid privacy toggles payload.' });
    return;
  }
  const store = loadStore();
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (validIds.has(k) && typeof v === 'boolean') {
      store.privacy.toggles[k] = v;
    }
  }
  saveStore(store);
  const enabledCount = Object.values(store.privacy.toggles).filter(Boolean).length;
  appendLog('INFO', 'Privacy Shield', `Privacy controls updated (${enabledCount}/${PRIVACY_CONTROLS.length} active).`);
  res.json(store.privacy);
});

// --- Browsers ---
app.post('/api/browsers/toggle', (req, res) => {
  const schema = z.object({ id: z.string().min(1).max(80), installed: z.boolean() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid browser update.' });
    return;
  }
  const store = loadStore();
  const set = new Set(store.installedBrowserIds);
  if (parsed.data.installed) set.add(parsed.data.id);
  else set.delete(parsed.data.id);
  store.installedBrowserIds = Array.from(set);
  saveStore(store);
  appendLog('INFO', 'Browsers', `${parsed.data.installed ? 'Marked installed' : 'Removed'}: ${parsed.data.id}`);
  res.json({ installedBrowserIds: store.installedBrowserIds });
});

app.post('/api/browsers/custom', (req, res) => {
  const schema = z.object({
    name: z.string().min(1).max(80),
    engine: z.enum(['Chromium', 'Firefox', 'WebKit', 'Other']),
    executablePath: z.string().max(400).default(''),
    website: z.string().max(300).default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid custom browser fields.' });
    return;
  }
  const store = loadStore();
  const browser = {
    id: `custom-${crypto.randomUUID().slice(0, 8)}`,
    name: parsed.data.name.trim(),
    engine: parsed.data.engine,
    category: 'custom' as const,
    sizeLabel: '—',
    executablePath: parsed.data.executablePath.trim(),
    installed: true,
    website: parsed.data.website.trim(),
  };
  store.customBrowsers.push(browser);
  store.installedBrowserIds.push(browser.id);
  saveStore(store);
  appendLog('SUCCESS', 'Browsers', `Added custom browser profile "${browser.name}".`);
  res.status(201).json(browser);
});

app.delete('/api/browsers/custom/:id', (req, res) => {
  const store = loadStore();
  store.customBrowsers = store.customBrowsers.filter((b) => b.id !== req.params.id);
  store.installedBrowserIds = store.installedBrowserIds.filter((id) => id !== req.params.id);
  saveStore(store);
  res.json({ ok: true });
});

// --- Browser Management & Playwright Automation Engine ---
app.get('/api/browser-engine/overview', (_req, res) => {
  const store = loadStore();
  res.json({
    browsers: detectInstalledBrowsers(),
    profiles: listProfiles(),
    summary: getBrowserDashboardSummary(),
    history: store.browserCommandHistory,
  });
});

app.put('/api/browser-engine/preferred', (req, res) => {
  const schema = z.object({ browserId: z.enum(['chromium', 'chrome', 'edge', 'firefox']) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid browser ID.' });
    return;
  }
  const store = loadStore();
  store.preferredBrowser = parsed.data.browserId;
  saveStore(store);
  appendLog('INFO', 'Browser Launcher', `Preferred browser set to ${parsed.data.browserId}.`);
  res.json({ preferredBrowser: store.preferredBrowser });
});

const profileConfigSchemaFields = {
  name: z.string().min(1).max(100).optional(),
  browserId: z.enum(['chromium', 'chrome', 'edge', 'firefox']).optional(),
  notes: z.string().max(2000).optional(),
  proxyId: z.string().max(120).nullable().optional(),
  os: z.enum(['windows', 'macos', 'linux', 'android', 'ios']).optional(),
  userAgent: z.string().max(600).optional(),
  group: z.string().max(60).optional(),
  tags: z.array(z.string().max(40)).max(20).optional(),
  cookieImport: z.string().max(20000).optional(),
  proxyMode: z.enum(['direct', 'saved', 'custom', 'rotating']).optional(),
  customProxy: z
    .object({
      protocol: z.enum(['http', 'https', 'socks4', 'socks5']),
      host: z.string().min(1).max(255),
      port: z.number().int().min(1).max(65535),
      username: z.string().max(120).optional(),
      password: z.string().max(200).optional(),
    })
    .nullable()
    .optional(),
  platformTabs: z.array(z.string().max(500)).max(15).optional(),
  platformAccounts: z
    .array(
      z.object({
        id: z.string().min(1).max(80),
        label: z.string().min(1).max(120),
        url: z.string().max(500),
      })
    )
    .max(20)
    .optional(),
  fingerprint: z
    .object({
      webrtc: z.enum(['forward', 'replace', 'real', 'disabled', 'proxy_udp']),
      timezoneMode: z.enum(['based_on_ip', 'real', 'custom']),
      customTimezone: z.string().max(80),
      locationMode: z.enum(['based_on_ip', 'custom', 'block']),
      locationPermission: z.enum(['ask', 'allow']),
      customLat: z.number().min(-90).max(90),
      customLng: z.number().min(-180).max(180),
      languageMode: z.enum(['based_on_ip', 'custom']),
      customLanguage: z.string().max(40),
      displayLanguageMode: z.enum(['based_on_language', 'real', 'custom']),
      customDisplayLanguage: z.string().max(40),
      screenMode: z.enum(['random', 'predefined', 'custom']),
      screenWidth: z.number().int().min(320).max(3840),
      screenHeight: z.number().int().min(240).max(2160),
      fontsMode: z.enum(['default', 'custom']),
      canvasMode: z.enum(['real', 'noise']),
      webglImageMode: z.enum(['real', 'noise']),
      audioContextMode: z.enum(['real', 'noise']),
      mediaDevicesMode: z.enum(['real', 'noise']),
      clientRectsMode: z.enum(['real', 'noise']),
      speechVoicesMode: z.enum(['real', 'noise']),
      webgpuMode: z.enum(['based_on_webgl', 'real', 'disabled']),
      cpuCores: z.number().int().min(1).max(128),
      memoryGb: z.number().int().min(1).max(512),
      deviceName: z.string().max(80),
      macAddress: z.string().max(40),
      doNotTrack: z.enum(['default', 'open', 'close']),
      portScanProtection: z.boolean(),
      hardwareAcceleration: z.enum(['default', 'disabled']),
      disableTlsFeatures: z.boolean(),
      noiseSeed: z.string().max(40),
    })
    .optional(),
  extensionMode: z.enum(['team', 'custom', 'builtin']).optional(),
  customExtensionIds: z.array(z.string().max(120)).max(60).optional(),
  advanced: z
    .object({
      dataSyncMode: z.enum(['global', 'custom']),
      browserSettingsMode: z.enum(['global', 'custom']),
      randomFingerprintOnLaunch: z.boolean(),
    })
    .optional(),
};

app.get('/api/browser-engine/groups', (_req, res) => {
  const store = loadStore();
  res.json({ groups: store.profileGroups ?? ['Ungrouped', 'QA Testing', 'Research', 'Staging'] });
});

app.post('/api/browser-engine/groups', (req, res) => {
  const parsed = z.object({ name: z.string().min(1).max(50) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid group name.' });
    return;
  }
  const store = loadStore();
  const name = parsed.data.name.trim();
  const groups = store.profileGroups ?? ['Ungrouped', 'QA Testing', 'Research', 'Staging'];
  if (!groups.some((g) => g.toLowerCase() === name.toLowerCase())) {
    groups.push(name);
    store.profileGroups = groups;
    saveStore(store);
  }
  res.status(201).json({ groups });
});

app.post('/api/browser-engine/profiles', (req, res) => {
  const schema = z.object({
    ...profileConfigSchemaFields,
    name: z.string().min(1).max(100),
    browserId: z.enum(['chromium', 'chrome', 'edge', 'firefox']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile details.' });
    return;
  }
  try {
    res.status(201).json(createProfile(parsed.data));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create profile.' });
  }
});

app.patch('/api/browser-engine/profiles/:id', (req, res) => {
  const schema = z.object(profileConfigSchemaFields);
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile update.' });
    return;
  }
  try {
    res.json(updateProfile(req.params.id, parsed.data));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update profile.' });
  }
});

// ==================== Extensions API ====================
const validExtCategories = [
  'Workflow and planning',
  'Tools',
  'Privacy and security',
  'Developer tools',
  'Shopping',
  'Education',
  'Social Networking',
  'Accessibility',
  'Just for Fun',
] as const;

app.get('/api/extensions', (_req, res) => {
  const store = loadStore();
  res.json({
    categories: EXTENSION_CATEGORIES,
    recommended: RECOMMENDED_EXTENSIONS,
    team: store.extensions ?? [BUILT_IN_ROUTEPULSE_EXTENSION],
  });
});

app.post('/api/extensions/team', (req, res) => {
  const addRecommendedSchema = z.object({
    recommendedId: z.string().min(1).max(100),
    localPath: z.string().max(500).optional(),
  });
  const addCustomSchema = z.object({
    name: z.string().min(1).max(100),
    description: z.string().max(400).optional(),
    category: z.enum(validExtCategories).optional(),
    providerUrl: z.string().max(500).optional(),
    localPath: z.string().max(500).optional(),
    shortCode: z.string().max(4).optional(),
    accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  });

  const store = loadStore();
  const team = store.extensions ?? [BUILT_IN_ROUTEPULSE_EXTENSION];

  const recParsed = addRecommendedSchema.safeParse(req.body);
  if (recParsed.success) {
    const template = RECOMMENDED_EXTENSIONS.find((e) => e.id === recParsed.data.recommendedId);
    if (!template) {
      res.status(404).json({ error: 'Recommended extension not found.' });
      return;
    }
    const existing = team.find((e) => e.id === template.id);
    if (existing) {
      existing.enabled = true;
      if (!existing.iconUrl && template.iconUrl) existing.iconUrl = template.iconUrl;
      if (recParsed.data.localPath !== undefined) existing.localPath = recParsed.data.localPath.trim();
      saveStore(store);
      res.json(existing);
      return;
    }
    const record: ExtensionRecord = {
      id: template.id,
      name: template.name,
      description: template.description,
      category: template.category,
      provider: template.provider,
      providerUrl: template.providerUrl,
      iconUrl: template.iconUrl,
      localPath: recParsed.data.localPath?.trim() || '',
      shortCode: template.shortCode,
      accent: template.accent,
      source: template.builtIn ? 'builtin' : 'recommended',
      enabled: true,
      builtIn: Boolean(template.builtIn),
      addedAt: new Date().toISOString(),
    };
    team.push(record);
    store.extensions = team;
    saveStore(store);
    appendLog('SUCCESS', 'Extensions', `Added "${record.name}" to team extensions.`);
    res.status(201).json(record);
    return;
  }

  const customParsed = addCustomSchema.safeParse(req.body);
  if (!customParsed.success) {
    res.status(400).json({ error: 'Invalid extension details.' });
    return;
  }
  const url = (customParsed.data.providerUrl ?? '').trim();
  if (url && !/^https?:\/\//i.test(url)) {
    res.status(400).json({ error: 'Extension store URL must start with http:// or https://.' });
    return;
  }
  const name = customParsed.data.name.trim();
  const initials = (customParsed.data.shortCode?.trim() || name.replace(/[^a-zA-Z0-9]/g, '').slice(0, 2) || 'EX').toUpperCase();
  const record: ExtensionRecord = {
    id: `ext-custom-${crypto.randomUUID().slice(0, 8)}`,
    name,
    description: (customParsed.data.description ?? '').trim() || 'Custom user extension.',
    category: (customParsed.data.category ?? 'Tools') as ExtensionCategory,
    provider: 'Custom',
    providerUrl: url,
    localPath: (customParsed.data.localPath ?? '').trim(),
    shortCode: initials.slice(0, 2),
    accent: customParsed.data.accent ?? '#0D9488',
    source: 'custom',
    enabled: true,
    addedAt: new Date().toISOString(),
  };
  team.push(record);
  store.extensions = team;
  saveStore(store);
  appendLog('SUCCESS', 'Extensions', `Added custom extension "${record.name}".`);
  res.status(201).json(record);
});

const CWS_ICON_DIR = path.join(DATA_DIR, 'extensions', 'icons');

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;|&apos;/gi, "'")
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)))
    .trim();
}

app.get('/api/extensions/icon/:file', (req, res) => {
  const file = String(req.params.file || '');
  if (!/^[a-p]{32}\.(png|jpg|webp)$/i.test(file)) {
    res.status(400).json({ error: 'Invalid icon identifier.' });
    return;
  }
  const target = path.join(CWS_ICON_DIR, file);
  if (!target.startsWith(CWS_ICON_DIR + path.sep) || !fs.existsSync(target)) {
    res.status(404).end();
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=604800');
  res.sendFile(target);
});

app.post('/api/extensions/from-cws', async (req, res) => {
  const schema = z.object({
    url: z.string().min(10).max(600),
    category: z.enum(validExtCategories).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid Chrome Web Store URL.' });
    return;
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(parsed.data.url.trim());
  } catch {
    res.status(400).json({ error: 'Enter a valid https:// Chrome Web Store URL.' });
    return;
  }

  const host = parsedUrl.hostname.toLowerCase();
  const isCwsHost =
    parsedUrl.protocol === 'https:' &&
    (host === 'chromewebstore.google.com' ||
      (host === 'chrome.google.com' && parsedUrl.pathname.startsWith('/webstore/detail/')));
  const idMatch = parsedUrl.pathname.match(/\/([a-p]{32})(?:\/|$)/i);
  if (!isCwsHost || !idMatch) {
    res.status(400).json({
      error: 'URL must be a Chrome Web Store extension link (e.g. https://chromewebstore.google.com/detail/.../<id>).',
    });
    return;
  }

  const extId = idMatch[1].toLowerCase();
  const canonicalUrl = `https://chromewebstore.google.com/detail/${extId}`;
  const store = loadStore();
  const team = store.extensions ?? [BUILT_IN_ROUTEPULSE_EXTENSION];
  const existing = team.find((e) => e.id === `ext-cws-${extId}` || (e.providerUrl && e.providerUrl.includes(extId)));
  if (existing) {
    existing.enabled = true;
    saveStore(store);
    res.json(existing);
    return;
  }

  let fetchedName = `Chrome Extension (${extId.slice(0, 6)})`;
  let fetchedDesc = 'Extension added from the Chrome Web Store.';
  let iconUrl: string | undefined;

  try {
    const htmlRes = await fetch(canonicalUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(10000),
    });
    if (htmlRes.ok) {
      const html = await htmlRes.text();
      const rawTitle =
        html.match(/property="og:title"\s+content="([^"]+)"/i)?.[1] ??
        html.match(/content="([^"]+)"\s+property="og:title"/i)?.[1] ??
        html.match(/<title>([^<]+)<\/title>/i)?.[1];
      if (rawTitle) {
        const cleaned = decodeHtmlEntities(rawTitle).replace(/\s*[-–|]\s*Chrome Web Store$/i, '').trim();
        if (cleaned) fetchedName = cleaned.slice(0, 100);
      }

      const rawDesc =
        html.match(/property="og:description"\s+content="([^"]+)"/i)?.[1] ??
        html.match(/content="([^"]+)"\s+property="og:description"/i)?.[1] ??
        html.match(/name="description"\s+content="([^"]+)"/i)?.[1];
      if (rawDesc) {
        const cleaned = decodeHtmlEntities(rawDesc).slice(0, 320);
        if (cleaned) fetchedDesc = cleaned;
      }

      const rawOgImg =
        html.match(/property="og:image"\s+content="([^"]+)"/i)?.[1] ??
        html.match(/content="([^"]+)"\s+property="og:image"/i)?.[1];
      if (rawOgImg) {
        try {
          const imgUrl = new URL(decodeHtmlEntities(rawOgImg));
          if (imgUrl.protocol === 'https:' && imgUrl.hostname.toLowerCase().endsWith('googleusercontent.com')) {
            const hiRes = imgUrl.toString().replace(/=s\d+/, '=s128');
            const imgRes = await fetch(hiRes, { signal: AbortSignal.timeout(8000) });
            const ct = (imgRes.headers.get('content-type') || '').toLowerCase();
            if (imgRes.ok && ct.startsWith('image/')) {
              const buf = Buffer.from(await imgRes.arrayBuffer());
              if (buf.length > 0 && buf.length <= 512 * 1024) {
                const imgExt = ct.includes('png') ? 'png' : ct.includes('webp') ? 'webp' : 'jpg';
                fs.mkdirSync(CWS_ICON_DIR, { recursive: true });
                const iconFile = `${extId}.${imgExt}`;
                fs.writeFileSync(path.join(CWS_ICON_DIR, iconFile), buf);
                iconUrl = `/api/extensions/icon/${iconFile}`;
              }
            }
          }
        } catch {
          // Ignore icon download errors; fall back to monogram badge
        }
      }
    }
  } catch {
    res.status(502).json({
      error: 'Could not reach the Chrome Web Store right now. Check your network connection or use Upload file.',
    });
    return;
  }

  const initials = (fetchedName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 2) || 'EX').toUpperCase();
  const record: ExtensionRecord = {
    id: `ext-cws-${extId}`,
    name: fetchedName,
    description: fetchedDesc,
    category: (parsed.data.category ?? 'Tools') as ExtensionCategory,
    provider: 'Chrome Web Store',
    providerUrl: parsedUrl.toString(),
    iconUrl,
    localPath: '',
    shortCode: initials,
    accent: '#0D9488',
    source: 'custom',
    enabled: true,
    addedAt: new Date().toISOString(),
  };
  team.push(record);
  store.extensions = team;
  saveStore(store);
  appendLog('SUCCESS', 'Extensions', `Imported "${record.name}" from Chrome Web Store.`);
  res.status(201).json(record);
});

app.patch('/api/extensions/team/:id', (req, res) => {
  const schema = z.object({
    enabled: z.boolean().optional(),
    name: z.string().min(1).max(100).optional(),
    description: z.string().max(400).optional(),
    category: z.enum(validExtCategories).optional(),
    providerUrl: z.string().max(500).optional(),
    localPath: z.string().max(500).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid extension update.' });
    return;
  }
  const store = loadStore();
  const target = (store.extensions ?? []).find((e) => e.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'Extension not found in team list.' });
    return;
  }
  if (parsed.data.providerUrl !== undefined) {
    const trimmed = parsed.data.providerUrl.trim();
    if (trimmed && !/^https?:\/\//i.test(trimmed)) {
      res.status(400).json({ error: 'Extension store URL must start with http:// or https://.' });
      return;
    }
    target.providerUrl = trimmed;
  }
  if (parsed.data.enabled !== undefined) target.enabled = parsed.data.enabled;
  if (parsed.data.name !== undefined && !target.builtIn) target.name = parsed.data.name.trim();
  if (parsed.data.description !== undefined && !target.builtIn) target.description = parsed.data.description.trim();
  if (parsed.data.category !== undefined && !target.builtIn) target.category = parsed.data.category as ExtensionCategory;
  if (parsed.data.localPath !== undefined) target.localPath = parsed.data.localPath.trim();
  saveStore(store);
  res.json(target);
});

app.delete('/api/extensions/team/:id', (req, res) => {
  const store = loadStore();
  const team = store.extensions ?? [];
  const target = team.find((e) => e.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'Extension not found in team list.' });
    return;
  }
  if (target.builtIn) {
    res.status(400).json({ error: 'The built-in RoutePulse Task Browser extension cannot be removed.' });
    return;
  }
  store.extensions = team.filter((e) => e.id !== req.params.id);
  saveStore(store);
  appendLog('INFO', 'Extensions', `Removed "${target.name}" from team extensions.`);
  res.json({ ok: true });
});

app.delete('/api/browser-engine/profiles/:id', async (req, res) => {
  try {
    await deleteProfile(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to delete profile.' });
  }
});

app.post('/api/browser-engine/profiles/:id/launch', async (req, res) => {
  const schema = z.object({
    mode: z.enum(['visible', 'headless']).optional(),
    initialUrl: z.string().max(500).optional(),
    proxyId: z.string().max(120).nullable().optional(),
  });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid launch options.' });
    return;
  }
  try {
    res.json(await launchProfile(req.params.id, parsed.data));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to launch browser.' });
  }
});

app.post('/api/browser-engine/profiles/:id/stop', async (req, res) => {
  try {
    res.json(await stopProfile(req.params.id));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to stop browser.' });
  }
});

app.post('/api/browser-engine/profiles/:id/restart', async (req, res) => {
  const schema = z.object({
    mode: z.enum(['visible', 'headless']).optional(),
    initialUrl: z.string().max(500).optional(),
    proxyId: z.string().max(120).nullable().optional(),
  });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid restart options.' });
    return;
  }
  try {
    res.json(await restartProfile(req.params.id, parsed.data));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to restart browser.' });
  }
});

app.post('/api/browser-engine/profiles/:id/clear-data', async (req, res) => {
  try {
    res.json(await clearProfileData(req.params.id));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to clear profile data.' });
  }
});

app.post('/api/browser-engine/commands', async (req, res) => {
  const schema = z.object({
    profileId: z.string().min(1).max(80),
    command: z.enum([
      'OPEN_URL',
      'CLICK_ELEMENT',
      'TYPE_TEXT',
      'SCROLL_PAGE',
      'SELECT_OPTION',
      'TAKE_SCREENSHOT',
      'GET_PAGE_TITLE',
      'GET_PAGE_URL',
      'WAIT_FOR_ELEMENT',
      'CLOSE_BROWSER',
    ]),
    url: z.string().max(1000).optional(),
    selector: z.string().max(400).optional(),
    text: z.string().max(2000).optional(),
    value: z.string().max(400).optional(),
    scrollY: z.number().min(-20000).max(20000).optional(),
    fullPage: z.boolean().optional(),
    timeoutMs: z.number().int().min(1000).max(30000).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid browser command payload.' });
    return;
  }
  try {
    const result = await executeBrowserCommand(parsed.data);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Command failed.' });
  }
});

app.post('/api/browser-engine/profiles/:id/audit', async (req, res) => {
  try {
    res.json(await runAccessibilityAudit(req.params.id));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Audit failed.' });
  }
});

app.get('/api/browser-engine/profiles/:id/cookies', async (req, res) => {
  try {
    res.json({ cookies: await getProfileCookies(req.params.id) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Could not inspect cookies.' });
  }
});

app.post('/api/browser-engine/profiles/:id/cookies/clear', async (req, res) => {
  const schema = z.object({ domain: z.string().min(1).max(200) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Domain is required.' });
    return;
  }
  try {
    res.json(await clearProfileDomainCookies(req.params.id, parsed.data.domain));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Could not clear cookies.' });
  }
});

app.get('/api/browser-engine/profiles/:id/backup', async (req, res) => {
  try {
    const backup = await exportProfileBackup(req.params.id);
    const safeId = req.params.id.slice(0, 8).replace(/[^a-zA-Z0-9-]/g, '') || 'profile';
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="routepulse-profile-${safeId}.json"`);
    res.send(JSON.stringify(backup, null, 2));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Backup export failed.' });
  }
});

// --- RPA Processes, Groups & Live Playwright Runner ---
const rpaActionTypeEnum = z.enum([
  'click', 'input', 'scroll', 'key', 'nav', 'wait',
  'new_tab', 'close_tab', 'close_other_tabs', 'switch_tab', 'access_website',
  'refresh_page', 'go_back', 'screenshot', 'hover', 'dropdown', 'focus',
  'input_file', 'eval_js', 'keys', 'key_combo',
  'wait_time', 'wait_element', 'wait_request_finish',
  'get_url', 'get_clipboard', 'get_element', 'get_focused_element',
  'save_txt', 'save_excel', 'download_file', 'import_excel', 'import_txt',
  'get_email', 'get_verification_code', 'listen_requests', 'listen_responses',
  'stop_listening', 'get_cookie', 'clear_cookie',
  'extract_txt', 'convert_json', 'extract_field', 'random_extract',
  'update_profile_remark', 'update_profile_tag',
  'new_browser', 'run_process', 'if_statement', 'for_elements', 'for_times',
  'for_data', 'while_loop', 'exit_loop', 'quit_browser',
  'tool_2captcha', 'tool_google_sheet', 'tool_openai',
]);

const rpaActionSchema = z.object({
  id: z.string().min(1).max(120),
  type: rpaActionTypeEnum,
  label: z.string().max(120).optional(),
  category: z.enum([
    'web', 'keyboard', 'waits', 'get_data', 'data_processing', 'profile', 'process', 'third_party',
  ]).optional(),
  selector: z.string().max(500).default(''),
  value: z.string().max(4000).default(''),
  timestampMs: z.number().min(0).default(0),
  enabled: z.boolean().optional(),
  params: z.record(z.string(), z.union([z.string().max(4000), z.number(), z.boolean()])).optional(),
  outputVar: z.string().max(80).optional(),
  comment: z.string().max(400).optional(),
});

const rpaProcessSchema = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(500).optional(),
  group: z.string().max(80).optional(),
  targetUrl: z.string().max(500).default(''),
  speed: z.number().min(0.25).max(8).default(1),
  durationSec: z.number().min(0).max(86400).default(0),
  onError: z.enum(['skip', 'stop', 'retry']).optional(),
  retryCount: z.number().int().min(1).max(3).optional(),
  afterTab: z.enum(['clear', 'keep']).optional(),
  afterBrowser: z.enum(['quit', 'keep']).optional(),
  targetProfileId: z.string().max(80).nullable().optional(),
  actions: z.array(rpaActionSchema).max(200),
});

app.get('/api/rpa/groups', (_req, res) => {
  const store = loadStore();
  res.json({ groups: store.rpaGroups ?? ['General', 'QA Testing', 'Data Capture'] });
});

app.post('/api/rpa/groups', (req, res) => {
  const parsed = z.object({ name: z.string().min(1).max(60) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Group name is required.' });
    return;
  }
  const clean = parsed.data.name.trim();
  const store = loadStore();
  const list = store.rpaGroups ?? [];
  if (!list.some((g) => g.toLowerCase() === clean.toLowerCase())) {
    list.push(clean);
    store.rpaGroups = list;
    saveStore(store);
    appendLog('INFO', 'RPA', `Created process group "${clean}".`);
  }
  res.status(201).json({ groups: store.rpaGroups });
});

app.delete('/api/rpa/groups/:name', (req, res) => {
  let target: string;
  try {
    target = decodeURIComponent(req.params.name);
  } catch {
    res.status(400).json({ error: 'Malformed group name encoding.' });
    return;
  }
  const store = loadStore();
  store.rpaGroups = (store.rpaGroups ?? []).filter((g) => g !== target);
  for (const rec of store.rpaRecordings) {
    if (rec.group === target) rec.group = 'Ungrouped';
  }
  saveStore(store);
  res.json({ groups: store.rpaGroups });
});

app.get('/api/rpa/run/status', (_req, res) => {
  res.json(getRpaRunStatus());
});

app.post('/api/rpa/run/stop', (_req, res) => {
  const stopped = requestStopRpaRun();
  res.json({ ok: true, stopRequested: stopped, status: getRpaRunStatus() });
});

app.post('/api/rpa/run', async (req, res) => {
  const schema = z.object({
    processId: z.string().max(80).nullable().optional(),
    processName: z.string().min(1).max(120).default('Debug Run'),
    profileId: z.string().min(1).max(80),
    targetUrl: z.string().max(500).optional(),
    speed: z.number().min(0.25).max(8).optional(),
    onError: z.enum(['skip', 'stop', 'retry']).optional(),
    retryCount: z.number().int().min(1).max(3).optional(),
    afterTab: z.enum(['clear', 'keep']).optional(),
    afterBrowser: z.enum(['quit', 'keep']).optional(),
    actions: z.array(rpaActionSchema).min(1).max(200),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid RPA execution payload.' });
    return;
  }
  try {
    const run = await startRpaDebugRun({
      ...parsed.data,
      actions: parsed.data.actions as RpaAction[],
    });
    res.json({ ok: run.status === 'completed', run });
  } catch (err) {
    res.status(400).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to execute RPA workflow.',
    });
  }
});

app.post('/api/rpa', (req, res) => {
  const parsed = rpaProcessSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid RPA process payload.' });
    return;
  }
  const store = loadStore();
  const now = new Date().toISOString();
  const groupName = parsed.data.group?.trim() || 'Ungrouped';
  if (groupName !== 'Ungrouped' && !(store.rpaGroups ?? []).includes(groupName)) {
    store.rpaGroups = [...(store.rpaGroups ?? []), groupName];
  }
  const rec = {
    id: crypto.randomUUID(),
    ...parsed.data,
    group: groupName,
    actions: parsed.data.actions.map((a) => ({
      ...a,
      type: a.type as RpaOperationType,
      category: a.category as RpaOperationCategory | undefined,
    })),
    createdAt: now,
    updatedAt: now,
    lastPlayedAt: null,
  };
  store.rpaRecordings.unshift(rec);
  saveStore(store);
  appendLog('SUCCESS', 'RPA', `Saved process "${rec.name}" (${rec.actions.length} steps).`);
  res.status(201).json(rec);
});

app.put('/api/rpa/:id', (req, res) => {
  const parsed = rpaProcessSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid RPA process update payload.' });
    return;
  }
  const store = loadStore();
  const idx = store.rpaRecordings.findIndex((r) => r.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'RPA process not found.' });
    return;
  }
  const groupName = parsed.data.group?.trim() || 'Ungrouped';
  if (groupName !== 'Ungrouped' && !(store.rpaGroups ?? []).includes(groupName)) {
    store.rpaGroups = [...(store.rpaGroups ?? []), groupName];
  }
  const prev = store.rpaRecordings[idx];
  const updated = {
    ...prev,
    ...parsed.data,
    group: groupName,
    actions: parsed.data.actions.map((a) => ({
      ...a,
      type: a.type as RpaOperationType,
      category: a.category as RpaOperationCategory | undefined,
    })),
    updatedAt: new Date().toISOString(),
  };
  store.rpaRecordings[idx] = updated;
  saveStore(store);
  appendLog('SUCCESS', 'RPA', `Updated process "${updated.name}" (${updated.actions.length} steps).`);
  res.json(updated);
});

app.delete('/api/rpa/:id', (req, res) => {
  const store = loadStore();
  const before = store.rpaRecordings.length;
  const target = store.rpaRecordings.find((r) => r.id === req.params.id);
  store.rpaRecordings = store.rpaRecordings.filter((r) => r.id !== req.params.id);
  if (store.rpaRecordings.length === before) {
    res.status(404).json({ error: 'RPA process not found.' });
    return;
  }
  saveStore(store);
  appendLog('WARNING', 'RPA', `Deleted process "${target?.name ?? req.params.id}".`);
  res.json({ ok: true });
});

// --- Schedules ---
app.post('/api/schedules', (req, res) => {
  const schema = z.object({
    name: z.string().min(1).max(120),
    type: z.enum(['delay', 'specific', 'weekly']),
    delayHours: z.number().int().min(0).max(168).default(0),
    delayMinutes: z.number().int().min(0).max(59).default(10),
    delaySeconds: z.number().int().min(0).max(59).default(0),
    runAtIso: z.string().nullable().default(null),
    weekdays: z.array(z.string().max(10)).default([]),
    timeOfDay: z.string().max(10).default('09:00'),
    trafficMode: z.enum(['organic', 'direct', 'referral', 'maps']).default('direct'),
    targetUrl: z.string().min(4).max(500),
    threads: z.number().int().min(1).max(100).default(5),
    sessions: z.number().int().min(1).max(100000).default(10),
    keyword: z.string().max(200).default(''),
    referrerPlatform: z.string().max(80).default('Random'),
    headless: z.boolean().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid schedule payload.' });
    return;
  }
  const safe = isSafePublicTargetUrl(parsed.data.targetUrl);
  if (!safe.ok) {
    res.status(400).json({ error: safe.reason });
    return;
  }
  const store = loadStore();
  const delayMs = ((parsed.data.delayHours * 60 + parsed.data.delayMinutes) * 60 + parsed.data.delaySeconds) * 1000;
  const nextRunAt =
    parsed.data.type === 'delay'
      ? new Date(Date.now() + Math.max(1000, delayMs)).toISOString()
      : parsed.data.runAtIso || new Date(Date.now() + 3600000).toISOString();

  const item = {
    id: crypto.randomUUID(),
    ...parsed.data,
    active: true,
    nextRunAt,
    createdAt: new Date().toISOString(),
  };
  store.schedules.unshift(item);
  saveStore(store);
  appendLog('SUCCESS', 'Schedule', `Activated schedule "${item.name}" (${item.type}).`);
  res.status(201).json(item);
});

app.patch('/api/schedules/:id', (req, res) => {
  const parsed = z.object({ active: z.boolean().optional() }).safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid schedule update.' });
    return;
  }
  const store = loadStore();
  const item = store.schedules.find((s) => s.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'Schedule not found.' });
    return;
  }
  if (typeof parsed.data.active === 'boolean') item.active = parsed.data.active;
  saveStore(store);
  res.json(item);
});

app.delete('/api/schedules/:id', (req, res) => {
  const store = loadStore();
  store.schedules = store.schedules.filter((s) => s.id !== req.params.id);
  saveStore(store);
  appendLog('WARNING', 'Schedule', 'Schedule removed.');
  res.json({ ok: true });
});

// --- Settings & Reset ---
app.put('/api/settings', (req, res) => {
  const settingsSchema = z.object({
    general: z.object({
      language: z.string().min(1).max(40).optional(),
      timezone: z.string().min(1).max(80).optional(),
      autoStartOnBoot: z.boolean().optional(),
      minimizeToTray: z.boolean().optional(),
      desktopNotifications: z.boolean().optional(),
      autoSaveConfig: z.boolean().optional(),
    }).optional(),
    browser: z.object({
      engine: z.string().min(1).max(60).optional(),
      headlessMode: z.enum(['visible', 'headless']).optional(),
      width: z.number().int().min(240).max(7680).optional(),
      height: z.number().int().min(240).max(4320).optional(),
      enableJs: z.boolean().optional(),
      loadImages: z.boolean().optional(),
      enableCookies: z.boolean().optional(),
      blockAds: z.boolean().optional(),
      randomizeViewport: z.boolean().optional(),
    }).optional(),
    traffic: z.object({
      defaultSessions: z.number().int().min(1).max(100000).optional(),
      defaultPagesPerSession: z.number().int().min(1).max(50).optional(),
      minDelaySec: z.number().min(0).max(600).optional(),
      maxDelaySec: z.number().min(0).max(600).optional(),
      visitOrder: z.enum(['sequential', 'random', 'round-robin']).optional(),
      rotateTrafficSources: z.boolean().optional(),
      simulateScroll: z.boolean().optional(),
      simulateMouse: z.boolean().optional(),
      waitAfterCompletion: z.boolean().optional(),
    }).optional(),
    notifications: z.object({
      campaignStarted: z.boolean().optional(),
      campaignCompleted: z.boolean().optional(),
      campaignError: z.boolean().optional(),
      proxyFailureAlert: z.boolean().optional(),
      desktopMethod: z.boolean().optional(),
      emailMethod: z.boolean().optional(),
      emailAddress: z.string().max(200).optional(),
    }).optional(),
    advanced: z.object({
      maxConcurrentSessions: z.number().int().min(1).max(200).optional(),
      requestTimeoutSec: z.number().int().min(1).max(300).optional(),
      logLevel: z.enum(['INFO', 'SUCCESS', 'WARNING', 'ERROR']).optional(),
      maxLogSizeMb: z.number().int().min(1).max(1000).optional(),
      proxyValidationConcurrency: z.number().int().min(1).max(100).optional(),
      proxyTimeoutMs: z.number().int().min(500).max(30000).optional(),
      requireWorkingProxy: z.boolean().optional(),
      allowDeadProxies: z.boolean().optional(),
    }).optional(),
  });
  const parsed = settingsSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid settings payload.' });
    return;
  }
  const store = loadStore();
  store.settings = {
    general: { ...store.settings.general, ...(parsed.data.general || {}) },
    browser: { ...store.settings.browser, ...(parsed.data.browser || {}) },
    traffic: { ...store.settings.traffic, ...(parsed.data.traffic || {}) },
    notifications: { ...store.settings.notifications, ...(parsed.data.notifications || {}) },
    advanced: { ...store.settings.advanced, ...(parsed.data.advanced || {}) },
  };
  saveStore(store);
  appendLog('SUCCESS', 'Settings', 'Application settings saved.');
  res.json(store.settings);
});

app.post('/api/settings/reset', (_req, res) => {
  res.json(resetAllSettings());
});

// --- Logs ---
app.get('/api/logs', (_req, res) => {
  res.json(loadStore().logs);
});

app.post('/api/logs', (req, res) => {
  const schema = z.object({
    level: z.enum(['INFO', 'SUCCESS', 'WARNING', 'ERROR']),
    source: z.string().min(1).max(60),
    message: z.string().min(1).max(400),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid log entry.' });
    return;
  }
  res.status(201).json(appendLog(parsed.data.level, parsed.data.source, parsed.data.message));
});

app.delete('/api/logs', (_req, res) => {
  const store = loadStore();
  store.logs = [];
  saveStore(store);
  res.json({ ok: true });
});

// --- Backup Export ---
app.get('/api/backup/export', (_req, res) => {
  const store = loadStore();
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', 'attachment; filename="routepulse-backup.json"');
  res.send(JSON.stringify(store, null, 2));
});

// Return JSON 404 for unknown API endpoints instead of SPA HTML
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Safe production error handler (malformed JSON / unexpected API errors)
app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (!req.path.startsWith('/api/')) {
    next(err);
    return;
  }
  if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Malformed JSON request body.' });
    return;
  }
  if (err instanceof URIError) {
    res.status(400).json({ error: 'Malformed URL encoding.' });
    return;
  }
  const msg = err instanceof Error ? err.message : 'Internal server error.';
  appendLog('ERROR', 'API', `${req.method} ${req.path}: ${msg}`);
  res.status(500).json({ error: 'An unexpected server error occurred.' });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = process.env.ROUTEPULSE_DIST_DIR
      ? path.resolve(process.env.ROUTEPULSE_DIST_DIR)
      : path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir, { dotfiles: 'deny' }));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, HOST, () => {
    console.log(`RoutePulse server running at http://${HOST}:${PORT}`);
  });
}

let shuttingDown = false;
const handleShutdown = async () => {
  if (shuttingDown) return;
  shuttingDown = true;
  requestStopRpaRun();
  await closeAllBrowsers();
  process.exit(0);
};
process.once('SIGINT', () => { void handleShutdown(); });
process.once('SIGTERM', () => { void handleShutdown(); });
process.on('message', (msg) => {
  if (msg === 'shutdown') void handleShutdown();
});

void startServer();
