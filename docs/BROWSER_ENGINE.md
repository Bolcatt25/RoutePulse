# Browser Management & Automation Engine

## Implemented Modules (`server/browserEngine.ts`)
1. **Browser Launcher**: Cross-platform detection for Chromium, Google Chrome, Microsoft Edge, and Firefox across Windows, macOS, Linux, and Playwright binary directories (`PLAYWRIGHT_BROWSERS_PATH` / `/ms-playwright`). Supports preferred browser selection, visible/headless launch, URL open, stop, restart, live error capture, and graceful cleanup on `SIGINT`/`SIGTERM`.
2. **Multiple Browser Profiles**: Independent persistent storage directories under `data/profiles/<storageDirName>/` with unique IDs, creation/last-used timestamps, disk usage measurement, CRUD controls, exclusive lockfiles (`.routepulse.lock`) to block concurrent access, and stale-lock recovery.
3. **Playwright Command Execution**: Validated API (`POST /api/browser-engine/commands`) executing:
   - `OPEN_URL` (SSRF-safe public `http:`/`https:` validation)
   - `CLICK_ELEMENT`
   - `TYPE_TEXT`
   - `SCROLL_PAGE`
   - `SELECT_OPTION`
   - `TAKE_SCREENSHOT` (returns real PNG base64 capture)
   - `GET_PAGE_TITLE`
   - `GET_PAGE_URL`
   - `WAIT_FOR_ELEMENT`
   - `CLOSE_BROWSER`
4. **Website Testing & Accessibility Audit**: Automated DOM inspection (`POST /api/browser-engine/profiles/:id/audit`) checking document title, `html[lang]`, heading hierarchy, `<main>` landmark, missing image `alt` text, unlabeled inputs, empty buttons, and empty links.
5. **Session & Cookie Management**: Live `context.cookies()` inspection with expiry timestamps and flags, domain-scoped session clearing, full profile data wipe (when stopped), and downloadable JSON profile backup export (`GET /api/browser-engine/profiles/:id/backup`).
6. **Dashboard Integration**: Displays installed browsers, active browsers, total/running/stopped profiles, failed commands, total storage usage, and recent browser command activity.
7. **Security & Reliability**: No stealth flags, no fake traffic, no manufactured cookies. Strict `zod` schema validation, `path.resolve` confinement inside `data/profiles/`, private/loopback target blocking, and clean process teardown on server shutdown.

## Deployment Note (Container vs Windows Desktop)
- In this headless Linux container (`DISPLAY` unset), Playwright uses the installed `chrome-headless-shell` binary for real headless Chromium execution.
- When running the same backend on Windows (directly or wrapped inside an Electron main process with `contextIsolation: true` and `nodeIntegration: false`), system-installed Chrome, Edge, Chromium, and Firefox are automatically detected and launched in visible desktop windows.
