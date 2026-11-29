const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const projectRoot = path.resolve(__dirname, '..', '..');
const videoPath = path.resolve(process.argv[2] || path.join(projectRoot, 'dist', 'Ripple-3.4.0-Intro-Vertical-1080p.mp4'));
const outputDirectory = path.join(projectRoot, 'dist', 'promo-video-qa');

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

app.whenReady().then(async () => {
  await fs.promises.mkdir(outputDirectory, { recursive: true });
  const window = new BrowserWindow({
    width: 1080,
    height: 1920,
    show: false,
    backgroundColor: '#000000',
    webPreferences: { backgroundThrottling: false }
  });
  const videoUrl = pathToFileURL(videoPath).href;
  await window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(`
    <!doctype html><meta charset="utf-8">
    <style>*{box-sizing:border-box}html,body{width:100%;height:100%;margin:0;background:#000;overflow:hidden}video{width:100%;height:100%;object-fit:contain}</style>
    <video id="video" src="${videoUrl}" playsinline></video>
  `)}`);
  const metadata = await window.webContents.executeJavaScript(`new Promise((resolve, reject) => {
    const video = document.querySelector('#video');
    const done = () => resolve({ width: video.videoWidth, height: video.videoHeight, duration: video.duration });
    if (video.readyState >= 1) done();
    else { video.addEventListener('loadedmetadata', done, { once: true }); video.addEventListener('error', () => reject(video.error?.message || 'video error'), { once: true }); }
  })`);
  const checkpoints = [.8, 3.35, 5.55, 7.45, 9.9, 13.05, 16.2, 19.35];
  for (let index = 0; index < checkpoints.length; index += 1) {
    const time = Math.min(checkpoints[index], Math.max(0, metadata.duration - .1));
    await window.webContents.executeJavaScript(`new Promise((resolve) => {
      const video = document.querySelector('#video');
      const done = () => { video.pause(); requestAnimationFrame(() => requestAnimationFrame(resolve)); };
      video.addEventListener('seeked', done, { once: true });
      video.currentTime = ${JSON.stringify(time)};
    })`);
    const image = await window.webContents.capturePage();
    await fs.promises.writeFile(path.join(outputDirectory, `frame-${String(index + 1).padStart(2, '0')}-${time.toFixed(2)}s.png`), image.toPNG());
  }
  const audioTracks = await window.webContents.executeJavaScript(`(() => {
    const video = document.querySelector('#video');
    try { return video.captureStream().getAudioTracks().length; } catch { return -1; }
  })()`);
  const report = { ...metadata, audioTracks, checkpoints };
  await fs.promises.writeFile(path.join(outputDirectory, 'report.json'), JSON.stringify(report, null, 2));
  process.stdout.write(`PROMO_QA=${JSON.stringify(report)}\n`);
  app.quit();
});

