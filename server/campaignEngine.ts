import http from 'node:http';
import type { EngineStatus, ProxyRecord } from '../shared/types.ts';
import { RESOLUTION_PRESETS, USER_AGENT_PRESETS } from '../shared/catalogs.ts';
import { appendLog, loadStore, saveStore } from './store.ts';
import { getCampaignProxiesSorted, isSafePublicTargetUrl, pickNextProxy } from './proxyService.ts';

let status: EngineStatus = {
  running: false,
  activeCampaignId: null,
  activeCampaignName: null,
  activeSessions: 0,
  totalVisitsThisRun: 0,
  successfulRequests: 0,
  failedRequests: 0,
  lastProxyUsed: null,
  lastStatusCode: null,
  startedAt: null,
  uptimeSeconds: 0,
};

let stopRequested = false;
let runTimer: ReturnType<typeof setTimeout> | null = null;
let uaCursor = 0;
let resCursor = 0;

export function getEngineStatus(): EngineStatus {
  const uptimeSeconds = status.running && status.startedAt
    ? Math.max(0, Math.floor((Date.now() - Date.parse(status.startedAt)) / 1000))
    : 0;
  return { ...status, uptimeSeconds };
}

function pickUserAgent(): { label: string; ua: string } {
  const store = loadStore();
  const device = store.dashboardConfig.deviceType;
  const pool = USER_AGENT_PRESETS.filter(
    (u) => store.userAgents.selectedIds.includes(u.id) && (device ? u.device === device : true)
  );
  const candidates = pool.length > 0 ? pool : USER_AGENT_PRESETS;
  if (store.userAgents.rotateMode === 'sequential') {
    const item = candidates[uaCursor % candidates.length];
    uaCursor += 1;
    return { label: item.label, ua: item.ua };
  }
  const item = candidates[Math.floor(Math.random() * candidates.length)];
  return { label: item.label, ua: item.ua };
}

function pickResolution(): string {
  const store = loadStore();
  if (!store.resolutions.autoRotate) {
    return `${store.resolutions.currentWidth}x${store.resolutions.currentHeight}`;
  }
  const pool = RESOLUTION_PRESETS.filter((r) => r.device === store.resolutions.activeCategory);
  const item = pool[resCursor % pool.length] ?? RESOLUTION_PRESETS[0];
  resCursor += 1;
  return `${item.width}x${item.height}`;
}

function buildReferrer(mode: string, platform: string, primaryEngine: string): string | null {
  if (mode === 'direct') return null;
  if (mode === 'maps') return 'https://www.google.com/maps/';
  if (mode === 'organic') {
    if (primaryEngine === 'bing') return 'https://www.bing.com/';
    if (primaryEngine === 'yahoo') return 'https://search.yahoo.com/';
    return 'https://www.google.com/';
  }
  if (platform && platform !== 'Random') {
    return `https://${platform.toLowerCase().replace(/\s+/g, '')}.com/`;
  }
  const defaults = ['https://www.reddit.com/', 'https://x.com/', 'https://www.linkedin.com/', 'https://news.ycombinator.com/'];
  return defaults[Math.floor(Math.random() * defaults.length)];
}

function probeTargetViaProxy(
  targetUrl: URL,
  proxy: ProxyRecord,
  userAgent: string,
  referrer: string | null,
  dnt: boolean,
  timeoutMs: number
): Promise<{ ok: boolean; statusCode: number | null; latencyMs: number; error: string | null }> {
  return new Promise((resolve) => {
    const start = Date.now();
    let done = false;
    const finish = (ok: boolean, statusCode: number | null, error: string | null) => {
      if (done) return;
      done = true;
      resolve({ ok, statusCode, latencyMs: Date.now() - start, error });
    };

    const headers: Record<string, string> = {
      Host: targetUrl.host,
      'User-Agent': userAgent,
      Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
      Connection: 'close',
    };
    if (referrer) headers['Referer'] = referrer;
    if (dnt) headers['DNT'] = '1';
    if (proxy.username && proxy.password) {
      headers['Proxy-Authorization'] = `Basic ${Buffer.from(`${proxy.username}:${proxy.password}`).toString('base64')}`;
    }

    // Standard HTTP forward proxy request (safe public targets only)
    const req = http.request({
      host: proxy.ip,
      port: proxy.port,
      method: 'HEAD',
      path: targetUrl.protocol === 'http:' ? targetUrl.toString() : `http://${targetUrl.host}${targetUrl.pathname || '/'}`,
      timeout: timeoutMs,
      headers,
    });

    req.once('response', (res) => {
      res.resume();
      const code = res.statusCode ?? null;
      finish(Boolean(code && code >= 200 && code < 500), code, null);
    });

    req.once('timeout', () => {
      req.destroy();
      finish(false, null, 'Timeout');
    });

    req.once('error', (err) => {
      const code = (err as NodeJS.ErrnoException).code;
      finish(false, null, code || err.message || 'Proxy request failed');
    });

    req.end();
  });
}

export function startCampaignRun(campaignId?: string): { ok: boolean; message: string; status: EngineStatus } {
  if (status.running) {
    return { ok: false, message: 'A campaign run is already active.', status: getEngineStatus() };
  }

  const store = loadStore();
  const campaign = campaignId ? store.campaigns.find((c) => c.id === campaignId) : null;
  const rawTarget = (campaign?.url || store.dashboardConfig.targetUrl || '').trim();

  if (!rawTarget) {
    return { ok: false, message: 'Enter a target website URL before starting a campaign.', status: getEngineStatus() };
  }

  const targetCheck = isSafePublicTargetUrl(rawTarget);
  if (!targetCheck.ok) {
    appendLog('ERROR', 'Engine', `Blocked target URL: ${targetCheck.reason}`);
    return { ok: false, message: targetCheck.reason, status: getEngineStatus() };
  }

  const allowDead = Boolean(store.settings.advanced.allowDeadProxies);
  const proxyPool = getCampaignProxiesSorted(allowDead);
  if (store.settings.advanced.requireWorkingProxy && proxyPool.length === 0) {
    appendLog(
      'WARNING',
      'Engine',
      allowDead
        ? 'Cannot start: proxy pool is empty. Scrape or import proxies first.'
        : 'Cannot start: no validated working proxies in pool. Enable "Allow dead & untested proxies" in Settings or validate proxies first.'
    );
    return {
      ok: false,
      message: allowDead
        ? 'Proxy pool is empty. Scrape or import proxies first.'
        : 'No working proxies found. Validate proxies first or enable "Allow dead & untested proxies" in Settings.',
      status: getEngineStatus(),
    };
  }

  stopRequested = false;
  const startedAt = new Date().toISOString();
  const sessionsTarget = Math.max(1, campaign?.sessionsTarget ?? store.dashboardConfig.sessions);
  const mode = campaign?.trafficMode ?? store.dashboardConfig.trafficMode;

  if (campaign) {
    campaign.status = 'active';
    campaign.lastRunAt = startedAt;
    saveStore(store);
  }

  status = {
    running: true,
    activeCampaignId: campaign?.id ?? null,
    activeCampaignName: campaign?.name ?? `Quick Run · ${targetCheck.url.hostname}`,
    activeSessions: Math.min(store.dashboardConfig.threads, sessionsTarget),
    totalVisitsThisRun: 0,
    successfulRequests: 0,
    failedRequests: 0,
    lastProxyUsed: null,
    lastStatusCode: null,
    startedAt,
    uptimeSeconds: 0,
  };

  appendLog(
    'INFO',
    'Engine',
    `Started "${status.activeCampaignName}" (${mode} mode) targeting ${targetCheck.url.toString()} using ${proxyPool.length} ${allowDead ? 'proxies (including dead/untested)' : 'working proxies'}.`
  );

  const runStep = async () => {
    if (stopRequested || !status.running) return;

    const currentStore = loadStore();
    const minMs = Math.max(1000, currentStore.dashboardConfig.delayMinSec * 1000);
    const maxMs = Math.max(minMs, currentStore.dashboardConfig.delayMaxSec * 1000);
    const includeDeadNow = Boolean(currentStore.settings.advanced.allowDeadProxies);
    const proxy = pickNextProxy(includeDeadNow);

    if (!proxy && currentStore.settings.advanced.requireWorkingProxy) {
      appendLog('ERROR', 'Engine', 'Stopping run: proxy pool became empty.');
      stopCampaignRun();
      return;
    }

    const ua = pickUserAgent();
    const resStr = pickResolution();
    const referrer = buildReferrer(
      mode,
      campaign?.referrer || currentStore.dashboardConfig.referrerPlatform,
      currentStore.dashboardConfig.primarySearchEngine
    );
    const dnt = Boolean(currentStore.privacy.toggles['dnt_header']);

    if (proxy) {
      status.lastProxyUsed = `${proxy.hostPort} (${proxy.country})`;
      const probe = await probeTargetViaProxy(
        targetCheck.url,
        proxy,
        ua.ua,
        referrer,
        dnt,
        Math.min(12000, currentStore.settings.advanced.requestTimeoutSec * 1000)
      );

      status.totalVisitsThisRun += 1;
      status.lastStatusCode = probe.statusCode;

      if (probe.ok) {
        status.successfulRequests += 1;
        proxy.measuredLatencyMs = probe.latencyMs;
        appendLog(
          'SUCCESS',
          'Engine',
          `[${proxy.hostPort} · ${proxy.country}] HTTP ${probe.statusCode} in ${probe.latencyMs}ms · ${ua.label} · ${resStr}`
        );
      } else {
        status.failedRequests += 1;
        appendLog(
          'WARNING',
          'Engine',
          `[${proxy.hostPort} · ${proxy.country}] ${probe.error || 'Unreachable'} (${probe.latencyMs}ms) · ${ua.label} · ${resStr}`
        );
      }

      if (campaign) {
        const liveCamp = currentStore.campaigns.find((c) => c.id === campaign.id);
        if (liveCamp) {
          liveCamp.visitsCompleted += 1;
          liveCamp.sessionsCompleted = Math.min(liveCamp.sessionsTarget, Math.ceil(liveCamp.visitsCompleted / Math.max(1, liveCamp.pagesPerSession)));
          liveCamp.updatedAt = new Date().toISOString();
        }
      }
      saveStore(currentStore);
    } else {
      status.totalVisitsThisRun += 1;
      status.failedRequests += 1;
      appendLog('WARNING', 'Engine', 'Skipped step: no working proxy available in pool.');
    }

    if (stopRequested) return;

    if (status.totalVisitsThisRun >= sessionsTarget && !currentStore.dashboardConfig.autoLoop) {
      if (campaign) {
        const liveCamp = currentStore.campaigns.find((c) => c.id === campaign.id);
        if (liveCamp) {
          liveCamp.status = 'completed';
          saveStore(currentStore);
        }
      }
      appendLog('SUCCESS', 'Engine', `Completed "${status.activeCampaignName}": ${status.successfulRequests} succeeded, ${status.failedRequests} failed.`);
      status.running = false;
      status.activeSessions = 0;
      return;
    }

    const nextDelay = Math.floor(minMs + Math.random() * (maxMs - minMs));
    runTimer = setTimeout(() => {
      void runStep();
    }, Math.min(nextDelay, 8000));
  };

  void runStep();
  return { ok: true, message: 'Campaign started.', status: getEngineStatus() };
}

export function stopCampaignRun(): EngineStatus {
  stopRequested = true;
  if (runTimer) {
    clearTimeout(runTimer);
    runTimer = null;
  }
  if (status.activeCampaignId) {
    const store = loadStore();
    const camp = store.campaigns.find((c) => c.id === status.activeCampaignId);
    if (camp && camp.status === 'active') {
      camp.status = 'paused';
      saveStore(store);
    }
  }
  if (status.running) {
    appendLog('WARNING', 'Engine', `Stopped "${status.activeCampaignName ?? 'campaign'}".`);
  }
  status.running = false;
  status.activeSessions = 0;
  return getEngineStatus();
}
