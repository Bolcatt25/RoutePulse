const { app, BrowserWindow, dialog, shell } = require('electron');
const { spawn } = require('node:child_process');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');
const fs = require('node:fs');

let mainWindow = null;
let serverProcess = null;
let serverUrl = null;
let isQuitting = false;
const stderrChunks = [];

// Ensure only one desktop instance runs at a time to protect profile locks
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

function checkPortFree(port) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once('error', () => resolve(false));
    tester.once('listening', () => {
      tester.close(() => resolve(true));
    });
    tester.listen(port, '127.0.0.1');
  });
}

function getEphemeralPort() {
  return new Promise((resolve, reject) => {
    const tester = net.createServer();
    tester.once('error', reject);
    tester.once('listening', () => {
      const addr = tester.address();
      const port = typeof addr === 'object' && addr ? addr.port : 3000;
      tester.close(() => resolve(port));
    });
    tester.listen(0, '127.0.0.1');
  });
}

async function resolvePort(preferred = 3000) {
  if (await checkPortFree(preferred)) return preferred;
  return getEphemeralPort();
}

function waitForServer(url, timeoutMs = 25000) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const attempt = () => {
      if (isQuitting) {
        reject(new Error('Application is shutting down.'));
        return;
      }
      if (!serverProcess || serverProcess.exitCode !== null) {
        reject(new Error('Local server exited unexpectedly before becoming ready.'));
        return;
      }
      const req = http.get(`${url}/api/state`, { timeout: 1500 }, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode < 500) {
          resolve();
        } else if (Date.now() < deadline) {
          setTimeout(attempt, 250);
        } else {
          reject(new Error(`Server responded with HTTP ${res.statusCode}.`));
        }
      });
      req.on('error', () => {
        if (Date.now() < deadline) {
          setTimeout(attempt, 250);
        } else {
          reject(new Error('Timed out waiting for local server to start.'));
        }
      });
      req.on('timeout', () => {
        req.destroy();
      });
    };
    attempt();
  });
}

function startBackendServer(port) {
  const appRoot = app.getAppPath();
  const serverEntry = path.join(appRoot, 'build', 'server.mjs');
  const distDir = path.join(appRoot, 'dist');
  const assetsDir = path.join(appRoot, 'assets', 'branding');
  const dataDir = path.join(app.getPath('userData'), 'data');
  const packagedBrowsersDir = path.join(process.resourcesPath || '', 'ms-playwright');
  const vendorBrowsersDir = path.join(appRoot, 'vendor', 'ms-playwright');
  const browsersDir = fs.existsSync(packagedBrowsersDir)
    ? packagedBrowsersDir
    : fs.existsSync(vendorBrowsersDir)
      ? vendorBrowsersDir
      : '';

  if (!fs.existsSync(serverEntry)) {
    throw new Error(`Missing backend bundle: ${serverEntry}. Run "npm run desktop:build" first.`);
  }
  if (!fs.existsSync(distDir)) {
    throw new Error(`Missing frontend build: ${distDir}. Run "npm run desktop:build" first.`);
  }
  fs.mkdirSync(dataDir, { recursive: true });

  const env = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: '1',
    NODE_ENV: 'production',
    HOST: '127.0.0.1',
    PORT: String(port),
    ROUTEPULSE_DIST_DIR: distDir,
    ROUTEPULSE_DATA_DIR: dataDir,
    ...(fs.existsSync(assetsDir) ? { ROUTEPULSE_ASSETS_DIR: assetsDir } : {}),
    ...(browsersDir ? { ROUTEPULSE_BROWSERS_PATH: browsersDir } : {}),
  };

  serverProcess = spawn(process.execPath, [serverEntry], {
    cwd: dataDir,
    env,
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    windowsHide: true,
  });

  serverProcess.stdout?.on('data', (chunk) => {
    process.stdout.write(`[server] ${chunk}`);
  });
  serverProcess.stderr?.on('data', (chunk) => {
    const text = chunk.toString();
    stderrChunks.push(text);
    if (stderrChunks.length > 20) stderrChunks.shift();
    process.stderr.write(`[server] ${text}`);
  });
  serverProcess.once('exit', (code) => {
    if (!isQuitting && code !== 0) {
      const detail = stderrChunks.join('').trim().slice(-600);
      dialog.showErrorBox(
        'RoutePulse Server Stopped',
        detail || `The local backend exited unexpectedly (code ${code}).`
      );
      app.quit();
    }
  });
}

function stopBackendServer() {
  return new Promise((resolve) => {
    if (!serverProcess || serverProcess.exitCode !== null) {
      resolve();
      return;
    }
    const proc = serverProcess;
    serverProcess = null;
    const forceTimer = setTimeout(() => {
      try {
        proc.kill();
      } catch {
        // already exited
      }
      resolve();
    }, 3500);

    proc.once('exit', () => {
      clearTimeout(forceTimer);
      resolve();
    });

    try {
      if (proc.connected) {
        proc.send('shutdown');
      } else {
        proc.kill();
      }
    } catch {
      try {
        proc.kill();
      } catch {
        clearTimeout(forceTimer);
        resolve();
      }
    }
  });
}

function isSafeExternalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function resolveWindowIcon() {
  const brandingDir = path.join(app.getAppPath(), 'assets', 'branding');
  const preferred = process.platform === 'win32'
    ? path.join(brandingDir, 'routepulse.ico')
    : path.join(brandingDir, 'routepulse-256.png');
  return fs.existsSync(preferred) ? preferred : undefined;
}

function createWindow(url) {
  const icon = resolveWindowIcon();
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: 'RoutePulse',
    backgroundColor: '#0B0F17',
    ...(icon ? { icon } : {}),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
    if (isSafeExternalUrl(targetUrl)) {
      void shell.openExternal(targetUrl);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (targetUrl.startsWith(url)) return;
    event.preventDefault();
    if (isSafeExternalUrl(targetUrl)) {
      void shell.openExternal(targetUrl);
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  void mainWindow.loadURL(url);
}

app.whenReady().then(async () => {
  try {
    const port = await resolvePort(Number(process.env.PORT) || 3000);
    serverUrl = `http://127.0.0.1:${port}`;
    startBackendServer(port);
    await waitForServer(serverUrl);
    createWindow(serverUrl);
  } catch (err) {
    const detail = stderrChunks.join('').trim().slice(-600);
    const message = err instanceof Error ? err.message : String(err);
    dialog.showErrorBox('RoutePulse Failed to Start', detail ? `${message}\n\n${detail}` : message);
    await stopBackendServer();
    app.quit();
  }
});

app.on('before-quit', (event) => {
  if (isQuitting || !serverProcess) return;
  event.preventDefault();
  isQuitting = true;
  void stopBackendServer().finally(() => {
    app.quit();
  });
});

app.on('window-all-closed', () => {
  app.quit();
});
