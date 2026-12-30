import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const projectRoot = process.cwd();
const vendorBrowsersDir = path.join(projectRoot, 'vendor', 'ms-playwright');
const checkOnly = process.argv.includes('--check');

function findChromiumInDir(root) {
  if (!root || !fs.existsSync(root)) return null;
  const direct = path.join(root, 'chrome-headless-shell-linux64', 'chrome-headless-shell');
  if (fs.existsSync(direct)) return direct;
  try {
    for (const entry of fs.readdirSync(root)) {
      if (!entry.startsWith('chromium-') && !entry.startsWith('chromium_headless_shell-')) continue;
      const candidates = [
        path.join(root, entry, 'chrome-win64', 'chrome.exe'),
        path.join(root, entry, 'chrome-win', 'chrome.exe'),
        path.join(root, entry, 'chrome-linux64', 'chrome'),
        path.join(root, entry, 'chrome-linux', 'chrome'),
        path.join(root, entry, 'chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'),
        path.join(root, entry, 'chrome-headless-shell-linux64', 'chrome-headless-shell'),
      ];
      for (const candidate of candidates) {
        if (fs.existsSync(candidate)) return candidate;
      }
    }
  } catch {
    return null;
  }
  return null;
}

const existingVendor = findChromiumInDir(vendorBrowsersDir);
if (checkOnly) {
  const existingEnv = findChromiumInDir(process.env.PLAYWRIGHT_BROWSERS_PATH || '');
  const found = existingVendor || existingEnv;
  if (found) {
    console.log(`Chromium detected: ${found}`);
    process.exit(0);
  }
  console.error('Chromium not found in vendor/ms-playwright or PLAYWRIGHT_BROWSERS_PATH.');
  process.exit(1);
}

if (existingVendor) {
  console.log(`Bundled Chromium already installed at: ${existingVendor}`);
  process.exit(0);
}

fs.mkdirSync(vendorBrowsersDir, { recursive: true });
console.log(`Installing Playwright Chromium into ${vendorBrowsersDir} ...`);

const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const result = spawnSync(npxCmd, ['playwright', 'install', 'chromium'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: {
    ...process.env,
    PLAYWRIGHT_BROWSERS_PATH: vendorBrowsersDir,
  },
});

if (result.status !== 0) {
  console.error('Failed to install Playwright Chromium.');
  process.exit(result.status ?? 1);
}

const installed = findChromiumInDir(vendorBrowsersDir);
if (!installed) {
  console.error(`Install finished, but Chromium binary was not found inside ${vendorBrowsersDir}.`);
  process.exit(1);
}

console.log(`Chromium installed and ready for bundling: ${installed}`);
