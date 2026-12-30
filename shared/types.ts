export type NavView =
  | 'dashboard'
  | 'campaigns'
  | 'proxies'
  | 'settings'
  | 'scroll'
  | 'resolutions'
  | 'user-agents'
  | 'privacy'
  | 'bao'
  | 'browsers'
  | 'profiles'
  | 'extensions'
  | 'rpa'
  | 'schedule'
  | 'logs'
  | 'help';

export type TrafficMode = 'organic' | 'direct' | 'referral' | 'maps';
export type ProxyProtocol = 'http' | 'https' | 'socks4' | 'socks5';
export type ProxyStatus = 'untested' | 'testing' | 'working' | 'dead';
export type LogLevel = 'INFO' | 'SUCCESS' | 'WARNING' | 'ERROR';

export interface SearchEngineItem {
  id: string;
  name: string;
  url: string;
  enabled: boolean;
  isDefault?: boolean;
}

export interface VisitTimingConfig {
  mainPageSeconds: number;
  internalLinkSeconds: number;
  mapsLoadWaitSec: number;
  searchResultWaitSec: number;
  websiteLoadWaitSec: number;
  typingSpeedMs: number;
  retryAttempts: number;
  retryDelaySec: number;
}

export interface CampaignConfig {
  targetUrl: string;
  sessions: number;
  pagesPerSession: number;
  delayMinSec: number;
  delayMaxSec: number;
  maxVisits: number;
  threads: number;
  browserMode: 'visible' | 'headless';
  trafficMode: TrafficMode;
  deviceType: 'desktop' | 'mobile';
  selectedUserAgent: string;
  autoLoop: boolean;
  mapsBusinessName: string;
  mapsBusinessUrl: string;
  primarySearchEngine: string;
  keywords: string[];
  referrerPlatform: string;
}

export interface Campaign {
  id: string;
  name: string;
  category: string;
  url: string;
  trafficMode: TrafficMode;
  status: 'idle' | 'active' | 'paused' | 'completed';
  sessionsTarget: number;
  sessionsCompleted: number;
  visitsTarget: number;
  visitsCompleted: number;
  pagesPerSession: number;
  delayMinSec: number;
  delayMaxSec: number;
  threads: number;
  browserMode: 'visible' | 'headless';
  deviceType: 'desktop' | 'mobile';
  keyword: string;
  referrer: string;
  mapsBusinessName: string;
  createdAt: string;
  updatedAt: string;
  lastRunAt: string | null;
}

export interface ProxyRecord {
  id: string;
  ip: string;
  port: number;
  hostPort: string;
  username?: string;
  password?: string;
  protocols: ProxyProtocol[];
  primaryProtocol: ProxyProtocol;
  country: string;
  city: string;
  anonymity: string;
  source: 'geonode' | 'manual';
  geonodeLatencyMs: number | null;
  measuredLatencyMs: number | null;
  uptimePercent: number | null;
  status: ProxyStatus;
  errorReason: string | null;
  lastCheckedAt: string | null;
  createdAt: string;
}

export interface ProxyValidationProgress {
  running: boolean;
  total: number;
  checked: number;
  working: number;
  dead: number;
  avgLatencyMs: number | null;
  startedAt: string | null;
  finishedAt: string | null;
  mode: 'tcp' | 'http';
}

export interface ScrollConfig {
  enabled: boolean;
  mode: 'natural' | 'smooth' | 'instant' | 'stepped';
  direction: 'down' | 'up' | 'both';
  distancePx: number;
  cruiseDurationMs: number;
  pagesToOpen: number;
  readTimeMs: number;
  scrollAmountPx: number;
  stayTimeMs: number;
}

export interface InternalLinksConfig {
  enabled: boolean;
  linksToOpen: number;
  openDelayMs: number;
  readingTimeMs: number;
}

export interface ResolutionsConfig {
  activeCategory: 'desktop' | 'mobile';
  currentWidth: number;
  currentHeight: number;
  autoRotate: boolean;
  rotatePerThread: number;
}

export interface UserAgentsConfig {
  selectedIds: string[];
  autoRotate: boolean;
  rotateMode: 'random' | 'sequential' | 'weighted';
  rotatePerThread: number;
}

export interface PrivacyConfig {
  toggles: Record<string, boolean>;
}

export interface CustomBrowser {
  id: string;
  name: string;
  engine: 'Chromium' | 'Firefox' | 'WebKit' | 'Other';
  category: 'custom';
  sizeLabel: string;
  executablePath: string;
  installed: boolean;
  website: string;
}

export type RpaOnErrorPolicy = 'skip' | 'stop' | 'retry';
export type RpaAfterTabPolicy = 'clear' | 'keep';
export type RpaAfterBrowserPolicy = 'quit' | 'keep';

export type RpaOperationCategory =
  | 'web'
  | 'keyboard'
  | 'waits'
  | 'get_data'
  | 'data_processing'
  | 'profile'
  | 'process'
  | 'third_party';

export type RpaRuntimeSupport = 'live' | 'partial' | 'config-required';

export type RpaLegacyActionType = 'click' | 'input' | 'scroll' | 'key' | 'nav' | 'wait';

export type RpaOperationType =
  | RpaLegacyActionType
  // Web actions
  | 'new_tab'
  | 'close_tab'
  | 'close_other_tabs'
  | 'switch_tab'
  | 'access_website'
  | 'refresh_page'
  | 'go_back'
  | 'screenshot'
  | 'hover'
  | 'dropdown'
  | 'focus'
  | 'input_file'
  | 'eval_js'
  // Keyboard actions
  | 'keys'
  | 'key_combo'
  // Waits
  | 'wait_time'
  | 'wait_element'
  | 'wait_request_finish'
  // Get data
  | 'get_url'
  | 'get_clipboard'
  | 'get_element'
  | 'get_focused_element'
  | 'save_txt'
  | 'save_excel'
  | 'download_file'
  | 'import_excel'
  | 'import_txt'
  | 'get_email'
  | 'get_verification_code'
  | 'listen_requests'
  | 'listen_responses'
  | 'stop_listening'
  | 'get_cookie'
  | 'clear_cookie'
  // Data processing
  | 'extract_txt'
  | 'convert_json'
  | 'extract_field'
  | 'random_extract'
  // Profile information
  | 'update_profile_remark'
  | 'update_profile_tag'
  // Process management
  | 'new_browser'
  | 'run_process'
  | 'if_statement'
  | 'for_elements'
  | 'for_times'
  | 'for_data'
  | 'while_loop'
  | 'exit_loop'
  | 'quit_browser'
  // Third-party tools
  | 'tool_2captcha'
  | 'tool_google_sheet'
  | 'tool_openai';

export interface RpaAction {
  id: string;
  type: RpaOperationType;
  label?: string;
  category?: RpaOperationCategory;
  selector: string;
  value: string;
  timestampMs: number;
  enabled?: boolean;
  params?: Record<string, string | number | boolean>;
  outputVar?: string;
  comment?: string;
}

export interface RpaRecording {
  id: string;
  name: string;
  description?: string;
  group?: string;
  targetUrl: string;
  speed: number;
  durationSec: number;
  onError?: RpaOnErrorPolicy;
  retryCount?: number;
  afterTab?: RpaAfterTabPolicy;
  afterBrowser?: RpaAfterBrowserPolicy;
  targetProfileId?: string | null;
  actions: RpaAction[];
  createdAt: string;
  updatedAt?: string;
  lastPlayedAt: string | null;
}

export interface RpaStepResult {
  stepId: string;
  index: number;
  type: RpaOperationType;
  label: string;
  status: 'success' | 'error' | 'skipped' | 'retried' | 'config-required';
  durationMs: number;
  output?: string;
  outputVar?: string;
  error?: string | null;
  screenshotBase64?: string;
  attempts?: number;
  timestamp: string;
}

export interface RpaDebugRun {
  runId: string;
  processId: string | null;
  processName: string;
  profileId: string;
  profileName: string;
  status: 'idle' | 'running' | 'completed' | 'failed' | 'stopped';
  startedAt: string | null;
  finishedAt: string | null;
  totalSteps: number;
  completedSteps: number;
  failedSteps: number;
  skippedSteps: number;
  currentStepIndex: number;
  variables: Record<string, string>;
  results: RpaStepResult[];
  exportedFiles: { name: string; sizeBytes: number; content: string; mime: string }[];
  error: string | null;
}

export interface ScheduleItem {
  id: string;
  name: string;
  type: 'delay' | 'specific' | 'weekly';
  delayHours: number;
  delayMinutes: number;
  delaySeconds: number;
  runAtIso: string | null;
  weekdays: string[];
  timeOfDay: string;
  trafficMode: TrafficMode;
  targetUrl: string;
  threads: number;
  sessions: number;
  keyword: string;
  referrerPlatform: string;
  headless: boolean;
  active: boolean;
  nextRunAt: string | null;
  createdAt: string;
}

export interface AppSettings {
  general: {
    language: string;
    timezone: string;
    autoStartOnBoot: boolean;
    minimizeToTray: boolean;
    desktopNotifications: boolean;
    autoSaveConfig: boolean;
  };
  browser: {
    engine: string;
    headlessMode: 'visible' | 'headless';
    width: number;
    height: number;
    enableJs: boolean;
    loadImages: boolean;
    enableCookies: boolean;
    blockAds: boolean;
    randomizeViewport: boolean;
  };
  traffic: {
    defaultSessions: number;
    defaultPagesPerSession: number;
    minDelaySec: number;
    maxDelaySec: number;
    visitOrder: 'sequential' | 'random' | 'round-robin';
    rotateTrafficSources: boolean;
    simulateScroll: boolean;
    simulateMouse: boolean;
    waitAfterCompletion: boolean;
  };
  notifications: {
    campaignStarted: boolean;
    campaignCompleted: boolean;
    campaignError: boolean;
    proxyFailureAlert: boolean;
    desktopMethod: boolean;
    emailMethod: boolean;
    emailAddress: string;
  };
  advanced: {
    maxConcurrentSessions: number;
    requestTimeoutSec: number;
    logLevel: LogLevel;
    maxLogSizeMb: number;
    proxyValidationConcurrency: number;
    proxyTimeoutMs: number;
    requireWorkingProxy: boolean;
    allowDeadProxies: boolean;
  };
}

export interface LogEntry {
  id: string;
  timestamp: string;
  isoTime: string;
  level: LogLevel;
  source: string;
  message: string;
}

export interface EngineStatus {
  running: boolean;
  activeCampaignId: string | null;
  activeCampaignName: string | null;
  activeSessions: number;
  totalVisitsThisRun: number;
  successfulRequests: number;
  failedRequests: number;
  lastProxyUsed: string | null;
  lastStatusCode: number | null;
  startedAt: string | null;
  uptimeSeconds: number;
}

export type ManagedBrowserId = 'chromium' | 'chrome' | 'edge' | 'firefox';

export interface DetectedBrowserInfo {
  id: ManagedBrowserId;
  name: string;
  engine: 'Chromium' | 'Firefox';
  installed: boolean;
  executablePath: string | null;
  source: 'system' | 'playwright' | 'none';
  supportsHeadless: boolean;
  supportsVisibleGui: boolean;
  note: string;
}

export type ExtensionCategory =
  | 'Workflow and planning'
  | 'Tools'
  | 'Privacy and security'
  | 'Developer tools'
  | 'Shopping'
  | 'Education'
  | 'Social Networking'
  | 'Accessibility'
  | 'Just for Fun';

export interface ExtensionRecord {
  id: string;
  name: string;
  description: string;
  category: ExtensionCategory;
  provider: 'Chrome Web Store' | 'RoutePulse Built-in' | 'Custom';
  providerUrl?: string;
  iconUrl?: string;
  localPath?: string;
  shortCode: string;
  accent: string;
  source: 'builtin' | 'recommended' | 'custom';
  enabled: boolean;
  builtIn?: boolean;
  addedAt: string;
}

export type ProfileOs = 'windows' | 'macos' | 'linux' | 'android' | 'ios';
export type ProfileProxyMode = 'direct' | 'saved' | 'custom' | 'rotating';
export type ProfileExtensionMode = 'team' | 'custom' | 'builtin';

export interface ProfileCustomProxy {
  protocol: ProxyProtocol;
  host: string;
  port: number;
  username?: string;
  password?: string;
}

export interface ProfilePlatformAccount {
  id: string;
  label: string;
  url: string;
}

export interface ProfileFingerprintConfig {
  webrtc: 'forward' | 'replace' | 'real' | 'disabled' | 'proxy_udp';
  timezoneMode: 'based_on_ip' | 'real' | 'custom';
  customTimezone: string;
  locationMode: 'based_on_ip' | 'custom' | 'block';
  locationPermission: 'ask' | 'allow';
  customLat: number;
  customLng: number;
  languageMode: 'based_on_ip' | 'custom';
  customLanguage: string;
  displayLanguageMode: 'based_on_language' | 'real' | 'custom';
  customDisplayLanguage: string;
  screenMode: 'random' | 'predefined' | 'custom';
  screenWidth: number;
  screenHeight: number;
  fontsMode: 'default' | 'custom';
  canvasMode: 'real' | 'noise';
  webglImageMode: 'real' | 'noise';
  audioContextMode: 'real' | 'noise';
  mediaDevicesMode: 'real' | 'noise';
  clientRectsMode: 'real' | 'noise';
  speechVoicesMode: 'real' | 'noise';
  webgpuMode: 'based_on_webgl' | 'real' | 'disabled';
  cpuCores: number;
  memoryGb: number;
  deviceName: string;
  macAddress: string;
  doNotTrack: 'default' | 'open' | 'close';
  portScanProtection: boolean;
  hardwareAcceleration: 'default' | 'disabled';
  disableTlsFeatures: boolean;
  noiseSeed: string;
}

export interface ProfileAdvancedConfig {
  dataSyncMode: 'global' | 'custom';
  browserSettingsMode: 'global' | 'custom';
  randomFingerprintOnLaunch: boolean;
}

export interface BrowserProfile {
  id: string;
  name: string;
  browserId: ManagedBrowserId;
  storageDirName: string;
  createdAt: string;
  lastUsedAt: string | null;
  notes: string;
  running: boolean;
  locked: boolean;
  storageBytes: number;
  currentUrl: string | null;
  currentTitle: string | null;
  activeMode: 'visible' | 'headless' | null;
  proxyId?: string | null;
  activeProxyLabel: string | null;
  lastError: string | null;
  pid: number | null;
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

export type BrowserCommandType =
  | 'OPEN_URL'
  | 'CLICK_ELEMENT'
  | 'TYPE_TEXT'
  | 'SCROLL_PAGE'
  | 'SELECT_OPTION'
  | 'TAKE_SCREENSHOT'
  | 'GET_PAGE_TITLE'
  | 'GET_PAGE_URL'
  | 'WAIT_FOR_ELEMENT'
  | 'CLOSE_BROWSER';

export interface BrowserCommandRecord {
  id: string;
  profileId: string;
  profileName: string;
  browserId: ManagedBrowserId;
  command: BrowserCommandType;
  params: Record<string, string | number | boolean | undefined>;
  status: 'success' | 'error';
  durationMs: number;
  resultSummary: string;
  error: string | null;
  timestamp: string;
}

export interface CookieEntry {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires: number;
  expiresLabel: string;
  httpOnly: boolean;
  secure: boolean;
  sameSite: string;
}

export interface AccessibilityIssue {
  severity: 'error' | 'warning' | 'info';
  rule: string;
  message: string;
  count: number;
}

export interface AccessibilityAuditResult {
  url: string;
  title: string;
  lang: string | null;
  hasMainLandmark: boolean;
  h1Count: number;
  headingCount: number;
  formCount: number;
  inputCount: number;
  linkCount: number;
  buttonCount: number;
  imageCount: number;
  issues: AccessibilityIssue[];
  auditedAt: string;
}

export interface BrowserDashboardSummary {
  installedBrowsers: number;
  activeBrowsers: number;
  totalProfiles: number;
  runningProfiles: number;
  stoppedProfiles: number;
  failedCommands: number;
  totalStorageBytes: number;
  displayAvailable: boolean;
  platform: string;
  preferredBrowser: ManagedBrowserId;
  recentActivity: BrowserCommandRecord[];
}

export interface StoredBrowserProfile {
  id: string;
  name: string;
  browserId: ManagedBrowserId;
  storageDirName: string;
  createdAt: string;
  lastUsedAt: string | null;
  notes: string;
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

export interface StoreData {
  version: number;
  dashboardConfig: CampaignConfig;
  visitTiming: VisitTimingConfig;
  searchEngines: SearchEngineItem[];
  campaigns: Campaign[];
  proxies: ProxyRecord[];
  scroll: ScrollConfig;
  internalLinks: InternalLinksConfig;
  resolutions: ResolutionsConfig;
  userAgents: UserAgentsConfig;
  privacy: PrivacyConfig;
  installedBrowserIds: string[];
  customBrowsers: CustomBrowser[];
  preferredBrowser: ManagedBrowserId;
  browserProfiles: StoredBrowserProfile[];
  profileGroups?: string[];
  extensions: ExtensionRecord[];
  browserCommandHistory: BrowserCommandRecord[];
  rpaRecordings: RpaRecording[];
  rpaGroups?: string[];
  schedules: ScheduleItem[];
  settings: AppSettings;
  logs: LogEntry[];
}
