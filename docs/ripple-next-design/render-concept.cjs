// Render the original design SVG; this does not launch or modify Ripple.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ripple-design-preview-'));
app.setPath('userData', profile);
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('force-device-scale-factor', '1');

app.whenReady().then(async () => {
  const window = new BrowserWindow({
    width: 900, height: 700, frame: false, show: false,
    webPreferences: { offscreen: true, contextIsolation: true, nodeIntegration: false }
  });
  await window.loadURL('data:text/html,<html><body></body></html>');
  const svg = fs.readFileSync(path.join(__dirname, '四模式布局概念.svg'), 'utf8');
  const source = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
  const png = await window.webContents.executeJavaScript(`(async () => {
    const picture = new Image();
    picture.src = ${JSON.stringify(source)};
    await picture.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 1800; canvas.height = 1390;
    canvas.getContext('2d').drawImage(picture, 0, 0);
    return canvas.toDataURL('image/png').split(',')[1];
  })()`);
  const output = path.join(__dirname, '四模式布局概念.png');
  fs.writeFileSync(output, Buffer.from(png, 'base64'));
  console.log(JSON.stringify({ output, size: { width: 1800, height: 1390 } }));
  window.destroy();
  app.quit();
}).catch(error => {
  console.error(error);
  app.exit(1);
});
