export interface ResolutionPreset {
  id: string;
  width: number;
  height: number;
  label: string;
  group: string;
  device: 'desktop' | 'mobile';
}

export const RESOLUTION_PRESETS: ResolutionPreset[] = [
  // 4K & Ultra HD
  { id: 'd-8k', width: 7680, height: 4320, label: '8K UHD', group: '4K & Ultra HD', device: 'desktop' },
  { id: 'd-6k', width: 6400, height: 3200, label: '6K Display', group: '4K & Ultra HD', device: 'desktop' },
  { id: 'd-5k', width: 5120, height: 2880, label: '5K Retina', group: '4K & Ultra HD', device: 'desktop' },
  { id: 'd-suw', width: 5120, height: 1440, label: 'Super UW QHD', group: '4K & Ultra HD', device: 'desktop' },
  { id: 'd-4kc', width: 4096, height: 2160, label: '4K Cinema', group: '4K & Ultra HD', device: 'desktop' },
  { id: 'd-4ku', width: 3840, height: 2160, label: '4K UHD', group: '4K & Ultra HD', device: 'desktop' },
  { id: 'd-4kuw', width: 3840, height: 1600, label: '4K Ultrawide', group: '4K & Ultra HD', device: 'desktop' },
  { id: 'd-uwfhd+', width: 3840, height: 1080, label: 'UW FHD+', group: '4K & Ultra HD', device: 'desktop' },
  { id: 'd-uwqhd', width: 3440, height: 1440, label: 'Ultrawide QHD', group: '4K & Ultra HD', device: 'desktop' },
  { id: 'd-uwfhd', width: 2560, height: 1080, label: 'UW FHD', group: '4K & Ultra HD', device: 'desktop' },
  // 2K & QHD
  { id: 'd-mbp16', width: 3024, height: 1964, label: 'MacBook Pro 16"', group: '2K & QHD', device: 'desktop' },
  { id: 'd-mbp15', width: 2880, height: 1800, label: 'MacBook Pro 15"', group: '2K & QHD', device: 'desktop' },
  { id: 'd-ipad12', width: 2732, height: 2048, label: 'iPad Pro 12.9"', group: '2K & QHD', device: 'desktop' },
  { id: 'd-wqxga', width: 2560, height: 1600, label: 'WQXGA', group: '2K & QHD', device: 'desktop' },
  { id: 'd-qhd', width: 2560, height: 1440, label: 'QHD (2K)', group: '2K & QHD', device: 'desktop' },
  { id: 'd-mbp14', width: 2240, height: 1400, label: 'MacBook Pro 14"', group: '2K & QHD', device: 'desktop' },
  { id: 'd-qxga', width: 2048, height: 1536, label: 'QXGA', group: '2K & QHD', device: 'desktop' },
  { id: 'd-2kc', width: 2048, height: 1152, label: '2K Cinema', group: '2K & QHD', device: 'desktop' },
  { id: 'd-mba13', width: 1920, height: 1280, label: 'MacBook Air 13"', group: '2K & QHD', device: 'desktop' },
  // Full HD
  { id: 'd-wuxga', width: 1920, height: 1200, label: 'WUXGA', group: 'Full HD', device: 'desktop' },
  { id: 'd-1080p', width: 1920, height: 1080, label: 'Full HD 1080p', group: 'Full HD', device: 'desktop' },
  { id: 'd-fhd+', width: 1800, height: 1000, label: 'FHD+', group: 'Full HD', device: 'desktop' },
  { id: 'd-mbam2', width: 1728, height: 1117, label: 'MacBook Air M2', group: 'Full HD', device: 'desktop' },
  { id: 'd-wsxga+', width: 1680, height: 1050, label: 'WSXGA+', group: 'Full HD', device: 'desktop' },
  { id: 'd-uxga', width: 1600, height: 1200, label: 'UXGA', group: 'Full HD', device: 'desktop' },
  { id: 'd-hd+', width: 1600, height: 900, label: 'HD+', group: 'Full HD', device: 'desktop' },
  { id: 'd-fhd-', width: 1536, height: 864, label: 'FHD Laptop', group: 'Full HD', device: 'desktop' },
  { id: 'd-wxga+', width: 1440, height: 900, label: 'WXGA+', group: 'Full HD', device: 'desktop' },
  { id: 'd-def', width: 1400, height: 900, label: 'Desktop Default', group: 'Full HD', device: 'desktop' },
  // HD & Standard
  { id: 'd-1366', width: 1366, height: 768, label: 'HD Wide', group: 'HD & Standard', device: 'desktop' },
  { id: 'd-1360', width: 1360, height: 768, label: 'HD Alt', group: 'HD & Standard', device: 'desktop' },
  { id: 'd-sxga', width: 1280, height: 1024, label: 'SXGA', group: 'HD & Standard', device: 'desktop' },
  { id: 'd-1280', width: 1280, height: 800, label: 'WXGA', group: 'HD & Standard', device: 'desktop' },
  { id: 'd-720p', width: 1280, height: 720, label: '720p HD', group: 'HD & Standard', device: 'desktop' },
  { id: 'd-1152', width: 1152, height: 864, label: 'XGA+', group: 'HD & Standard', device: 'desktop' },
  { id: 'd-1024', width: 1024, height: 768, label: 'XGA', group: 'HD & Standard', device: 'desktop' },
  { id: 'd-960', width: 960, height: 540, label: 'qHD', group: 'HD & Standard', device: 'desktop' },
  { id: 'd-800', width: 800, height: 600, label: 'SVGA', group: 'HD & Standard', device: 'desktop' },

  // iPhone
  { id: 'm-ip16pm', width: 1320, height: 2868, label: 'iPhone 16 Pro Max', group: 'iPhone', device: 'mobile' },
  { id: 'm-ip15pm', width: 1290, height: 2796, label: 'iPhone 15 Pro Max', group: 'iPhone', device: 'mobile' },
  { id: 'm-ip14pm', width: 1284, height: 2778, label: 'iPhone 14 Pro Max', group: 'iPhone', device: 'mobile' },
  { id: 'm-ip15p', width: 1179, height: 2556, label: 'iPhone 15 Pro', group: 'iPhone', device: 'mobile' },
  { id: 'm-ip15', width: 1179, height: 2556, label: 'iPhone 15', group: 'iPhone', device: 'mobile' },
  { id: 'm-ip14p', width: 1170, height: 2532, label: 'iPhone 14 Pro', group: 'iPhone', device: 'mobile' },
  { id: 'm-ip13', width: 1080, height: 2340, label: 'iPhone 13 Mini', group: 'iPhone', device: 'mobile' },
  { id: 'm-ip8p', width: 1080, height: 1920, label: 'iPhone 8 Plus', group: 'iPhone', device: 'mobile' },
  { id: 'm-ipse', width: 750, height: 1334, label: 'iPhone SE', group: 'iPhone', device: 'mobile' },
  // Samsung
  { id: 'm-s24u', width: 1440, height: 3120, label: 'Galaxy S24 Ultra', group: 'Samsung', device: 'mobile' },
  { id: 'm-s23u', width: 1440, height: 3088, label: 'Galaxy S23 Ultra', group: 'Samsung', device: 'mobile' },
  { id: 'm-s22u', width: 1440, height: 2960, label: 'Galaxy S22 Ultra', group: 'Samsung', device: 'mobile' },
  { id: 'm-s23', width: 1080, height: 2340, label: 'Galaxy S23', group: 'Samsung', device: 'mobile' },
  { id: 'm-a54', width: 720, height: 1520, label: 'Galaxy A54', group: 'Samsung', device: 'mobile' },
  { id: 'm-a14', width: 720, height: 1600, label: 'Galaxy A14', group: 'Samsung', device: 'mobile' },
  // Google Pixel & Android
  { id: 'm-px8p', width: 1344, height: 2992, label: 'Pixel 8 Pro', group: 'Google Pixel & Other', device: 'mobile' },
  { id: 'm-px7p', width: 1440, height: 3120, label: 'Pixel 7 Pro', group: 'Google Pixel & Other', device: 'mobile' },
  { id: 'm-px7', width: 1080, height: 2400, label: 'Pixel 7', group: 'Google Pixel & Other', device: 'mobile' },
  { id: 'm-op12', width: 1080, height: 2412, label: 'OnePlus 12', group: 'Google Pixel & Other', device: 'mobile' },
  { id: 'm-xm14', width: 1080, height: 2400, label: 'Xiaomi 14', group: 'Google Pixel & Other', device: 'mobile' },
  { id: 'm-gen', width: 390, height: 844, label: 'Mobile Viewport', group: 'Google Pixel & Other', device: 'mobile' },
  // Tablets
  { id: 'm-t-ip12', width: 2048, height: 2732, label: 'iPad Pro 12.9"', group: 'Tablet Resolutions', device: 'mobile' },
  { id: 'm-t-ip11', width: 1668, height: 2388, label: 'iPad Pro 11"', group: 'Tablet Resolutions', device: 'mobile' },
  { id: 'm-t-air', width: 1640, height: 2360, label: 'iPad Air M2', group: 'Tablet Resolutions', device: 'mobile' },
  { id: 'm-t-s8', width: 2560, height: 1600, label: 'Galaxy Tab S8', group: 'Tablet Resolutions', device: 'mobile' },
  { id: 'm-t-a8', width: 2000, height: 1200, label: 'Galaxy Tab A8', group: 'Tablet Resolutions', device: 'mobile' },
  { id: 'm-t-mini', width: 1488, height: 2266, label: 'iPad Mini 6', group: 'Tablet Resolutions', device: 'mobile' },
];

export interface UserAgentPreset {
  id: string;
  browser: string;
  os: string;
  device: 'desktop' | 'mobile';
  label: string;
  ua: string;
}

export const USER_AGENT_PRESETS: UserAgentPreset[] = [
  {
    id: 'ua-chr-win-131',
    browser: 'Chrome',
    os: 'Windows 11',
    device: 'desktop',
    label: 'Chrome 131 · Windows',
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  },
  {
    id: 'ua-chr-win-130',
    browser: 'Chrome',
    os: 'Windows 10',
    device: 'desktop',
    label: 'Chrome 130 · Windows',
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  },
  {
    id: 'ua-chr-mac-131',
    browser: 'Chrome',
    os: 'macOS',
    device: 'desktop',
    label: 'Chrome 131 · macOS',
    ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  },
  {
    id: 'ua-chr-lin-131',
    browser: 'Chrome',
    os: 'Linux',
    device: 'desktop',
    label: 'Chrome 131 · Linux',
    ua: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  },
  {
    id: 'ua-ff-win-133',
    browser: 'Firefox',
    os: 'Windows 11',
    device: 'desktop',
    label: 'Firefox 133 · Windows',
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
  },
  {
    id: 'ua-ff-mac-133',
    browser: 'Firefox',
    os: 'macOS',
    device: 'desktop',
    label: 'Firefox 133 · macOS',
    ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.7; rv:133.0) Gecko/20100101 Firefox/133.0',
  },
  {
    id: 'ua-edge-win-131',
    browser: 'Edge',
    os: 'Windows 11',
    device: 'desktop',
    label: 'Edge 131 · Windows',
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  },
  {
    id: 'ua-saf-mac-18',
    browser: 'Safari',
    os: 'macOS',
    device: 'desktop',
    label: 'Safari 18 · macOS',
    ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  },
  {
    id: 'ua-opr-win-115',
    browser: 'Opera',
    os: 'Windows 11',
    device: 'desktop',
    label: 'Opera 115 · Windows',
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 OPR/115.0.0.0',
  },
  // Mobile
  {
    id: 'ua-saf-ios-18',
    browser: 'Safari',
    os: 'iOS 18',
    device: 'mobile',
    label: 'Safari 18 · iPhone',
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  },
  {
    id: 'ua-saf-ios-17',
    browser: 'Safari',
    os: 'iOS 17',
    device: 'mobile',
    label: 'Safari 17 · iPhone',
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1',
  },
  {
    id: 'ua-chr-and-14',
    browser: 'Chrome',
    os: 'Android 14',
    device: 'mobile',
    label: 'Chrome 131 · Android 14',
    ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  },
  {
    id: 'ua-chr-and-sam',
    browser: 'Chrome',
    os: 'Android 14',
    device: 'mobile',
    label: 'Chrome 130 · Galaxy S24',
    ua: 'Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
  },
  {
    id: 'ua-ff-and-133',
    browser: 'Firefox',
    os: 'Android 14',
    device: 'mobile',
    label: 'Firefox 133 · Android',
    ua: 'Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0',
  },
  {
    id: 'ua-chr-ipad',
    browser: 'Safari',
    os: 'iPadOS 18',
    device: 'mobile',
    label: 'Safari 18 · iPad Pro',
    ua: 'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  },
];

export interface PrivacyControlDef {
  id: string;
  label: string;
  description: string;
  group: 'fingerprint' | 'network' | 'sensor';
  tier: 'balanced' | 'stealth' | 'max';
}

export const PRIVACY_CONTROLS: PrivacyControlDef[] = [
  // Browser Fingerprint (20)
  { id: 'webgl_spoof', label: 'WebGL Fingerprint Spoofing', description: 'Masks GPU vendor and renderer strings.', group: 'fingerprint', tier: 'stealth' },
  { id: 'canvas_noise', label: 'Canvas Fingerprint Noise', description: 'Adds subtle deterministic noise to 2D canvas readbacks.', group: 'fingerprint', tier: 'balanced' },
  { id: 'audio_spoof', label: 'Audio Context Spoofing', description: 'Normalizes oscillator frequency signatures.', group: 'fingerprint', tier: 'stealth' },
  { id: 'font_spoof', label: 'Font Fingerprint Spoofing', description: 'Limits exposed system font enumeration.', group: 'fingerprint', tier: 'stealth' },
  { id: 'hw_concurrency', label: 'Hardware Concurrency Spoofing', description: 'Overrides navigator.hardwareConcurrency.', group: 'fingerprint', tier: 'stealth' },
  { id: 'device_memory', label: 'Device Memory Spoofing', description: 'Normalizes reported RAM values.', group: 'fingerprint', tier: 'balanced' },
  { id: 'screen_res_spoof', label: 'Screen Resolution Spoofing', description: 'Aligns screen dimensions with profile viewport.', group: 'fingerprint', tier: 'balanced' },
  { id: 'timezone_spoof', label: 'Timezone Spoofing', description: 'Matches Intl timezone to proxy region.', group: 'fingerprint', tier: 'stealth' },
  { id: 'language_spoof', label: 'Language Spoofing', description: 'Synchronizes Accept-Language and navigator.languages.', group: 'fingerprint', tier: 'balanced' },
  { id: 'platform_spoof', label: 'Platform Spoofing', description: 'Aligns OS platform string with user agent.', group: 'fingerprint', tier: 'balanced' },
  { id: 'client_rects', label: 'Client Rects Spoofing', description: 'Stabilizes DOMRect measurement rounding.', group: 'fingerprint', tier: 'max' },
  { id: 'speech_synth', label: 'Speech Synthesis Spoofing', description: 'Masks installed OS voice lists.', group: 'fingerprint', tier: 'max' },
  { id: 'media_devices', label: 'Media Devices Spoofing', description: 'Hides webcam and microphone hardware IDs.', group: 'fingerprint', tier: 'stealth' },
  { id: 'plugin_list', label: 'Plugin List Spoofing', description: 'Returns a standard minimal plugin table.', group: 'fingerprint', tier: 'stealth' },
  { id: 'mime_type', label: 'MIME Type Spoofing', description: 'Normalizes navigator.mimeTypes entries.', group: 'fingerprint', tier: 'max' },
  { id: 'ua_override', label: 'User-Agent Override', description: 'Replaces default HTTP User-Agent header.', group: 'fingerprint', tier: 'balanced' },
  { id: 'sec_ch_ua', label: 'Sec-CH-UA Client Hints Spoofing', description: 'Matches client hint headers to selected browser.', group: 'fingerprint', tier: 'balanced' },
  { id: 'navigator_props', label: 'Navigator Properties Override', description: 'Masks webdriver and automation flags.', group: 'fingerprint', tier: 'balanced' },
  { id: 'window_props', label: 'Window Properties Spoofing', description: 'Aligns outerWidth/outerHeight with inner viewport.', group: 'fingerprint', tier: 'max' },
  { id: 'iframe_sandbox', label: 'iframe Sandbox Enforcement', description: 'Restricts cross-origin frame fingerprinting probes.', group: 'fingerprint', tier: 'max' },
  // Network Privacy (7)
  { id: 'webrtc_leak', label: 'WebRTC IP Leak Protection', description: 'Prevents local ICE candidate IP exposure.', group: 'network', tier: 'balanced' },
  { id: 'disable_dns_prefetch', label: 'Disable DNS Prefetching', description: 'Blocks speculative hostname lookups outside proxy.', group: 'network', tier: 'balanced' },
  { id: 'disable_ping', label: 'Disable Hyperlink Auditing', description: 'Strips anchor ping tracking beacons.', group: 'network', tier: 'balanced' },
  { id: 'dnt_header', label: 'Do Not Track Header', description: 'Attaches DNT: 1 header to outbound requests.', group: 'network', tier: 'balanced' },
  { id: 'referer_control', label: 'Referer Header Control', description: 'Shapes referrer origin per campaign mode.', group: 'network', tier: 'stealth' },
  { id: 'cookie_sanitize', label: 'Cookie Sanitization', description: 'Isolates session cookie jars between runs.', group: 'network', tier: 'balanced' },
  { id: 'etag_clear', label: 'ETag Cache Clearing', description: 'Drops tracking ETags across isolated contexts.', group: 'network', tier: 'stealth' },
  // Sensor Privacy (7)
  { id: 'battery_spoof', label: 'Battery API Spoofing', description: 'Returns neutral charging state.', group: 'sensor', tier: 'max' },
  { id: 'sensor_spoof', label: 'Sensor API Spoofing', description: 'Suppresses accelerometer and gyroscope entropy.', group: 'sensor', tier: 'max' },
  { id: 'gamepad_spoof', label: 'Gamepad API Spoofing', description: 'Hides connected controller enumeration.', group: 'sensor', tier: 'max' },
  { id: 'bluetooth_spoof', label: 'Bluetooth API Spoofing', description: 'Disables Web Bluetooth scanning API.', group: 'sensor', tier: 'max' },
  { id: 'usb_spoof', label: 'USB API Spoofing', description: 'Blocks WebUSB device enumeration.', group: 'sensor', tier: 'max' },
  { id: 'serial_spoof', label: 'Serial API Spoofing', description: 'Blocks Web Serial port discovery.', group: 'sensor', tier: 'max' },
  { id: 'hid_spoof', label: 'HID API Spoofing', description: 'Blocks WebHID peripheral access.', group: 'sensor', tier: 'max' },
];

export interface BrowserCatalogItem {
  id: string;
  name: string;
  engine: 'Chromium' | 'Firefox' | 'WebKit' | 'Other';
  category: 'chromium_core' | 'chromium_based' | 'firefox_core' | 'firefox_based' | 'other';
  sizeLabel: string;
  source: 'bundled' | 'web';
  website: string;
  accent: string;
  shortCode: string;
}

export const BROWSER_CATALOG: BrowserCatalogItem[] = [
  // Chromium Core
  { id: 'b-chromium', name: 'Chromium', engine: 'Chromium', category: 'chromium_core', sizeLabel: '120 MB', source: 'bundled', website: 'https://www.chromium.org', accent: '#2563EB', shortCode: 'Cr' },
  { id: 'b-chrome', name: 'Google Chrome', engine: 'Chromium', category: 'chromium_core', sizeLabel: '95 MB', source: 'bundled', website: 'https://www.google.com/chrome/', accent: '#0D9488', shortCode: 'Ch' },
  { id: 'b-chrome-beta', name: 'Chrome Beta', engine: 'Chromium', category: 'chromium_core', sizeLabel: '95 MB', source: 'web', website: 'https://www.google.com/chrome/beta/', accent: '#0284C7', shortCode: 'Cb' },
  { id: 'b-chrome-dev', name: 'Chrome Dev', engine: 'Chromium', category: 'chromium_core', sizeLabel: '95 MB', source: 'web', website: 'https://www.google.com/chrome/dev/', accent: '#4F46E5', shortCode: 'Cd' },
  { id: 'b-chrome-canary', name: 'Chrome Canary', engine: 'Chromium', category: 'chromium_core', sizeLabel: '95 MB', source: 'web', website: 'https://www.google.com/chrome/canary/', accent: '#D97706', shortCode: 'Cc' },
  { id: 'b-edge', name: 'Microsoft Edge', engine: 'Chromium', category: 'chromium_core', sizeLabel: '110 MB', source: 'bundled', website: 'https://www.microsoft.com/edge', accent: '#0EA5E9', shortCode: 'Ed' },
  { id: 'b-edge-beta', name: 'Edge Beta', engine: 'Chromium', category: 'chromium_core', sizeLabel: '110 MB', source: 'web', website: 'https://www.microsoft.com/edge/download/insider', accent: '#0284C7', shortCode: 'Eb' },
  { id: 'b-edge-dev', name: 'Edge Dev', engine: 'Chromium', category: 'chromium_core', sizeLabel: '110 MB', source: 'web', website: 'https://www.microsoft.com/edge/download/insider', accent: '#0369A1', shortCode: 'Ev' },
  // Chromium Based
  { id: 'b-brave', name: 'Brave', engine: 'Chromium', category: 'chromium_based', sizeLabel: '90 MB', source: 'bundled', website: 'https://brave.com', accent: '#EA580C', shortCode: 'Br' },
  { id: 'b-brave-beta', name: 'Brave Beta', engine: 'Chromium', category: 'chromium_based', sizeLabel: '90 MB', source: 'web', website: 'https://brave.com/download-beta/', accent: '#F97316', shortCode: 'Bb' },
  { id: 'b-vivaldi', name: 'Vivaldi', engine: 'Chromium', category: 'chromium_based', sizeLabel: '85 MB', source: 'bundled', website: 'https://vivaldi.com', accent: '#DC2626', shortCode: 'Vv' },
  { id: 'b-opera', name: 'Opera', engine: 'Chromium', category: 'chromium_based', sizeLabel: '80 MB', source: 'bundled', website: 'https://www.opera.com', accent: '#E11D48', shortCode: 'Op' },
  { id: 'b-opera-gx', name: 'Opera GX', engine: 'Chromium', category: 'chromium_based', sizeLabel: '80 MB', source: 'bundled', website: 'https://www.opera.com/gx', accent: '#BE123C', shortCode: 'Gx' },
  { id: 'b-thorium', name: 'Thorium', engine: 'Chromium', category: 'chromium_based', sizeLabel: '100 MB', source: 'bundled', website: 'https://thorium.rocks', accent: '#334155', shortCode: 'Th' },
  { id: 'b-ungoogled', name: 'Ungoogled Chromium', engine: 'Chromium', category: 'chromium_based', sizeLabel: '95 MB', source: 'bundled', website: 'https://ungoogled-software.github.io', accent: '#475569', shortCode: 'Ug' },
  { id: 'b-iridium', name: 'Iridium', engine: 'Chromium', category: 'chromium_based', sizeLabel: '90 MB', source: 'web', website: 'https://iridiumbrowser.de', accent: '#1D4ED8', shortCode: 'Ir' },
  { id: 'b-yandex', name: 'Yandex Browser', engine: 'Chromium', category: 'chromium_based', sizeLabel: '85 MB', source: 'web', website: 'https://browser.yandex.com', accent: '#B91C1C', shortCode: 'Ya' },
  { id: 'b-epic', name: 'Epic Privacy', engine: 'Chromium', category: 'chromium_based', sizeLabel: '80 MB', source: 'web', website: 'https://epicbrowser.com', accent: '#0F766E', shortCode: 'Ep' },
  { id: 'b-avast', name: 'Avast Secure', engine: 'Chromium', category: 'chromium_based', sizeLabel: '85 MB', source: 'web', website: 'https://www.avast.com/secure-browser', accent: '#C2410C', shortCode: 'Av' },
  { id: 'b-comodo', name: 'Comodo Dragon', engine: 'Chromium', category: 'chromium_based', sizeLabel: '75 MB', source: 'web', website: 'https://www.comodo.com/home/browsers-toolbars/browser.php', accent: '#2563EB', shortCode: 'Dr' },
  // Firefox Core
  { id: 'b-firefox', name: 'Mozilla Firefox', engine: 'Firefox', category: 'firefox_core', sizeLabel: '55 MB', source: 'bundled', website: 'https://www.mozilla.org/firefox/', accent: '#EA580C', shortCode: 'Ff' },
  { id: 'b-ff-beta', name: 'Firefox Beta', engine: 'Firefox', category: 'firefox_core', sizeLabel: '55 MB', source: 'bundled', website: 'https://www.mozilla.org/firefox/channel/desktop/', accent: '#F97316', shortCode: 'Fb' },
  { id: 'b-ff-dev', name: 'Firefox Developer', engine: 'Firefox', category: 'firefox_core', sizeLabel: '55 MB', source: 'bundled', website: 'https://www.mozilla.org/firefox/developer/', accent: '#1D4ED8', shortCode: 'Fd' },
  { id: 'b-ff-nightly', name: 'Firefox Nightly', engine: 'Firefox', category: 'firefox_core', sizeLabel: '55 MB', source: 'bundled', website: 'https://www.mozilla.org/firefox/nightly/', accent: '#312E81', shortCode: 'Fn' },
  { id: 'b-ff-esr', name: 'Firefox ESR', engine: 'Firefox', category: 'firefox_core', sizeLabel: '50 MB', source: 'bundled', website: 'https://www.mozilla.org/firefox/enterprise/', accent: '#0F766E', shortCode: 'Es' },
  // Firefox Based
  { id: 'b-waterfox', name: 'Waterfox', engine: 'Firefox', category: 'firefox_based', sizeLabel: '55 MB', source: 'bundled', website: 'https://www.waterfox.net', accent: '#0284C7', shortCode: 'Wf' },
  { id: 'b-librewolf', name: 'LibreWolf', engine: 'Firefox', category: 'firefox_based', sizeLabel: '55 MB', source: 'bundled', website: 'https://librewolf.net', accent: '#0EA5E9', shortCode: 'Lw' },
  { id: 'b-palemoon', name: 'Pale Moon', engine: 'Firefox', category: 'firefox_based', sizeLabel: '40 MB', source: 'web', website: 'https://www.palemoon.org', accent: '#1E40AF', shortCode: 'Pm' },
  { id: 'b-floorp', name: 'Floorp', engine: 'Firefox', category: 'firefox_based', sizeLabel: '55 MB', source: 'web', website: 'https://floorp.app', accent: '#0D9488', shortCode: 'Fl' },
  { id: 'b-zen', name: 'Zen Browser', engine: 'Firefox', category: 'firefox_based', sizeLabel: '55 MB', source: 'web', website: 'https://zen-browser.app', accent: '#334155', shortCode: 'Zn' },
  { id: 'b-tor', name: 'Tor Browser', engine: 'Firefox', category: 'firefox_based', sizeLabel: '65 MB', source: 'web', website: 'https://www.torproject.org', accent: '#6D28D9', shortCode: 'Tr' },
  // Other Engines
  { id: 'b-safari', name: 'WebKit / Safari', engine: 'WebKit', category: 'other', sizeLabel: '60 MB', source: 'web', website: 'https://webkit.org', accent: '#0284C7', shortCode: 'Wk' },
  { id: 'b-falkon', name: 'Falkon', engine: 'Other', category: 'other', sizeLabel: '45 MB', source: 'web', website: 'https://www.falkon.org', accent: '#475569', shortCode: 'Fk' },
  { id: 'b-midori', name: 'Midori', engine: 'Other', category: 'other', sizeLabel: '50 MB', source: 'web', website: 'https://astian.org/midori-browser/', accent: '#16A34A', shortCode: 'Md' },
  { id: 'b-maxthon', name: 'Maxthon', engine: 'Other', category: 'other', sizeLabel: '60 MB', source: 'web', website: 'https://www.maxthon.com', accent: '#2563EB', shortCode: 'Mx' },
  { id: 'b-colibri', name: 'Colibri', engine: 'Other', category: 'other', sizeLabel: '35 MB', source: 'web', website: 'https://colibri.opqr.co', accent: '#0D9488', shortCode: 'Co' },
];
