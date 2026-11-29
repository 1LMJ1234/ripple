const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-renderer-backgrounding');

const projectRoot = path.resolve(__dirname, '..', '..');
const outputPath = path.resolve(process.argv[2] || path.join(
  projectRoot,
  'dist',
  'Ripple-3.4.0-Intro-Vertical-1080p.mp4'
));

let window;

ipcMain.on('promo:progress', (_event, payload) => {
  const progress = Math.max(0, Math.min(100, Number(payload) || 0));
  process.stdout.write(`PROMO_PROGRESS=${progress.toFixed(0)}%\n`);
});

ipcMain.handle('promo:save', async (_event, arrayBuffer, metadata) => {
  await fs.promises.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.promises.writeFile(outputPath, Buffer.from(arrayBuffer));
  const stat = await fs.promises.stat(outputPath);
  process.stdout.write(`PROMO_SAVED=${outputPath}\n`);
  process.stdout.write(`PROMO_BYTES=${stat.size}\n`);
  process.stdout.write(`PROMO_META=${JSON.stringify(metadata || {})}\n`);
  setTimeout(() => app.quit(), 450);
  return { ok: true, path: outputPath, bytes: stat.size };
});

ipcMain.on('promo:error', (_event, message) => {
  process.stderr.write(`PROMO_ERROR=${String(message || 'Unknown error')}\n`);
  app.exit(1);
});

app.whenReady().then(() => {
  window = new BrowserWindow({
    width: 540,
    height: 960,
    show: false,
    backgroundColor: '#03050b',
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      backgroundThrottling: false
    }
  });
  window.loadFile(path.join(__dirname, 'promo.html'));
  window.webContents.on('console-message', (_event, _level, message) => {
    if (message.startsWith('PROMO_')) process.stdout.write(`${message}\n`);
  });
});

setTimeout(() => {
  process.stderr.write('PROMO_ERROR=Timed out while rendering\n');
  app.exit(1);
}, 120000).unref();

