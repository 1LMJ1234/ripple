'use strict';
const { app, BrowserWindow, session } = require('electron');
process.on('uncaughtException', (err) => {
  console.error('helper error', err.message);
  app.exit(1);
});
process.on('unhandledRejection', (err) => {
  console.error('helper promise', err?.message);
  app.exit(1);
});
const url = new URL(process.env.RIPPLE_TEST_PHONE);
if (url.hostname !== '127.0.0.1' || url.protocol !== 'http:') throw new Error('Local QA only');
delete process.env.RIPPLE_TEST_PHONE;
let window;
setInterval(() => {
  if (require('fs').existsSync(process.env.RIPPLE_PHONE_STOP)) app.quit();
}, 250);
setTimeout(() => app.quit(), 150000);
app.whenReady().then(() => {
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['*://*/*'] }, (info, cb) =>
    cb({ cancel: new URL(info.url).origin !== url.origin })
  );
  window = new BrowserWindow({
    width: 412,
    height: 850,
    frame: false,
    show: false,
    skipTaskbar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  window.setOpacity(0);
  window.setIgnoreMouseEvents(true);
  window.webContents.on('did-fail-load', (_, code, description) =>
    console.log('load failed', code, description)
  );
  window.webContents.on('did-finish-load', () => console.log('loaded phone'));
  window.loadURL(url.href);
  window.once('ready-to-show', () => window.showInactive());
});
