const { contextBridge } = require('electron');

// Minimal safe preload bridge — no Node APIs are exposed to remote pages.
contextBridge.exposeInMainWorld('__RESULT_SHEET_DESKTOP__', {
  isDesktopApp: true,
  platform: process.platform,
});
