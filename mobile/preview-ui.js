const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const output = path.join(__dirname, 'preview');
const tracks = Array.from({ length: 12 }, (_, index) => ({
  id: String(index + 1), uri: `sample://${index + 1}`, albumId: 0,
  title: ['午夜回声', '雨停之前', 'Blue Hour', '无人知晓的海', '月光失重', 'Neon Memory'][index % 6],
  artist: ['Ripple Radio', '林深', 'Aurora Lane'][index % 3], album: 'Mobile Sessions',
  duration: 188000 + index * 7000
}));

async function capture(window, name) {
  await new Promise(resolve => setTimeout(resolve, 700));
  await window.webContents.capturePage();
  await new Promise(resolve => setTimeout(resolve, 180));
  const image = await window.webContents.capturePage();
  fs.writeFileSync(path.join(output, name), image.toPNG());
}

app.whenReady().then(async () => {
  fs.mkdirSync(output, { recursive: true });
  const window = new BrowserWindow({ width: 390, height: 844, show: false, backgroundColor: '#080910', webPreferences: { contextIsolation: true, backgroundThrottling: false } });
  await window.loadFile(path.join(__dirname, 'app/src/main/assets/mobile/index.html'));
  await window.webContents.executeJavaScript(`document.body.classList.add('reduce-motion')`);
  await window.webContents.executeJavaScript(`RippleMobile.receiveLibrary(${JSON.stringify(tracks)})`);
  await capture(window, 'phone-home.png');
  await window.webContents.executeJavaScript(`document.querySelector('[data-go="library"]').click()`);
  await window.webContents.executeJavaScript(`window.scrollTo(0,0)`);
  await capture(window, 'phone-library.png');
  await window.webContents.executeJavaScript(`document.querySelector('.track .track-info').click()`);
  await window.webContents.executeJavaScript(`window.scrollTo(0,0)`);
  await capture(window, 'phone-player.png');
  await window.webContents.executeJavaScript(`document.querySelector('.bottom-nav [data-go="scenes"]').click();window.scrollTo(0,0)`);
  await capture(window, 'phone-scenes.png');
  await window.webContents.executeJavaScript(`document.querySelector('.bottom-nav [data-go="settings"]').click();window.scrollTo(0,0)`);
  await capture(window, 'phone-settings.png');
  window.setSize(820, 1180);
  await window.webContents.executeJavaScript(`document.querySelector('[data-go="home"]').click()`);
  await window.webContents.executeJavaScript(`window.scrollTo(0,0)`);
  await capture(window, 'tablet-home.png');
  await window.webContents.executeJavaScript(`document.querySelector('[data-go="player"]').click();window.scrollTo(0,0)`);
  await capture(window, 'tablet-player.png');
  window.setSize(844, 390);
  await window.webContents.executeJavaScript(`window.dispatchEvent(new Event('resize'));window.scrollTo(0,0)`);
  await capture(window, 'landscape-player.png');
  window.destroy();
  app.quit();
});
