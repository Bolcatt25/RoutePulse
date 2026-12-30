import type {
  RpaAction,
  RpaOperationCategory,
  RpaOperationType,
  RpaRuntimeSupport,
} from './types.ts';

export interface RpaParamField {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'number' | 'select' | 'checkbox';
  placeholder?: string;
  defaultValue?: string | number | boolean;
  options?: { value: string; label: string }[];
  hint?: string;
}

export interface RpaOperationDef {
  type: RpaOperationType;
  label: string;
  category: RpaOperationCategory;
  description: string;
  runtimeSupport: RpaRuntimeSupport;
  supportsOutputVar?: boolean;
  fields: RpaParamField[];
}

export const RPA_CATEGORIES: { id: RpaOperationCategory; label: string; description: string }[] = [
  { id: 'web', label: 'Web actions', description: 'Tabs, navigation, DOM interaction, and screenshots' },
  { id: 'keyboard', label: 'Keyboard actions', description: 'Send keys and keyboard shortcuts to the active page' },
  { id: 'waits', label: 'Waits', description: 'Pause execution, wait for selectors, or network idle' },
  { id: 'get_data', label: 'Get data', description: 'Read page values, cookies, network events, and exports' },
  { id: 'data_processing', label: 'Data processing', description: 'Extract patterns, parse JSON, and sample values' },
  { id: 'profile', label: 'Profile information', description: 'Update browser profile remarks and tags' },
  { id: 'process', label: 'Process management', description: 'Control flow, loops, sub-processes, and lifecycle' },
  { id: 'third_party', label: 'Third-party tools', description: 'External integrations requiring authorized API credentials' },
];

export const RPA_OPERATIONS: RpaOperationDef[] = [
  // --- Web actions ---
  {
    type: 'new_tab',
    label: 'New tab',
    category: 'web',
    description: 'Open a new tab in the active browser profile and optionally navigate to a URL.',
    runtimeSupport: 'live',
    fields: [
      { key: 'url', label: 'Initial URL (optional)', type: 'text', placeholder: 'https://example.com' },
    ],
  },
  {
    type: 'close_tab',
    label: 'Close tab',
    category: 'web',
    description: 'Close the active tab or a tab by 0-based index.',
    runtimeSupport: 'live',
    fields: [
      { key: 'index', label: 'Tab Index (blank = active)', type: 'text', placeholder: '0' },
    ],
  },
  {
    type: 'close_other_tabs',
    label: 'Close other tabs',
    category: 'web',
    description: 'Close every tab except the currently active one.',
    runtimeSupport: 'live',
    fields: [],
  },
  {
    type: 'switch_tab',
    label: 'Switch tabs',
    category: 'web',
    description: 'Focus another open tab by index or matching URL substring.',
    runtimeSupport: 'live',
    fields: [
      { key: 'index', label: 'Tab Index (0-based)', type: 'number', defaultValue: 0 },
      { key: 'matchUrl', label: 'Or URL contains', type: 'text', placeholder: 'example.com' },
    ],
  },
  {
    type: 'access_website',
    label: 'Access website',
    category: 'web',
    description: 'Navigate the active tab to a public HTTP/HTTPS URL.',
    runtimeSupport: 'live',
    supportsOutputVar: true,
    fields: [
      { key: 'url', label: 'Target URL', type: 'text', placeholder: 'https://example.com', hint: 'Supports {{variables}}.' },
      {
        key: 'waitUntil',
        label: 'Wait Until',
        type: 'select',
        defaultValue: 'domcontentloaded',
        options: [
          { value: 'domcontentloaded', label: 'DOM Content Loaded' },
          { value: 'load', label: 'Page Load' },
          { value: 'networkidle', label: 'Network Idle' },
        ],
      },
      { key: 'timeoutMs', label: 'Timeout (ms)', type: 'number', defaultValue: 20000 },
    ],
  },
  {
    type: 'refresh_page',
    label: 'Refresh webpage',
    category: 'web',
    description: 'Reload the current page and wait for load completion.',
    runtimeSupport: 'live',
    fields: [
      { key: 'timeoutMs', label: 'Timeout (ms)', type: 'number', defaultValue: 20000 },
    ],
  },
  {
    type: 'go_back',
    label: 'Go back',
    category: 'web',
    description: 'Navigate back one entry in the active tab history.',
    runtimeSupport: 'live',
    fields: [
      { key: 'timeoutMs', label: 'Timeout (ms)', type: 'number', defaultValue: 15000 },
    ],
  },
  {
    type: 'screenshot',
    label: 'Screenshot',
    category: 'web',
    description: 'Capture a real PNG screenshot of the viewport or full page.',
    runtimeSupport: 'live',
    fields: [
      { key: 'fullPage', label: 'Capture full scrollable page', type: 'checkbox', defaultValue: false },
      { key: 'selector', label: 'Element Selector (optional)', type: 'text', placeholder: 'Leave blank for page' },
    ],
  },
  {
    type: 'hover',
    label: 'Hover',
    category: 'web',
    description: 'Move the pointer over the first element matching a CSS selector.',
    runtimeSupport: 'live',
    fields: [
      { key: 'selector', label: 'CSS Selector', type: 'text', placeholder: 'nav .menu-item' },
      { key: 'timeoutMs', label: 'Timeout (ms)', type: 'number', defaultValue: 10000 },
    ],
  },
  {
    type: 'dropdown',
    label: 'Drop-down',
    category: 'web',
    description: 'Select an option in a <select> dropdown by value or visible label.',
    runtimeSupport: 'live',
    fields: [
      { key: 'selector', label: 'CSS Selector', type: 'text', placeholder: 'select#country' },
      { key: 'value', label: 'Option Value or Label', type: 'text', placeholder: 'US' },
      { key: 'timeoutMs', label: 'Timeout (ms)', type: 'number', defaultValue: 10000 },
    ],
  },
  {
    type: 'focus',
    label: 'Focus',
    category: 'web',
    description: 'Focus an interactive element matching a CSS selector.',
    runtimeSupport: 'live',
    fields: [
      { key: 'selector', label: 'CSS Selector', type: 'text', placeholder: 'input[name="email"]' },
      { key: 'timeoutMs', label: 'Timeout (ms)', type: 'number', defaultValue: 10000 },
    ],
  },
  {
    type: 'click',
    label: 'Click',
    category: 'web',
    description: 'Click the first visible element matching a CSS selector.',
    runtimeSupport: 'live',
    fields: [
      { key: 'selector', label: 'CSS Selector', type: 'text', placeholder: 'button[type="submit"]' },
      {
        key: 'button',
        label: 'Mouse Button',
        type: 'select',
        defaultValue: 'left',
        options: [
          { value: 'left', label: 'Left' },
          { value: 'right', label: 'Right' },
          { value: 'middle', label: 'Middle' },
        ],
      },
      { key: 'clickCount', label: 'Click Count', type: 'number', defaultValue: 1 },
      { key: 'timeoutMs', label: 'Timeout (ms)', type: 'number', defaultValue: 10000 },
    ],
  },
  {
    type: 'input',
    label: 'Input',
    category: 'web',
    description: 'Fill or type text into an input, textarea, or contenteditable field.',
    runtimeSupport: 'live',
    fields: [
      { key: 'selector', label: 'CSS Selector', type: 'text', placeholder: 'input[name="q"]' },
      { key: 'value', label: 'Text Value', type: 'text', placeholder: 'Search query or {{var}}', hint: 'Supports {{variables}}.' },
      { key: 'clearFirst', label: 'Clear existing text before typing', type: 'checkbox', defaultValue: true },
      { key: 'delayMs', label: 'Keystroke Delay (ms)', type: 'number', defaultValue: 0 },
    ],
  },
  {
    type: 'scroll',
    label: 'Scroll',
    category: 'web',
    description: 'Scroll the page vertically or scroll a target element into view.',
    runtimeSupport: 'live',
    fields: [
      { key: 'selector', label: 'Target Selector (optional)', type: 'text', placeholder: 'footer' },
      { key: 'scrollY', label: 'Vertical Offset (px)', type: 'number', defaultValue: 600 },
      { key: 'scrollX', label: 'Horizontal Offset (px)', type: 'number', defaultValue: 0 },
      {
        key: 'behavior',
        label: 'Scroll Behavior',
        type: 'select',
        defaultValue: 'instant',
        options: [
          { value: 'instant', label: 'Instant' },
          { value: 'smooth', label: 'Smooth' },
        ],
      },
    ],
  },
  {
    type: 'input_file',
    label: 'Input file',
    category: 'web',
    description: 'Attach a file stored inside data/uploads/ to a file input element.',
    runtimeSupport: 'partial',
    fields: [
      { key: 'selector', label: 'File Input Selector', type: 'text', placeholder: 'input[type="file"]' },
      { key: 'fileName', label: 'Filename in data/uploads/', type: 'text', placeholder: 'sample.txt', hint: 'Confined strictly to data/uploads/.' },
    ],
  },
  {
    type: 'eval_js',
    label: 'Execute JavaScript',
    category: 'web',
    description: 'Run a snippet inside the isolated browser page context and return the result.',
    runtimeSupport: 'live',
    supportsOutputVar: true,
    fields: [
      {
        key: 'script',
        label: 'Page JavaScript',
        type: 'textarea',
        placeholder: 'return document.title;',
        hint: 'Runs inside the target browser tab only, never on the server.',
      },
    ],
  },

  // --- Keyboard actions ---
  {
    type: 'keys',
    label: 'Keys',
    category: 'keyboard',
    description: 'Type characters or press a named key (Enter, Tab, Escape, ArrowDown).',
    runtimeSupport: 'live',
    fields: [
      { key: 'key', label: 'Key or Text', type: 'text', placeholder: 'Enter' },
      {
        key: 'mode',
        label: 'Input Mode',
        type: 'select',
        defaultValue: 'press',
        options: [
          { value: 'press', label: 'Press Named Key' },
          { value: 'type', label: 'Type Characters' },
        ],
      },
      { key: 'delayMs', label: 'Keystroke Delay (ms)', type: 'number', defaultValue: 20 },
    ],
  },
  {
    type: 'key_combo',
    label: 'Key combination',
    category: 'keyboard',
    description: 'Send a shortcut chord such as Control+A, Control+C, or Shift+Tab.',
    runtimeSupport: 'live',
    fields: [
      { key: 'combo', label: 'Combination', type: 'text', placeholder: 'Control+A' },
    ],
  },

  // --- Waits ---
  {
    type: 'wait_time',
    label: 'Time',
    category: 'waits',
    description: 'Pause execution for a fixed duration in milliseconds (max 60,000 ms).',
    runtimeSupport: 'live',
    fields: [
      { key: 'ms', label: 'Duration (ms)', type: 'number', defaultValue: 1000 },
    ],
  },
  {
    type: 'wait_element',
    label: 'Element appears',
    category: 'waits',
    description: 'Wait until a CSS selector becomes visible, attached, or hidden.',
    runtimeSupport: 'live',
    fields: [
      { key: 'selector', label: 'CSS Selector', type: 'text', placeholder: '.results-list' },
      {
        key: 'state',
        label: 'Wait State',
        type: 'select',
        defaultValue: 'visible',
        options: [
          { value: 'visible', label: 'Visible' },
          { value: 'attached', label: 'Attached in DOM' },
          { value: 'hidden', label: 'Hidden / Removed' },
        ],
      },
      { key: 'timeoutMs', label: 'Timeout (ms)', type: 'number', defaultValue: 15000 },
    ],
  },
  {
    type: 'wait_request_finish',
    label: 'Request to finish',
    category: 'waits',
    description: 'Wait until the page reaches network idle or a matching response completes.',
    runtimeSupport: 'live',
    fields: [
      { key: 'urlPattern', label: 'Response URL contains (optional)', type: 'text', placeholder: '/api/' },
      { key: 'timeoutMs', label: 'Timeout (ms)', type: 'number', defaultValue: 15000 },
    ],
  },

  // --- Get data ---
  {
    type: 'get_url',
    label: 'URL',
    category: 'get_data',
    description: 'Read the active tab URL and store it in a variable.',
    runtimeSupport: 'live',
    supportsOutputVar: true,
    fields: [],
  },
  {
    type: 'get_clipboard',
    label: 'Clipboard content',
    category: 'get_data',
    description: 'Attempt to read text from the active browser page clipboard context.',
    runtimeSupport: 'partial',
    supportsOutputVar: true,
    fields: [],
  },
  {
    type: 'get_element',
    label: 'Element',
    category: 'get_data',
    description: 'Extract text, innerHTML, or an attribute from the first matching element.',
    runtimeSupport: 'live',
    supportsOutputVar: true,
    fields: [
      { key: 'selector', label: 'CSS Selector', type: 'text', placeholder: 'h1' },
      {
        key: 'mode',
        label: 'Extract Mode',
        type: 'select',
        defaultValue: 'text',
        options: [
          { value: 'text', label: 'Inner Text' },
          { value: 'value', label: 'Input Value' },
          { value: 'attribute', label: 'Attribute' },
          { value: 'count', label: 'Match Count' },
        ],
      },
      { key: 'attribute', label: 'Attribute Name (if Attribute mode)', type: 'text', placeholder: 'href' },
      { key: 'timeoutMs', label: 'Timeout (ms)', type: 'number', defaultValue: 10000 },
    ],
  },
  {
    type: 'get_focused_element',
    label: 'Focused element',
    category: 'get_data',
    description: 'Capture the tag name, id, name, and text/value of the currently focused element.',
    runtimeSupport: 'live',
    supportsOutputVar: true,
    fields: [],
  },
  {
    type: 'save_txt',
    label: 'Save to TXT',
    category: 'get_data',
    description: 'Export text or a {{variable}} to a downloadable TXT artifact in Debug logs.',
    runtimeSupport: 'live',
    fields: [
      { key: 'filename', label: 'Filename', type: 'text', placeholder: 'output.txt' },
      { key: 'content', label: 'Content', type: 'textarea', placeholder: '{{extracted_text}}' },
    ],
  },
  {
    type: 'save_excel',
    label: 'Save to Excel',
    category: 'get_data',
    description: 'Export structured JSON array or text rows as a spreadsheet-ready CSV file.',
    runtimeSupport: 'live',
    fields: [
      { key: 'filename', label: 'Filename (.csv)', type: 'text', placeholder: 'report.csv' },
      { key: 'content', label: 'JSON Array or CSV Text', type: 'textarea', placeholder: '{{rows}}' },
    ],
  },
  {
    type: 'download_file',
    label: 'Download file',
    category: 'get_data',
    description: 'Click a download trigger and wait for the browser download event to finish.',
    runtimeSupport: 'live',
    supportsOutputVar: true,
    fields: [
      { key: 'selector', label: 'Download Trigger Selector', type: 'text', placeholder: 'a.download-btn' },
      { key: 'timeoutMs', label: 'Timeout (ms)', type: 'number', defaultValue: 20000 },
    ],
  },
  {
    type: 'import_excel',
    label: 'Import data from Excel',
    category: 'get_data',
    description: 'Load CSV/TSV rows stored inside data/uploads/ into a workflow variable.',
    runtimeSupport: 'partial',
    supportsOutputVar: true,
    fields: [
      { key: 'fileName', label: 'CSV Filename in data/uploads/', type: 'text', placeholder: 'data.csv' },
    ],
  },
  {
    type: 'import_txt',
    label: 'Import data from TXT',
    category: 'get_data',
    description: 'Load lines from a TXT file stored inside data/uploads/ into a variable.',
    runtimeSupport: 'partial',
    supportsOutputVar: true,
    fields: [
      { key: 'fileName', label: 'TXT Filename in data/uploads/', type: 'text', placeholder: 'items.txt' },
    ],
  },
  {
    type: 'get_email',
    label: 'Email',
    category: 'get_data',
    description: 'Fetch latest message from an authorized IMAP/email integration (requires configuration).',
    runtimeSupport: 'config-required',
    supportsOutputVar: true,
    fields: [
      { key: 'envKey', label: 'Server Env Variable Name', type: 'text', placeholder: 'IMAP_API_URL' },
      { key: 'filterSubject', label: 'Subject Filter', type: 'text', placeholder: 'Verification' },
    ],
  },
  {
    type: 'get_verification_code',
    label: 'Verification code',
    category: 'get_data',
    description: 'Extract a numeric OTP from a configured authorized inbox/webhook (requires configuration).',
    runtimeSupport: 'config-required',
    supportsOutputVar: true,
    fields: [
      { key: 'envKey', label: 'Server Env Variable Name', type: 'text', placeholder: 'OTP_WEBHOOK_URL' },
      { key: 'pattern', label: 'Code Pattern', type: 'text', placeholder: '\\d{6}' },
    ],
  },
  {
    type: 'listen_requests',
    label: 'Listen for requests',
    category: 'get_data',
    description: 'Record outbound request URLs and methods matching an optional filter.',
    runtimeSupport: 'live',
    supportsOutputVar: true,
    fields: [
      { key: 'urlFilter', label: 'URL contains (optional)', type: 'text', placeholder: '/api/' },
    ],
  },
  {
    type: 'listen_responses',
    label: 'Listen for responses',
    category: 'get_data',
    description: 'Record HTTP response URLs and status codes matching an optional filter.',
    runtimeSupport: 'live',
    supportsOutputVar: true,
    fields: [
      { key: 'urlFilter', label: 'URL contains (optional)', type: 'text', placeholder: '/api/' },
    ],
  },
  {
    type: 'stop_listening',
    label: 'Stop listening for requests',
    category: 'get_data',
    description: 'Detach active network listeners and store the captured log JSON in a variable.',
    runtimeSupport: 'live',
    supportsOutputVar: true,
    fields: [],
  },
  {
    type: 'get_cookie',
    label: 'Get page cookie',
    category: 'get_data',
    description: 'Read live website-issued cookies for the current page URL (or all domains).',
    runtimeSupport: 'live',
    supportsOutputVar: true,
    fields: [
      { key: 'nameFilter', label: 'Cookie Name (optional)', type: 'text', placeholder: 'Leave blank for all' },
    ],
  },
  {
    type: 'clear_cookie',
    label: 'Clear page cookie',
    category: 'get_data',
    description: 'Clear cookies matching a domain substring, or all cookies if left blank.',
    runtimeSupport: 'live',
    fields: [
      { key: 'domain', label: 'Domain filter (blank = all)', type: 'text', placeholder: 'example.com' },
    ],
  },

  // --- Data processing ---
  {
    type: 'extract_txt',
    label: 'Extract from txt',
    category: 'data_processing',
    description: 'Extract matching text from an input value using a safe bounded pattern.',
    runtimeSupport: 'live',
    supportsOutputVar: true,
    fields: [
      { key: 'source', label: 'Source Text / {{var}}', type: 'textarea', placeholder: '{{page_text}}' },
      { key: 'pattern', label: 'Regex Pattern', type: 'text', placeholder: '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+' },
      { key: 'group', label: 'Capture Group Index', type: 'number', defaultValue: 0 },
    ],
  },
  {
    type: 'convert_json',
    label: 'Convert to JSON',
    category: 'data_processing',
    description: 'Parse a JSON string and normalize it into a formatted JSON variable.',
    runtimeSupport: 'live',
    supportsOutputVar: true,
    fields: [
      { key: 'source', label: 'JSON Source / {{var}}', type: 'textarea', placeholder: '{{raw_json}}' },
    ],
  },
  {
    type: 'extract_field',
    label: 'Extract field',
    category: 'data_processing',
    description: 'Read a dot-path field (e.g. data.0.title) from a JSON variable.',
    runtimeSupport: 'live',
    supportsOutputVar: true,
    fields: [
      { key: 'source', label: 'JSON Source / {{var}}', type: 'textarea', placeholder: '{{response}}' },
      { key: 'path', label: 'Dot Path', type: 'text', placeholder: '0.url' },
    ],
  },
  {
    type: 'random_extract',
    label: 'Random extraction',
    category: 'data_processing',
    description: 'Pick one random non-empty item from a newline- or comma-separated list.',
    runtimeSupport: 'live',
    supportsOutputVar: true,
    fields: [
      { key: 'source', label: 'Items (one per line or comma-separated)', type: 'textarea', placeholder: 'alpha\nbeta\ngamma' },
      { key: 'separator', label: 'Separator', type: 'select', defaultValue: 'newline', options: [{ value: 'newline', label: 'Newline' }, { value: 'comma', label: 'Comma' }] },
    ],
  },

  // --- Profile information ---
  {
    type: 'update_profile_remark',
    label: 'Update profile remark',
    category: 'profile',
    description: 'Persist an updated note/remark on the active browser profile.',
    runtimeSupport: 'live',
    fields: [
      { key: 'remark', label: 'Remark Text', type: 'text', placeholder: 'Checked on {{current_url}}' },
      { key: 'append', label: 'Append to existing notes', type: 'checkbox', defaultValue: false },
    ],
  },
  {
    type: 'update_profile_tag',
    label: 'Update profile tag',
    category: 'profile',
    description: 'Attach or update a [tag] marker inside the active browser profile notes.',
    runtimeSupport: 'live',
    fields: [
      { key: 'tag', label: 'Tag Name', type: 'text', placeholder: 'verified' },
    ],
  },

  // --- Process management ---
  {
    type: 'new_browser',
    label: 'New browser',
    category: 'process',
    description: 'Ensure the target browser profile is launched and open a fresh page.',
    runtimeSupport: 'live',
    fields: [
      { key: 'url', label: 'Optional Starting URL', type: 'text', placeholder: 'https://example.com' },
    ],
  },
  {
    type: 'run_process',
    label: 'Run an existing process',
    category: 'process',
    description: 'Invoke another saved RPA process inside the current browser session.',
    runtimeSupport: 'live',
    fields: [
      { key: 'processId', label: 'Target Process ID', type: 'text', placeholder: 'Paste saved process ID' },
    ],
  },
  {
    type: 'if_statement',
    label: 'Statement if',
    category: 'process',
    description: 'Evaluate a condition and skip the next N steps when false.',
    runtimeSupport: 'live',
    fields: [
      { key: 'left', label: 'Left Value / {{var}}', type: 'text', placeholder: '{{page_url}}' },
      {
        key: 'operator',
        label: 'Operator',
        type: 'select',
        defaultValue: 'contains',
        options: [
          { value: 'contains', label: 'contains' },
          { value: 'not_contains', label: 'does not contain' },
          { value: 'equals', label: 'equals' },
          { value: 'not_equals', label: 'does not equal' },
          { value: 'non_empty', label: 'is not empty' },
          { value: 'element_exists', label: 'CSS selector exists' },
        ],
      },
      { key: 'right', label: 'Right Value / Selector', type: 'text', placeholder: 'example.com' },
      { key: 'skipStepsIfFalse', label: 'Skip next N steps if false', type: 'number', defaultValue: 1 },
    ],
  },
  {
    type: 'for_elements',
    label: 'For loop elements',
    category: 'process',
    description: 'Count matching CSS elements and iterate over the next N steps with {{loop_index}}.',
    runtimeSupport: 'live',
    supportsOutputVar: true,
    fields: [
      { key: 'selector', label: 'CSS Selector', type: 'text', placeholder: 'ul li a' },
      { key: 'blockSize', label: 'Steps in Loop Body', type: 'number', defaultValue: 1 },
      { key: 'maxIterations', label: 'Max Iterations (cap 50)', type: 'number', defaultValue: 10 },
    ],
  },
  {
    type: 'for_times',
    label: 'For loop times',
    category: 'process',
    description: 'Repeat the next N steps a fixed number of times (sets {{loop_index}}).',
    runtimeSupport: 'live',
    fields: [
      { key: 'count', label: 'Repeat Count (cap 50)', type: 'number', defaultValue: 3 },
      { key: 'blockSize', label: 'Steps in Loop Body', type: 'number', defaultValue: 1 },
    ],
  },
  {
    type: 'for_data',
    label: 'For loop data',
    category: 'process',
    description: 'Iterate through lines/JSON items and run the next N steps with {{loop_item}}.',
    runtimeSupport: 'live',
    fields: [
      { key: 'source', label: 'Items (one per line or JSON array)', type: 'textarea', placeholder: 'item1\nitem2' },
      { key: 'blockSize', label: 'Steps in Loop Body', type: 'number', defaultValue: 1 },
      { key: 'maxIterations', label: 'Max Iterations (cap 50)', type: 'number', defaultValue: 20 },
    ],
  },
  {
    type: 'while_loop',
    label: 'While loop',
    category: 'process',
    description: 'Repeat the next N steps while a condition remains true (max 25 iterations).',
    runtimeSupport: 'live',
    fields: [
      { key: 'left', label: 'Left Value / {{var}}', type: 'text', placeholder: '{{status}}' },
      {
        key: 'operator',
        label: 'Operator',
        type: 'select',
        defaultValue: 'not_equals',
        options: [
          { value: 'contains', label: 'contains' },
          { value: 'not_contains', label: 'does not contain' },
          { value: 'equals', label: 'equals' },
          { value: 'not_equals', label: 'does not equal' },
          { value: 'non_empty', label: 'is not empty' },
          { value: 'element_exists', label: 'CSS selector exists' },
        ],
      },
      { key: 'right', label: 'Right Value / Selector', type: 'text', placeholder: 'done' },
      { key: 'blockSize', label: 'Steps in Loop Body', type: 'number', defaultValue: 1 },
      { key: 'maxIterations', label: 'Max Iterations (cap 25)', type: 'number', defaultValue: 5 },
    ],
  },
  {
    type: 'exit_loop',
    label: 'Exit loop',
    category: 'process',
    description: 'Break out of the currently enclosing loop immediately.',
    runtimeSupport: 'live',
    fields: [],
  },
  {
    type: 'quit_browser',
    label: 'Quit browser',
    category: 'process',
    description: 'Gracefully close the active browser session for the selected profile.',
    runtimeSupport: 'live',
    fields: [],
  },

  // --- Third-party tools ---
  {
    type: 'tool_2captcha',
    label: '2Captcha',
    category: 'third_party',
    description: 'Third-party solver connector. Requires TWOCAPTCHA_API_KEY configured on the server.',
    runtimeSupport: 'config-required',
    supportsOutputVar: true,
    fields: [
      { key: 'siteKey', label: 'Site Key', type: 'text', placeholder: 'Optional reference key' },
      { key: 'pageUrl', label: 'Page URL', type: 'text', placeholder: '{{current_url}}' },
    ],
  },
  {
    type: 'tool_google_sheet',
    label: 'Google Sheet',
    category: 'third_party',
    description: 'Append or read spreadsheet rows via an authorized Google Sheets API token on the server.',
    runtimeSupport: 'config-required',
    supportsOutputVar: true,
    fields: [
      { key: 'sheetId', label: 'Spreadsheet ID', type: 'text', placeholder: '1BxiMVs0XRA5nFMd...' },
      { key: 'range', label: 'Range', type: 'text', placeholder: 'Sheet1!A:D' },
      { key: 'values', label: 'Row Values (JSON)', type: 'textarea', placeholder: '["{{current_url}}","ok"]' },
    ],
  },
  {
    type: 'tool_openai',
    label: 'OpenAI',
    category: 'third_party',
    description: 'Send a prompt using server-side OPENAI_API_KEY (never exposed in the browser).',
    runtimeSupport: 'config-required',
    supportsOutputVar: true,
    fields: [
      { key: 'model', label: 'Model', type: 'text', placeholder: 'gpt-4o-mini' },
      { key: 'prompt', label: 'Prompt', type: 'textarea', placeholder: 'Summarize: {{page_text}}' },
    ],
  },
];

const OPERATION_MAP = new Map<string, RpaOperationDef>(RPA_OPERATIONS.map((op) => [op.type, op]));

const LEGACY_LABELS: Record<string, { label: string; category: RpaOperationCategory; description: string }> = {
  nav: { label: 'Access website', category: 'web', description: 'Legacy navigate action' },
  wait: { label: 'Time', category: 'waits', description: 'Legacy wait action (ms)' },
  key: { label: 'Keys', category: 'keyboard', description: 'Legacy key press action' },
};

export function getOperationDef(type: string): RpaOperationDef | undefined {
  if (OPERATION_MAP.has(type)) return OPERATION_MAP.get(type);
  if (type === 'nav') return OPERATION_MAP.get('access_website');
  if (type === 'wait') return OPERATION_MAP.get('wait_time');
  if (type === 'key') return OPERATION_MAP.get('keys');
  return undefined;
}

export function getOperationLabel(type: string, fallback?: string): string {
  if (fallback && fallback.trim()) return fallback;
  return OPERATION_MAP.get(type)?.label ?? LEGACY_LABELS[type]?.label ?? type;
}

export function createDefaultAction(type: RpaOperationType, timestampMs = 0): RpaAction {
  const def = getOperationDef(type);
  const params: Record<string, string | number | boolean> = {};
  if (def) {
    for (const f of def.fields) {
      if (f.defaultValue !== undefined) {
        params[f.key] = f.defaultValue;
      } else if (f.type === 'checkbox') {
        params[f.key] = false;
      } else {
        params[f.key] = '';
      }
    }
  }
  return {
    id: crypto.randomUUID(),
    type,
    label: def?.label ?? getOperationLabel(type),
    category: def?.category ?? 'web',
    selector: '',
    value: '',
    timestampMs,
    enabled: true,
    params,
    outputVar: def?.supportsOutputVar ? '' : undefined,
    comment: '',
  };
}

export function summarizeAction(action: RpaAction): string {
  const p = action.params ?? {};
  const str = (key: string) => {
    const v = p[key];
    return typeof v === 'string' && v.trim() ? v.trim() : '';
  };
  switch (action.type) {
    case 'access_website':
    case 'nav':
      return str('url') || action.value || 'No URL configured';
    case 'new_tab':
      return str('url') ? `Open ${str('url')}` : 'Blank tab';
    case 'switch_tab':
      return str('matchUrl') ? `Match "${str('matchUrl')}"` : `Tab #${p.index ?? 0}`;
    case 'click':
    case 'hover':
    case 'focus':
      return str('selector') || action.selector || 'No selector set';
    case 'input':
      return `${str('selector') || action.selector || 'element'} ← "${(str('value') || action.value || '').slice(0, 32)}"`;
    case 'dropdown':
      return `${str('selector') || action.selector || 'select'} = "${str('value') || action.value}"`;
    case 'scroll':
      return str('selector') ? `Into view: ${str('selector')}` : `Scroll y=${p.scrollY ?? (action.value || 600)}px`;
    case 'wait_time':
    case 'wait':
      return `${p.ms ?? (action.value || 1000)} ms`;
    case 'wait_element':
      return `${str('selector') || action.selector || 'selector'} (${str('state') || 'visible'})`;
    case 'keys':
    case 'key':
      return `${str('mode') === 'type' ? 'Type' : 'Press'} "${str('key') || action.value || 'Enter'}"`;
    case 'key_combo':
      return str('combo') || action.value || 'Control+A';
    case 'get_element':
      return `${str('selector') || action.selector || 'element'} (${str('mode') || 'text'})`;
    case 'save_txt':
    case 'save_excel':
      return str('filename') || (action.type === 'save_excel' ? 'report.csv' : 'output.txt');
    case 'if_statement':
      return `${str('left')} ${str('operator') || 'contains'} ${str('right')}`.trim();
    case 'for_times':
      return `Repeat ${p.count ?? 3}× (next ${p.blockSize ?? 1} step(s))`;
    case 'for_elements':
      return `Each ${str('selector') || 'element'} (next ${p.blockSize ?? 1} step(s))`;
    case 'for_data':
      return `Each item (next ${p.blockSize ?? 1} step(s))`;
    case 'while_loop':
      return `While ${str('left')} ${str('operator') || 'not_equals'} ${str('right')}`.trim();
    case 'update_profile_remark':
      return str('remark') || action.value || 'Set profile note';
    case 'update_profile_tag':
      return str('tag') ? `#${str('tag')}` : 'Set tag';
    case 'tool_2captcha':
    case 'tool_google_sheet':
    case 'tool_openai':
      return 'Requires server API key configuration';
    case 'get_email':
    case 'get_verification_code':
      return 'Requires authorized email/webhook env config';
    case 'eval_js':
      return (str('script') || action.value || '').slice(0, 48) || 'Page JS snippet';
    case 'screenshot':
      return p.fullPage ? 'Full page PNG' : str('selector') ? `Element: ${str('selector')}` : 'Viewport PNG';
    default:
      return action.comment || action.value || action.selector || getOperationDef(action.type)?.description || '';
  }
}
