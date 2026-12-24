const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

function loadConfig() {
  const defaults = {
    appName: 'Result Sheet 2026-27',
    appUrl: 'https://the-result-desk.vercel.app/',
    supportName: 'Hariom Verma',
    supportPhone: '7089008571',
  };
  try {
    const raw = fs.readFileSync(path.join(__dirname, 'app-config.json'), 'utf8');
    const parsed = JSON.parse(raw);
    return {
      appName: typeof parsed.appName === 'string' && parsed.appName.trim() ? parsed.appName.trim() : defaults.appName,
      appUrl: typeof parsed.appUrl === 'string' && parsed.appUrl.trim() ? parsed.appUrl.trim() : defaults.appUrl,
      supportName: typeof parsed.supportName === 'string' ? parsed.supportName : defaults.supportName,
      supportPhone: typeof parsed.supportPhone === 'string' ? parsed.supportPhone : defaults.supportPhone,
    };
  } catch {
    return defaults;
  }
}

function validateAppUrl(rawUrl) {
  const parsed = new URL(rawUrl);
  const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  if (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && isLocal)) {
    return parsed;
  }
  throw new Error('Desktop appUrl must use https:// (or http://localhost for local testing).');
}

function isSafeExternalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return ['https:', 'http:', 'tel:', 'mailto:'].includes(parsed.protocol);
  } catch {
    return false;
  }
}

function buildOfflineHtml(config, targetUrl) {
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (ch) => {
      switch (ch) {
        case '&':
          return '&amp;';
        case '<':
          return '&lt;';
        case '>':
          return '&gt;';
        case '"':
          return '&quot;';
        default:
          return '&#39;';
      }
    });

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${esc(config.appName)}</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #f1f5f9;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #0f172a;
      padding: 24px;
      box-sizing: border-box;
    }
    .card {
      width: 100%;
      max-width: 420px;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 14px;
      padding: 28px 24px;
      text-align: center;
      box-shadow: 0 10px 28px rgba(15, 23, 42, 0.08);
    }
    h1 {
      margin: 0 0 8px;
      font-size: 18px;
      color: #065f46;
    }
    p {
      margin: 0 0 18px;
      font-size: 13px;
      line-height: 1.5;
      color: #475569;
    }
    button {
      background: #065f46;
      color: #ffffff;
      border: none;
      border-radius: 8px;
      padding: 10px 20px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    button:hover {
      background: #047857;
    }
    .support {
      margin-top: 18px;
      padding-top: 14px;
      border-top: 1px solid #e2e8f0;
      font-size: 12px;
      color: #64748b;
    }
  </style>
</head>
<body>
  <div class="card">
    <h1>Cannot connect to ${esc(config.appName)}</h1>
    <p>Please check your internet connection and click Retry. Your school data is safely stored online.</p>
    <button onclick="location.href='${esc(targetUrl)}'">Retry Connection</button>
    <div class="support">Support: <strong>${esc(config.supportName)}</strong> · ${esc(config.supportPhone)}</div>
  </div>
</body>
</html>`;
}

const config = loadConfig();
const rawStartUrl = process.env.RESULT_SHEET_URL || config.appUrl;
let appOriginUrl;
try {
  appOriginUrl = validateAppUrl(rawStartUrl);
} catch (err) {
  app.whenReady().then(() => {
    dialog.showErrorBox(config.appName, err.message);
    app.quit();
  });
  process.exit(1);
}

let mainWindow = null;

// Ensure only one desktop window runs at a time
const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function buildAppMenu() {
  const template = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Reload',
          accelerator: 'Ctrl+R',
          click: () => mainWindow && mainWindow.reload(),
        },
        {
          label: 'Print Page (A4 / A3)',
          accelerator: 'Ctrl+P',
          click: () => mainWindow && mainWindow.webContents.print(),
        },
        { type: 'separator' },
        {
          label: 'Exit',
          accelerator: 'Alt+F4',
          click: () => app.quit(),
        },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: `Support: ${config.supportName} (${config.supportPhone})`,
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: config.appName,
              message: config.appName,
              detail: `Support Contact: ${config.supportName}\nPhone / WhatsApp: ${config.supportPhone}`,
            });
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createMainWindow() {
  const iconPath = path.join(__dirname, 'assets', 'icon.ico');
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 820,
    minWidth: 960,
    minHeight: 620,
    title: config.appName,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: '#065f46',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  // Identify the native Windows app so the web UI hides install banners
  const currentUa = mainWindow.webContents.getUserAgent();
  mainWindow.webContents.setUserAgent(`${currentUa} ResultSheetDesktop/1.0`);

  mainWindow.once('ready-to-show', () => {
    if (mainWindow) {
      mainWindow.maximize();
      mainWindow.show();
    }
  });

  // Keep same-origin navigation inside the desktop app; open external links safely in OS browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const target = new URL(url);
      if (target.origin === appOriginUrl.origin) {
        return { action: 'allow' };
      }
    } catch {
      // Fall through to safe external check
    }
    if (isSafeExternalUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, navigationUrl) => {
    try {
      const target = new URL(navigationUrl);
      if (target.origin === appOriginUrl.origin) {
        return;
      }
      if (navigationUrl.startsWith('data:text/html')) {
        return;
      }
      event.preventDefault();
      if (isSafeExternalUrl(navigationUrl)) {
        void shell.openExternal(navigationUrl);
      }
    } catch {
      event.preventDefault();
    }
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, _errorDesc, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return;
    if (validatedURL && validatedURL.startsWith('data:')) return;
    const html = buildOfflineHtml(config, appOriginUrl.toString());
    void mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  });

  void mainWindow.loadURL(appOriginUrl.toString());

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.setAppUserModelId('com.resultsheet.app2026');

app.whenReady().then(() => {
  buildAppMenu();
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
