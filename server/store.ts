import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { LogEntry, LogLevel, StoreData } from '../shared/types.ts';
import { PRIVACY_CONTROLS, USER_AGENT_PRESETS } from '../shared/catalogs.ts';
import { BUILT_IN_ROUTEPULSE_EXTENSION, RECOMMENDED_EXTENSIONS } from '../shared/extensionsCatalog.ts';

export const DATA_DIR = process.env.ROUTEPULSE_DATA_DIR
  ? path.resolve(process.env.ROUTEPULSE_DATA_DIR)
  : path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');
const MAX_LOG_ENTRIES = 1000;

function formatClock(date: Date): string {
  return date.toTimeString().slice(0, 8);
}

export function createDefaultPrivacyToggles(): Record<string, boolean> {
  const toggles: Record<string, boolean> = {};
  for (const ctrl of PRIVACY_CONTROLS) {
    toggles[ctrl.id] = false;
  }
  return toggles;
}

export function createDefaultStore(): StoreData {
  const now = new Date();
  return {
    version: 1,
    dashboardConfig: {
      targetUrl: '',
      sessions: 100,
      pagesPerSession: 4,
      delayMinSec: 3,
      delayMaxSec: 8,
      maxVisits: 500,
      threads: 5,
      browserMode: 'headless',
      trafficMode: 'direct',
      deviceType: 'desktop',
      selectedUserAgent: 'random',
      autoLoop: false,
      mapsBusinessName: '',
      mapsBusinessUrl: '',
      primarySearchEngine: 'google',
      keywords: [],
      referrerPlatform: 'Random',
    },
    visitTiming: {
      mainPageSeconds: 30,
      internalLinkSeconds: 20,
      mapsLoadWaitSec: 15,
      searchResultWaitSec: 10,
      websiteLoadWaitSec: 15,
      typingSpeedMs: 80,
      retryAttempts: 3,
      retryDelaySec: 10,
    },
    searchEngines: [
      { id: 'google', name: 'Google', url: 'https://www.google.com/search?q={query}', enabled: true, isDefault: true },
      { id: 'bing', name: 'Bing', url: 'https://www.bing.com/search?q={query}', enabled: true },
      { id: 'yahoo', name: 'Yahoo', url: 'https://search.yahoo.com/search?p={query}', enabled: true },
    ],
    campaigns: [],
    proxies: [],
    scroll: {
      enabled: true,
      mode: 'natural',
      direction: 'both',
      distancePx: 1200,
      cruiseDurationMs: 12000,
      pagesToOpen: 2,
      readTimeMs: 8000,
      scrollAmountPx: 120,
      stayTimeMs: 25000,
    },
    internalLinks: {
      enabled: false,
      linksToOpen: 3,
      openDelayMs: 2000,
      readingTimeMs: 3000,
    },
    resolutions: {
      activeCategory: 'desktop',
      currentWidth: 1920,
      currentHeight: 1080,
      autoRotate: false,
      rotatePerThread: 5,
    },
    userAgents: {
      selectedIds: USER_AGENT_PRESETS.slice(0, 8).map((u) => u.id),
      autoRotate: true,
      rotateMode: 'random',
      rotatePerThread: 5,
    },
    privacy: {
      toggles: createDefaultPrivacyToggles(),
    },
    installedBrowserIds: ['b-chromium', 'b-chrome', 'b-edge', 'b-firefox'],
    customBrowsers: [],
    preferredBrowser: 'chromium',
    browserProfiles: [],
    profileGroups: ['Ungrouped', 'QA Testing', 'Research', 'Staging'],
    extensions: [BUILT_IN_ROUTEPULSE_EXTENSION],
    browserCommandHistory: [],
    rpaRecordings: [],
    rpaGroups: ['General', 'QA Testing', 'Data Capture'],
    schedules: [],
    settings: {
      general: {
        language: 'English',
        timezone: 'UTC+0',
        autoStartOnBoot: false,
        minimizeToTray: true,
        desktopNotifications: true,
        autoSaveConfig: true,
      },
      browser: {
        engine: 'Chromium',
        headlessMode: 'headless',
        width: 1920,
        height: 1080,
        enableJs: true,
        loadImages: false,
        enableCookies: true,
        blockAds: true,
        randomizeViewport: true,
      },
      traffic: {
        defaultSessions: 100,
        defaultPagesPerSession: 4,
        minDelaySec: 3,
        maxDelaySec: 8,
        visitOrder: 'sequential',
        rotateTrafficSources: true,
        simulateScroll: true,
        simulateMouse: true,
        waitAfterCompletion: false,
      },
      notifications: {
        campaignStarted: true,
        campaignCompleted: true,
        campaignError: true,
        proxyFailureAlert: false,
        desktopMethod: true,
        emailMethod: false,
        emailAddress: '',
      },
      advanced: {
        maxConcurrentSessions: 10,
        requestTimeoutSec: 15,
        logLevel: 'INFO',
        maxLogSizeMb: 50,
        proxyValidationConcurrency: 25,
        proxyTimeoutMs: 4500,
        requireWorkingProxy: true,
        allowDeadProxies: false,
      },
    },
    logs: [
      {
        id: crypto.randomUUID(),
        timestamp: formatClock(now),
        isoTime: now.toISOString(),
        level: 'INFO',
        source: 'System',
        message: 'RoutePulse workspace initialized. Ready to scrape and validate proxies from GeoNode.',
      },
    ],
  };
}

let cachedStore: StoreData | null = null;

function ensureDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function loadStore(): StoreData {
  if (cachedStore) {
    return cachedStore;
  }
  ensureDir();
  if (!fs.existsSync(STORE_PATH)) {
    const fresh = createDefaultStore();
    saveStore(fresh);
    return fresh;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    const defaults = createDefaultStore();
    cachedStore = {
      ...defaults,
      ...parsed,
      dashboardConfig: { ...defaults.dashboardConfig, ...(parsed.dashboardConfig || {}) },
      visitTiming: { ...defaults.visitTiming, ...(parsed.visitTiming || {}) },
      scroll: { ...defaults.scroll, ...(parsed.scroll || {}) },
      internalLinks: { ...defaults.internalLinks, ...(parsed.internalLinks || {}) },
      resolutions: { ...defaults.resolutions, ...(parsed.resolutions || {}) },
      userAgents: { ...defaults.userAgents, ...(parsed.userAgents || {}) },
      privacy: {
        toggles: { ...defaults.privacy.toggles, ...(parsed.privacy?.toggles || {}) },
      },
      settings: {
        general: { ...defaults.settings.general, ...(parsed.settings?.general || {}) },
        browser: { ...defaults.settings.browser, ...(parsed.settings?.browser || {}) },
        traffic: { ...defaults.settings.traffic, ...(parsed.settings?.traffic || {}) },
        notifications: { ...defaults.settings.notifications, ...(parsed.settings?.notifications || {}) },
        advanced: { ...defaults.settings.advanced, ...(parsed.settings?.advanced || {}) },
      },
      searchEngines: Array.isArray(parsed.searchEngines) && parsed.searchEngines.length > 0 ? parsed.searchEngines : defaults.searchEngines,
      campaigns: Array.isArray(parsed.campaigns) ? parsed.campaigns : [],
      proxies: Array.isArray(parsed.proxies) ? parsed.proxies : [],
      installedBrowserIds: Array.isArray(parsed.installedBrowserIds) ? parsed.installedBrowserIds : defaults.installedBrowserIds,
      customBrowsers: Array.isArray(parsed.customBrowsers) ? parsed.customBrowsers : [],
      preferredBrowser:
        parsed.preferredBrowser === 'chrome' ||
        parsed.preferredBrowser === 'edge' ||
        parsed.preferredBrowser === 'firefox' ||
        parsed.preferredBrowser === 'chromium'
          ? parsed.preferredBrowser
          : 'chromium',
      browserProfiles: Array.isArray(parsed.browserProfiles) ? parsed.browserProfiles : [],
      profileGroups:
        Array.isArray(parsed.profileGroups) && parsed.profileGroups.length > 0
          ? parsed.profileGroups
          : ['Ungrouped', 'QA Testing', 'Research', 'Staging'],
      extensions: (() => {
        const raw = Array.isArray(parsed.extensions) && parsed.extensions.length > 0
          ? parsed.extensions.some((e) => e.id === BUILT_IN_ROUTEPULSE_EXTENSION.id)
            ? parsed.extensions
            : [BUILT_IN_ROUTEPULSE_EXTENSION, ...parsed.extensions]
          : [BUILT_IN_ROUTEPULSE_EXTENSION];
        return raw.map((e) => {
          if (e.id === BUILT_IN_ROUTEPULSE_EXTENSION.id && !e.iconUrl) {
            return { ...e, iconUrl: BUILT_IN_ROUTEPULSE_EXTENSION.iconUrl };
          }
          const rec = RECOMMENDED_EXTENSIONS.find((r) => r.id === e.id);
          if (rec && !e.iconUrl) {
            return { ...e, iconUrl: rec.iconUrl, providerUrl: e.providerUrl || rec.providerUrl };
          }
          return e;
        });
      })(),
      browserCommandHistory: Array.isArray(parsed.browserCommandHistory)
        ? parsed.browserCommandHistory.slice(-200)
        : [],
      rpaRecordings: Array.isArray(parsed.rpaRecordings) ? parsed.rpaRecordings : [],
      rpaGroups: Array.isArray(parsed.rpaGroups) && parsed.rpaGroups.length > 0
        ? parsed.rpaGroups
        : ['General', 'QA Testing', 'Data Capture'],
      schedules: Array.isArray(parsed.schedules) ? parsed.schedules : [],
      logs: Array.isArray(parsed.logs) ? parsed.logs.slice(-MAX_LOG_ENTRIES) : defaults.logs,
    };
    return cachedStore;
  } catch {
    const fresh = createDefaultStore();
    saveStore(fresh);
    return fresh;
  }
}

export function saveStore(next?: StoreData): StoreData {
  ensureDir();
  const data = next ?? cachedStore ?? createDefaultStore();
  cachedStore = data;
  const tmpPath = `${STORE_PATH}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(tmpPath, STORE_PATH);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup errors
    }
    throw err;
  }
  return data;
}

export function appendLog(level: LogLevel, source: string, message: string): LogEntry {
  const store = loadStore();
  const now = new Date();
  const entry: LogEntry = {
    id: crypto.randomUUID(),
    timestamp: formatClock(now),
    isoTime: now.toISOString(),
    level,
    source,
    message: message.slice(0, 500),
  };
  store.logs.push(entry);
  if (store.logs.length > MAX_LOG_ENTRIES) {
    store.logs = store.logs.slice(-MAX_LOG_ENTRIES);
  }
  saveStore(store);
  return entry;
}

export function resetAllSettings(): StoreData {
  const current = loadStore();
  const defaults = createDefaultStore();
  defaults.proxies = current.proxies;
  defaults.campaigns = current.campaigns;
  defaults.rpaRecordings = current.rpaRecordings;
  defaults.rpaGroups = current.rpaGroups;
  defaults.schedules = current.schedules;
  defaults.browserProfiles = current.browserProfiles;
  defaults.browserCommandHistory = current.browserCommandHistory;
  defaults.preferredBrowser = current.preferredBrowser;
  cachedStore = defaults;
  saveStore(defaults);
  appendLog('WARNING', 'Settings', 'All application settings were reset to factory defaults.');
  return defaults;
}
