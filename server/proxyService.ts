import net from 'node:net';
import dns from 'node:dns/promises';
import http from 'node:http';
import crypto from 'node:crypto';
import type { ProxyProtocol, ProxyRecord, ProxyValidationProgress } from '../shared/types.ts';
import { appendLog, loadStore, saveStore } from './store.ts';

export const GEONODE_BASE_URL = 'https://proxylist.geonode.com/api/proxy-list';

interface GeoNodeProxyItem {
  ip?: string;
  port?: string | number;
  protocols?: string[];
  country?: string;
  city?: string;
  anonymityLevel?: string;
  latency?: number;
  responseTime?: number;
  upTime?: number;
  lastChecked?: number;
}

interface GeoNodeResponse {
  data?: GeoNodeProxyItem[];
  total?: number;
  page?: number;
  limit?: number;
}

function unwrapHost(rawHost: string): string {
  const trimmed = rawHost.trim().toLowerCase();
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

export function isPrivateOrBlockedIp(ip: string): boolean {
  let trimmed = unwrapHost(ip);
  if (!trimmed) return true;
  if (trimmed === 'localhost' || trimmed === '::1' || trimmed === '::' || trimmed === '0.0.0.0') return true;

  // Unwrap IPv4-mapped IPv6 addresses (e.g. ::ffff:127.0.0.1)
  if (trimmed.startsWith('::ffff:')) {
    const mapped = trimmed.slice(7);
    if (net.isIP(mapped) === 4) {
      trimmed = mapped;
    } else {
      return true;
    }
  }

  const version = net.isIP(trimmed);
  if (!version) return true;

  if (version === 4) {
    const parts = trimmed.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b, c] = parts;
    if (a === 0 || a === 10 || a === 127) return true; // current net, RFC1918, loopback
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
    if (a === 192 && b === 168) return true; // RFC1918
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return true; // IETF / TEST-NET-1
    if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
    if (a >= 224) return true; // multicast & reserved
    return false;
  }

  // IPv6 blocked prefixes (link-local, unique-local, multicast, unspecified)
  if (
    trimmed.startsWith('fe80:') ||
    trimmed.startsWith('fc') ||
    trimmed.startsWith('fd') ||
    trimmed.startsWith('ff') ||
    trimmed.startsWith('100::')
  ) {
    return true;
  }
  return false;
}

export function isSafePublicTargetUrl(rawUrl: string): { ok: true; url: URL } | { ok: false; reason: string } {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, reason: 'Only http:// and https:// URLs are permitted.' };
    }
    if (parsed.username || parsed.password) {
      return { ok: false, reason: 'Embedded credentials in target URLs are not permitted.' };
    }
    const host = unwrapHost(parsed.hostname);
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === 'metadata.google.internal' ||
      host === '169.254.169.254'
    ) {
      return { ok: false, reason: 'Target host is restricted.' };
    }
    if (net.isIP(host) && isPrivateOrBlockedIp(host)) {
      return { ok: false, reason: 'Private or loopback IP targets are restricted.' };
    }
    return { ok: true, url: parsed };
  } catch {
    return { ok: false, reason: 'Invalid URL format.' };
  }
}

export async function assertPublicResolvedHost(targetUrl: URL): Promise<void> {
  const host = unwrapHost(targetUrl.hostname);
  if (net.isIP(host)) {
    if (isPrivateOrBlockedIp(host)) {
      throw new Error('Private or loopback IP targets are restricted.');
    }
    return;
  }
  try {
    const records = await dns.lookup(host, { all: true, verbatim: true });
    if (records.length === 0) return;
    for (const rec of records) {
      if (isPrivateOrBlockedIp(rec.address)) {
        throw new Error('Target hostname resolves to a restricted private or loopback address.');
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('restricted')) {
      throw err;
    }
    // Allow navigation attempt when DNS is handled downstream / temporarily unavailable
  }
}

function normalizeProtocol(raw: string): ProxyProtocol {
  const lower = raw.toLowerCase();
  if (lower === 'https') return 'https';
  if (lower === 'socks4') return 'socks4';
  if (lower === 'socks5') return 'socks5';
  return 'http';
}

interface GeoNodeCandidate {
  ip: string;
  port: number;
  hostPort: string;
  protocols: ProxyProtocol[];
  primaryProtocol: ProxyProtocol;
  country: string;
  city: string;
  anonymity: string;
  geonodeLatencyMs: number | null;
  uptimePercent: number | null;
}

export async function scrapeGeoNodeProxies(options: {
  page?: number;
  limit?: number;
  protocol?: string;
  country?: string;
  mode?: 'tcp' | 'http';
  onlyWorking?: boolean;
  concurrency?: number;
  timeoutMs?: number;
  wait?: boolean;
}): Promise<{
  added: number;
  updated: number;
  deadSkipped: number;
  totalFromApi: number;
  poolSize: number;
  sourceUrl: string;
  started: boolean;
  progress: ProxyValidationProgress;
}> {
  if (validationState.running) {
    throw new Error('A proxy scan is already running. Stop it or wait for it to finish before scraping again.');
  }

  const startPage = Math.max(1, Math.min(20, Math.floor(options.page ?? 1)));
  const requestedLimit = Math.max(10, Math.min(1000, Math.floor(options.limit ?? 1000)));
  const pageSize = Math.min(500, requestedLimit);
  const maxPages = Math.ceil(requestedLimit / pageSize);
  const mode: 'tcp' | 'http' = options.mode === 'http' ? 'http' : 'tcp';
  const onlyWorking = options.onlyWorking !== false;
  const store = loadStore();
  const concurrency = Math.max(
    1,
    Math.min(80, Math.floor(options.concurrency ?? Math.max(40, store.settings.advanced.proxyValidationConcurrency ?? 25)))
  );
  const timeoutMs = Math.max(
    1000,
    Math.min(15000, Math.floor(options.timeoutMs ?? Math.min(4000, store.settings.advanced.proxyTimeoutMs ?? 4000)))
  );

  const candidatesByHost = new Map<string, GeoNodeCandidate>();
  let totalFromApi = 0;
  let lastSourceUrl = GEONODE_BASE_URL;

  for (let offset = 0; offset < maxPages; offset += 1) {
    const remaining = requestedLimit - totalFromApi;
    if (remaining <= 0) break;

    const currentPage = startPage + offset;
    const currentLimit = Math.min(500, remaining);
    const params = new URLSearchParams({
      page: String(currentPage),
      limit: String(currentLimit),
      sort_by: 'responseTime',
      sort_type: 'asc',
    });

    if (options.protocol && ['http', 'https', 'socks4', 'socks5'].includes(options.protocol.toLowerCase())) {
      params.set('protocols', options.protocol.toLowerCase());
    }
    if (options.country && /^[A-Za-z]{2}$/.test(options.country.trim())) {
      params.set('country', options.country.trim().toUpperCase());
    }

    const sourceUrl = `${GEONODE_BASE_URL}?${params.toString()}`;
    lastSourceUrl = sourceUrl;
    appendLog('INFO', 'Proxy Scraper', `Fetching page ${currentPage} from GeoNode (limit=${currentLimit}).`);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);

    let response: Response;
    try {
      response = await fetch(sourceUrl, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'RoutePulse-ProxyManager/1.0',
        },
        signal: controller.signal,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error';
      appendLog('ERROR', 'Proxy Scraper', `Failed to reach GeoNode API (page ${currentPage}): ${msg}`);
      if (offset === 0) {
        throw new Error(`Could not connect to GeoNode API: ${msg}`);
      }
      break;
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      appendLog('ERROR', 'Proxy Scraper', `GeoNode API returned HTTP ${response.status} on page ${currentPage}.`);
      if (offset === 0) {
        throw new Error(`GeoNode API returned HTTP ${response.status}`);
      }
      break;
    }

    const payload = (await response.json()) as GeoNodeResponse;
    const items = Array.isArray(payload.data) ? payload.data : [];
    totalFromApi += items.length;

    for (const item of items) {
      const ip = String(item.ip ?? '').trim();
      const port = Number(item.port);
      if (!ip || !Number.isInteger(port) || port < 1 || port > 65535) continue;
      if (isPrivateOrBlockedIp(ip)) continue;

      const hostPort = `${ip}:${port}`;
      if (candidatesByHost.has(hostPort)) continue;

      const rawProtocols = Array.isArray(item.protocols) && item.protocols.length > 0 ? item.protocols : ['http'];
      const protocols = Array.from(new Set(rawProtocols.map(normalizeProtocol)));
      const primaryProtocol = protocols.includes('http')
        ? 'http'
        : protocols.includes('https')
          ? 'https'
          : protocols[0];

      if (mode === 'http' && primaryProtocol !== 'http' && primaryProtocol !== 'https') {
        continue;
      }

      const geonodeLatency =
        typeof item.responseTime === 'number'
          ? Math.round(item.responseTime)
          : typeof item.latency === 'number'
            ? Math.round(item.latency)
            : null;

      candidatesByHost.set(hostPort, {
        ip,
        port,
        hostPort,
        protocols,
        primaryProtocol,
        country: String(item.country ?? 'XX').toUpperCase(),
        city: String(item.city ?? ''),
        anonymity: String(item.anonymityLevel ?? 'unknown'),
        geonodeLatencyMs: geonodeLatency,
        uptimePercent: typeof item.upTime === 'number' ? Math.round(item.upTime * 10) / 10 : null,
      });
    }

    if (items.length < currentLimit) {
      break;
    }
  }

  const candidates = Array.from(candidatesByHost.values());
  if (candidates.length === 0) {
    appendLog('WARNING', 'Proxy Scraper', `No matching public proxy candidates returned (${totalFromApi} fetched).`);
    return {
      added: 0,
      updated: 0,
      deadSkipped: 0,
      totalFromApi,
      poolSize: store.proxies.length,
      sourceUrl: lastSourceUrl,
      started: false,
      progress: getValidationProgress(),
    };
  }

  // If caller explicitly disabled scanning, add candidates as untested
  if (!onlyWorking) {
    const byHostPort = new Map<string, ProxyRecord>(store.proxies.map((p) => [p.hostPort, p]));
    const nowIso = new Date().toISOString();
    let added = 0;
    let updated = 0;
    for (const c of candidates) {
      const existing = byHostPort.get(c.hostPort);
      if (existing) {
        existing.protocols = c.protocols;
        existing.primaryProtocol = c.primaryProtocol;
        existing.country = c.country;
        existing.city = c.city;
        existing.anonymity = c.anonymity;
        existing.geonodeLatencyMs = c.geonodeLatencyMs;
        existing.uptimePercent = c.uptimePercent;
        updated += 1;
      } else {
        byHostPort.set(c.hostPort, {
          id: crypto.randomUUID(),
          ip: c.ip,
          port: c.port,
          hostPort: c.hostPort,
          protocols: c.protocols,
          primaryProtocol: c.primaryProtocol,
          country: c.country,
          city: c.city,
          anonymity: c.anonymity,
          source: 'geonode',
          geonodeLatencyMs: c.geonodeLatencyMs,
          measuredLatencyMs: null,
          uptimePercent: c.uptimePercent,
          status: 'untested',
          errorReason: null,
          lastCheckedAt: null,
          createdAt: nowIso,
        });
        added += 1;
      }
    }
    store.proxies = Array.from(byHostPort.values());
    saveStore(store);
    return {
      added,
      updated,
      deadSkipped: 0,
      totalFromApi,
      poolSize: store.proxies.length,
      sourceUrl: lastSourceUrl,
      started: false,
      progress: getValidationProgress(),
    };
  }

  // Scan all scraped candidates live and add ONLY working proxies
  abortValidationFlag = false;
  validationState = {
    running: true,
    total: candidates.length,
    checked: 0,
    working: 0,
    dead: 0,
    avgLatencyMs: null,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    mode,
  };

  appendLog(
    'INFO',
    'Proxy Scraper',
    `Fetched ${candidates.length} candidates from GeoNode. Scanning via ${mode.toUpperCase()} probe — only working proxies will be added.`
  );

  let added = 0;
  let updated = 0;
  let deadSkipped = 0;

  const scanTask = (async () => {
    const byHostPort = new Map<string, ProxyRecord>(loadStore().proxies.map((p) => [p.hostPort, p]));
    let index = 0;
    let latencySum = 0;
    let workingCount = 0;
    let deadCount = 0;
    let checkedCount = 0;
    let dirtyCount = 0;

    const persistWorking = () => {
      const currentStore = loadStore();
      currentStore.proxies = Array.from(byHostPort.values());
      saveStore(currentStore);
      dirtyCount = 0;
    };

    async function worker() {
      while (index < candidates.length && !abortValidationFlag) {
        const myIndex = index;
        index += 1;
        const c = candidates[myIndex];

        if (isPrivateOrBlockedIp(c.ip)) {
          deadCount += 1;
          deadSkipped += 1;
          checkedCount += 1;
          validationState.checked = checkedCount;
          validationState.dead = deadCount;
          continue;
        }

        const tempProxy: ProxyRecord = {
          id: 'probe',
          ip: c.ip,
          port: c.port,
          hostPort: c.hostPort,
          protocols: c.protocols,
          primaryProtocol: c.primaryProtocol,
          country: c.country,
          city: c.city,
          anonymity: c.anonymity,
          source: 'geonode',
          geonodeLatencyMs: c.geonodeLatencyMs,
          measuredLatencyMs: null,
          uptimePercent: c.uptimePercent,
          status: 'testing',
          errorReason: null,
          lastCheckedAt: null,
          createdAt: '',
        };

        const result =
          mode === 'http'
            ? await httpProxyHandshakeProbe(tempProxy, timeoutMs)
            : await tcpProbe(c.ip, c.port, timeoutMs);

        if (result.ok) {
          const nowIso = new Date().toISOString();
          const existing = byHostPort.get(c.hostPort);
          if (existing) {
            existing.protocols = c.protocols;
            existing.primaryProtocol = c.primaryProtocol;
            existing.country = c.country;
            existing.city = c.city;
            existing.anonymity = c.anonymity;
            existing.geonodeLatencyMs = c.geonodeLatencyMs;
            existing.uptimePercent = c.uptimePercent;
            existing.measuredLatencyMs = result.latencyMs;
            existing.status = 'working';
            existing.errorReason = null;
            existing.lastCheckedAt = nowIso;
            updated += 1;
          } else {
            byHostPort.set(c.hostPort, {
              id: crypto.randomUUID(),
              ip: c.ip,
              port: c.port,
              hostPort: c.hostPort,
              protocols: c.protocols,
              primaryProtocol: c.primaryProtocol,
              country: c.country,
              city: c.city,
              anonymity: c.anonymity,
              source: 'geonode',
              geonodeLatencyMs: c.geonodeLatencyMs,
              measuredLatencyMs: result.latencyMs,
              uptimePercent: c.uptimePercent,
              status: 'working',
              errorReason: null,
              lastCheckedAt: nowIso,
              createdAt: nowIso,
            });
            added += 1;
          }
          workingCount += 1;
          latencySum += result.latencyMs;
          dirtyCount += 1;
        } else {
          deadCount += 1;
          deadSkipped += 1;
        }

        checkedCount += 1;
        validationState.checked = checkedCount;
        validationState.working = workingCount;
        validationState.dead = deadCount;
        validationState.avgLatencyMs = workingCount > 0 ? Math.round(latencySum / workingCount) : null;

        if (dirtyCount >= 10) {
          persistWorking();
        }
      }
    }

    const workers = Array.from({ length: Math.min(concurrency, candidates.length) }, () => worker());
    await Promise.all(workers);

    persistWorking();
    validationState.running = false;
    validationState.finishedAt = new Date().toISOString();

    appendLog(
      workingCount > 0 ? 'SUCCESS' : 'WARNING',
      'Proxy Scraper',
      `GeoNode scrape & scan ${abortValidationFlag ? 'stopped' : 'complete'}: added ${added} new working, updated ${updated} working, skipped ${deadSkipped} dead (${checkedCount}/${candidates.length} scanned${
        validationState.avgLatencyMs ? `, avg ${validationState.avgLatencyMs}ms` : ''
      }).`
    );
  })();

  if (options.wait) {
    await scanTask;
    return {
      added,
      updated,
      deadSkipped,
      totalFromApi,
      poolSize: loadStore().proxies.length,
      sourceUrl: lastSourceUrl,
      started: false,
      progress: getValidationProgress(),
    };
  }

  void scanTask;
  return {
    added: 0,
    updated: 0,
    deadSkipped: 0,
    totalFromApi,
    poolSize: loadStore().proxies.length,
    sourceUrl: lastSourceUrl,
    started: true,
    progress: getValidationProgress(),
  };
}

export function importManualProxies(rawList: string, protocol: ProxyProtocol): { added: number; skipped: number } {
  const lines = rawList
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));

  const store = loadStore();
  const existingKeys = new Set(store.proxies.map((p) => p.hostPort));
  const nowIso = new Date().toISOString();

  let added = 0;
  let skipped = 0;

  for (const line of lines) {
    const cleaned = line.replace(/^(https?|socks4|socks5):\/\//i, '');
    const parts = cleaned.split(':');
    if (parts.length < 2) {
      skipped += 1;
      continue;
    }
    const ip = parts[0].trim();
    const port = Number(parts[1].trim());
    if (!ip || !Number.isInteger(port) || port < 1 || port > 65535 || isPrivateOrBlockedIp(ip)) {
      skipped += 1;
      continue;
    }
    const hostPort = `${ip}:${port}`;
    if (existingKeys.has(hostPort)) {
      skipped += 1;
      continue;
    }
    const username = parts[2]?.trim() || undefined;
    const password = parts[3]?.trim() || undefined;

    store.proxies.unshift({
      id: crypto.randomUUID(),
      ip,
      port,
      hostPort,
      username,
      password,
      protocols: [protocol],
      primaryProtocol: protocol,
      country: 'XX',
      city: '',
      anonymity: username ? 'authenticated' : 'unknown',
      source: 'manual',
      geonodeLatencyMs: null,
      measuredLatencyMs: null,
      uptimePercent: null,
      status: 'untested',
      errorReason: null,
      lastCheckedAt: null,
      createdAt: nowIso,
    });
    existingKeys.add(hostPort);
    added += 1;
  }

  saveStore(store);
  if (added > 0) {
    appendLog('SUCCESS', 'Proxy Manager', `Imported ${added} manual ${protocol.toUpperCase()} proxies (${skipped} skipped).`);
  } else {
    appendLog('WARNING', 'Proxy Manager', `No new proxies imported (${skipped} skipped or invalid).`);
  }
  return { added, skipped };
}

function tcpProbe(ip: string, port: number, timeoutMs: number): Promise<{ ok: boolean; latencyMs: number; error: string | null }> {
  return new Promise((resolve) => {
    const start = Date.now();
    let done = false;
    const socket = new net.Socket();

    const finish = (ok: boolean, error: string | null) => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve({ ok, latencyMs: Date.now() - start, error });
    };

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true, null));
    socket.once('timeout', () => finish(false, 'Timeout'));
    socket.once('error', (err) => {
      const code = (err as NodeJS.ErrnoException).code;
      finish(false, code || err.message || 'Connection failed');
    });

    try {
      socket.connect(port, ip);
    } catch (err) {
      finish(false, err instanceof Error ? err.message : 'Connect error');
    }
  });
}

function httpProxyHandshakeProbe(
  proxy: ProxyRecord,
  timeoutMs: number
): Promise<{ ok: boolean; latencyMs: number; error: string | null }> {
  return new Promise((resolve) => {
    const start = Date.now();
    let done = false;
    const finish = (ok: boolean, error: string | null) => {
      if (done) return;
      done = true;
      resolve({ ok, latencyMs: Date.now() - start, error });
    };

    const headers: Record<string, string> = {
      Host: 'example.com:80',
      'User-Agent': 'RoutePulse-Validator/1.0',
      Connection: 'close',
    };

    if (proxy.username && proxy.password) {
      const encoded = Buffer.from(`${proxy.username}:${proxy.password}`).toString('base64');
      headers['Proxy-Authorization'] = `Basic ${encoded}`;
    }

    const req = http.request({
      host: proxy.ip,
      port: proxy.port,
      method: 'HEAD',
      path: 'http://example.com/',
      timeout: timeoutMs,
      headers,
    });

    req.once('response', (res) => {
      res.resume();
      const status = res.statusCode ?? 0;
      if (status >= 200 && status < 400) {
        finish(true, null);
      } else {
        finish(false, `HTTP ${status}`);
      }
    });

    req.once('timeout', () => {
      req.destroy();
      finish(false, 'Timeout');
    });

    req.once('error', (err) => {
      const code = (err as NodeJS.ErrnoException).code;
      finish(false, code || err.message || 'Proxy error');
    });

    req.end();
  });
}

let validationState: ProxyValidationProgress = {
  running: false,
  total: 0,
  checked: 0,
  working: 0,
  dead: 0,
  avgLatencyMs: null,
  startedAt: null,
  finishedAt: null,
  mode: 'tcp',
};

let abortValidationFlag = false;
let rotationCursor = 0;

export function getValidationProgress(): ProxyValidationProgress {
  return { ...validationState };
}

export function stopValidation(): void {
  if (validationState.running) {
    abortValidationFlag = true;
    appendLog('WARNING', 'Proxy Validator', 'Validation stop requested by user.');
  }
}

export function startProxyValidation(options?: {
  mode?: 'tcp' | 'http';
  limit?: number;
  onlyUntested?: boolean;
  concurrency?: number;
  timeoutMs?: number;
}): { started: boolean; message: string; progress: ProxyValidationProgress } {
  if (validationState.running) {
    return { started: false, message: 'Validation is already running.', progress: getValidationProgress() };
  }

  const store = loadStore();
  const mode = options?.mode === 'http' ? 'http' : 'tcp';
  const concurrency = Math.max(1, Math.min(60, Math.floor(options?.concurrency ?? store.settings.advanced.proxyValidationConcurrency ?? 25)));
  const timeoutMs = Math.max(1000, Math.min(15000, Math.floor(options?.timeoutMs ?? store.settings.advanced.proxyTimeoutMs ?? 4500)));

  let targets = store.proxies.filter((p) => (options?.onlyUntested ? p.status === 'untested' : true));
  if (mode === 'http') {
    targets = targets.filter((p) => p.primaryProtocol === 'http' || p.primaryProtocol === 'https');
  }
  if (options?.limit && options.limit > 0) {
    targets = targets.slice(0, options.limit);
  }

  if (targets.length === 0) {
    return { started: false, message: 'No matching proxies available to validate.', progress: getValidationProgress() };
  }

  abortValidationFlag = false;
  validationState = {
    running: true,
    total: targets.length,
    checked: 0,
    working: 0,
    dead: 0,
    avgLatencyMs: null,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    mode,
  };

  for (const t of targets) {
    t.status = 'testing';
  }
  saveStore(store);

  appendLog(
    'INFO',
    'Proxy Validator',
    `Starting ${mode.toUpperCase()} validation for ${targets.length} proxies (concurrency: ${concurrency}, timeout: ${timeoutMs}ms).`
  );

  // Fire-and-forget worker pool
  void (async () => {
    let index = 0;
    let latencySum = 0;
    let workingCount = 0;
    let deadCount = 0;
    let checkedCount = 0;

    async function worker() {
      while (index < targets.length && !abortValidationFlag) {
        const myIndex = index;
        index += 1;
        const proxy = targets[myIndex];

        if (isPrivateOrBlockedIp(proxy.ip)) {
          proxy.status = 'dead';
          proxy.errorReason = 'Blocked address';
          proxy.lastCheckedAt = new Date().toISOString();
          deadCount += 1;
          checkedCount += 1;
          continue;
        }

        const result =
          mode === 'http' && (proxy.primaryProtocol === 'http' || proxy.primaryProtocol === 'https')
            ? await httpProxyHandshakeProbe(proxy, timeoutMs)
            : await tcpProbe(proxy.ip, proxy.port, timeoutMs);

        proxy.lastCheckedAt = new Date().toISOString();
        if (result.ok) {
          proxy.status = 'working';
          proxy.measuredLatencyMs = result.latencyMs;
          proxy.errorReason = null;
          workingCount += 1;
          latencySum += result.latencyMs;
        } else {
          proxy.status = 'dead';
          proxy.measuredLatencyMs = null;
          proxy.errorReason = result.error;
          deadCount += 1;
        }

        checkedCount += 1;
        validationState.checked = checkedCount;
        validationState.working = workingCount;
        validationState.dead = deadCount;
        validationState.avgLatencyMs = workingCount > 0 ? Math.round(latencySum / workingCount) : null;

        if (checkedCount % 15 === 0) {
          saveStore(store);
        }
      }
    }

    const workers = Array.from({ length: Math.min(concurrency, targets.length) }, () => worker());
    await Promise.all(workers);

    // Reset any unstarted testing statuses if aborted
    for (const t of targets) {
      if (t.status === 'testing') {
        t.status = 'untested';
      }
    }

    validationState.running = false;
    validationState.finishedAt = new Date().toISOString();
    saveStore(store);

    appendLog(
      workingCount > 0 ? 'SUCCESS' : 'WARNING',
      'Proxy Validator',
      `Validation ${abortValidationFlag ? 'stopped' : 'complete'}: ${workingCount} working, ${deadCount} dead${
        validationState.avgLatencyMs ? ` (avg ${validationState.avgLatencyMs}ms)` : ''
      }.`
    );
  })();

  return { started: true, message: 'Validation started.', progress: getValidationProgress() };
}

export function getWorkingProxiesSorted(): ProxyRecord[] {
  const store = loadStore();
  return store.proxies
    .filter((p) => p.status === 'working')
    .sort((a, b) => (a.measuredLatencyMs ?? 99999) - (b.measuredLatencyMs ?? 99999));
}

export function getCampaignProxiesSorted(includeDead: boolean): ProxyRecord[] {
  if (!includeDead) return getWorkingProxiesSorted();
  const store = loadStore();
  const rank = (status: ProxyRecord['status']) =>
    status === 'working' ? 0 : status === 'untested' ? 1 : status === 'testing' ? 2 : 3;
  return [...store.proxies].sort((a, b) => {
    const r = rank(a.status) - rank(b.status);
    if (r !== 0) return r;
    return (a.measuredLatencyMs ?? 99999) - (b.measuredLatencyMs ?? 99999);
  });
}

export function pickNextWorkingProxy(): ProxyRecord | null {
  const working = getWorkingProxiesSorted();
  if (working.length === 0) return null;
  const proxy = working[rotationCursor % working.length];
  rotationCursor = (rotationCursor + 1) % working.length;
  return proxy;
}

export function pickNextProxy(includeDead: boolean): ProxyRecord | null {
  const pool = getCampaignProxiesSorted(includeDead);
  if (pool.length === 0) return null;
  const proxy = pool[rotationCursor % pool.length];
  rotationCursor = (rotationCursor + 1) % pool.length;
  return proxy;
}
