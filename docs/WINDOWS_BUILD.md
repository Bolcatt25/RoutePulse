# Building the RoutePulse Windows `.exe` in VS Code

RoutePulse runs as a desktop app by wrapping the production Vite frontend (`dist/`), bundled Express/Playwright backend (`build/server.mjs`), RoutePulse icons & Chromium extension (`assets/branding/`), and bundled Chromium (`vendor/ms-playwright/`) inside Electron.

## Prerequisites (Windows)

- **Node.js 20+** (LTS recommended)
- **VS Code**

## Steps

1. Open this project folder in **VS Code** and open the integrated terminal (`Ctrl + ~`).
2. Install dependencies:
   ```powershell
   npm install
   ```
3. Download Chromium into `vendor/ms-playwright` and build the Windows `.exe` installer + portable executable:
   ```powershell
   npm run desktop:exe
   ```
   *(You can also run `npm run install:chromium` on its own to pre-install Chromium before building.)*
4. Find the generated executables inside `dist-electron/`:
   - `RoutePulse Setup 0.0.0.exe` (Windows installer with desktop shortcut and RoutePulse icon)
   - `RoutePulse 0.0.0.exe` (portable executable with RoutePulse icon)

## Other Useful Commands

- **Test the desktop app without building an installer:**
  ```powershell
  npm run install:chromium
  npm run desktop:start
  ```
- **Build only the frontend + backend bundles:**
  ```powershell
  npm run desktop:build
  ```

## RoutePulse Branding & Chromium

- **Desktop & `.exe` icon:** Generated in `assets/branding/routepulse.ico` (16px–256px) and applied to the installer, desktop window, and web favicon.
- **Task Chromium windows:** Launched with the **RoutePulse Task Browser** toolbar extension (`assets/branding/chromium-extension/`) and a branded RoutePulse start page showing the logo, profile name, engine, and proxy status before task navigation begins. Real target websites are never altered.
- **Persistent data & profiles:** Stored in `%APPDATA%\RoutePulse\data` so settings, proxies, campaigns, and browser profiles persist across updates.
