# Browser Management & Automation Engine — Gap Analysis

## 1. Existing Codebase Inventory
- **Framework**: React 19 + TypeScript + Vite 8 + Tailwind CSS v4 frontend paired with an Express 4 (`server.ts`) backend running on Node 22.
- **Persistence**: Atomic JSON store at `data/store.json` (`server/store.ts`) holding campaigns, proxies, settings, scroll/internal-links/resolution/user-agent/privacy configs, browser catalog toggles, custom browsers, RPA sequences, schedules, and activity logs.
- **Existing Navigation (`src/App.tsx`)**: Collapsible left sidebar with 13 views (`Dashboard`, `Campaigns`, `Proxies`, `Settings`, `Scroll System`, `Internal Links`, `Screen Resolutions`, `User Agents`, `Privacy`, `Browsers`, `RPA Automation`, `Schedule`, `Logs`, `Help`) plus top header, notification popover, and dark mode switch.
- **Existing Browser Functionality (`src/views/BrowsersView.tsx`)**: Static catalog of 36 browser entries with manual Enable/Disable toggles (`installedBrowserIds`) and metadata-only custom browser records (`POST /api/browsers/custom`).
- **Host Environment Check (Current Container)**: Linux container; no pre-installed system binaries for Chromium, Google Chrome, Microsoft Edge, or Firefox were found on `$PATH`, `/usr/bin`, or `/opt`.

## 2. Missing Functionality (Gap Analysis)
| Requested Feature | Current State | Gap to Implement |
| :--- | :--- | :--- |
| **1. Browser Launcher** | Static toggles only | Real cross-platform binary path detection (Windows/macOS/Linux + Playwright bundled binaries), preferred browser selector, visible/headless launch, URL open, close, restart, live process status, real error display. |
| **2. Multiple Browser Profiles** | Not present | Persistent isolated directories (`data/profiles/<profileId>/`), metadata (ID, name, browser, createdAt, lastUsedAt, running status, storageBytes), CRUD UI, profile switching, concurrent multi-profile execution, and `profile.lock` enforcement to prevent concurrent access to the same profile directory. |
| **3. Browser Command Execution** | Not present | Real Playwright command runner validating and executing `OPEN_URL`, `CLICK_ELEMENT`, `TYPE_TEXT`, `SCROLL_PAGE`, `SELECT_OPTION`, `TAKE_SCREENSHOT`, `GET_PAGE_TITLE`, `GET_PAGE_URL`, `WAIT_FOR_ELEMENT`, and `CLOSE_BROWSER` with full command history, latency, results, and error logs. |
| **4. Browser Interaction & Testing** | Not present | Automated page validation and accessibility audit workflow (HTTP status, title, heading structure, missing `alt` text, unlabeled inputs, empty links/buttons, landmark presence) plus form interaction helpers and screenshot preview. |
| **5. Session & Cookie Management** | Not present | Live `context.cookies()` inspection with expiry timestamps, domain-scoped session clearing, full profile data wipe (when stopped), and downloadable JSON/directory backup export. |
| **6. Browser Dashboard** | Not present | Live summary metrics integrated into Dashboard & Browser Hub: installed browsers, active browsers, total/running/stopped profiles, recent browser activity, failed commands, and total storage usage. |
| **7. Security & Reliability** | Basic API validation | `zod` validation on all browser/profile/command payloads, `path.resolve` confinement strictly inside `data/profiles/`, private/loopback URL blocking (SSRF protection), exclusive profile lockfiles, graceful browser process cleanup on `SIGINT`/`SIGTERM`, and structured error recovery. |

## 3. Native Windows / Electron Considerations
- On **Windows desktop**, installing and launching **visible GUI windows** for Google Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe`), Microsoft Edge (`msedge.exe`), Chromium, and Firefox works directly through this same Express backend OR wrapped in an Electron main process via secure IPC (`contextIsolation: true`, `nodeIntegration: false`).
- Inside a **cloud/browser-only Linux container** with no display server (`DISPLAY` unset), GUI browser windows cannot render on the user's desktop; headless Playwright runs work when the Playwright browser binary is installed, and the UI transparently reports exact binary availability and display requirements without faking sessions.
