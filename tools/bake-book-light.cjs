// Regenerate from the project root with node_modules/electron/dist/electron.exe tools/bake-book-light.cjs
// Pre-render the fixed binding colours with the app's own CSS engine.
// The grain, movable light, silhouette, individual sheets and live ink stay separate.
'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const output = path.join(root, 'src', 'assets', 'binding');
const profile = path.join(root, 'work', 'binding-probe');
fs.mkdirSync(profile, { recursive: true });
app.setPath('userData', profile);
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.commandLine.appendSwitch('mute-audio');

const stock = 'linear-gradient(158deg,transparent 32%,#8d683813 68%,#8e693629)';
const edges = (colour) =>
  'linear-gradient(90deg,' +
  colour +
  ',transparent 1.5%,#6d4c2423 34%,#fff3ca1c 58%,#79553033 80%,#36210f95 94%,#25190e 100%),linear-gradient(0deg,#48331815,transparent 4%)';
const sheets = [
  [
    'left',
    384,
    256,
    [
      'linear-gradient(90deg,#654c2e3d,#fff8ca45 1%,transparent 5%,transparent 61%,#8d694216 77%,#78532b2b 87%,#68472a56 94%,#563b247f 97%,#38210fab 99.35%,#1b120ccc 100%)',
      stock,
      'radial-gradient(ellipse 88% 87% at 24% 13%,#fff8eeb0,transparent 84%)',
      'linear-gradient(105deg,#f5ebd0,#f4ecd7 45%,#f2e7cf)',
    ],
  ],
  [
    'right',
    384,
    256,
    [
      'linear-gradient(90deg,#533a2475,#a47c4638 .6%,transparent 5%,transparent 53%,#fffbdb52 74%,#fffeeb6b 81%,#e4c28b12 88%,#865e343b 94%,#69462269 97.8%,#49351ea1 99.4%,#2a190fc4)',
      stock,
      'radial-gradient(ellipse 74% 93% at 83% 12%,#fff5d9a6,transparent 86%)',
      'linear-gradient(71deg,#e6d9bd,#f2e9d1 48%,#f6ecd5)',
    ],
  ],
  ['left-edge', 256, 32, [edges('#735735')]],
  ['right-edge', 256, 32, [edges('#573d27')]],
  [
    'cloth',
    768,
    192,
    [
      'repeating-linear-gradient(94deg,#d7d1a21c 0 1px,transparent 1px 3px)',
      'repeating-linear-gradient(3deg,#030e1036 0 1px,transparent 1px 2px)',
      'linear-gradient(90deg,transparent 45%,#17251c 48.3%,#84774c 48.6%,#1c251e 48.8%,#071413 50%,#263629 51.8%,#817958 52%,transparent 52.5%)',
      'linear-gradient(122deg,#52654e,#343f2d 45%,#263c32 78%,#263c34)',
    ],
  ],
  [
    'binding',
    512,
    66,
    [
      'linear-gradient(90deg,#432f1c 0%,#77543350 4%,#6e482559 41%,#291c13eb 50%,#5d3c1c75 59%,#57351978 97%,#372215)',
      'repeating-linear-gradient(0deg,#927450 0 1px,#cbb392 1px 2px,#b59d79 2px 2.7px,#e5d2aa 2.7px 4px,#b59b74 4px 5.5px)',
    ],
  ],
];

app
  .whenReady()
  .then(async () => {
    const width = 1024;
    const height = 512;
    const win = new BrowserWindow({
      show: false,
      frame: false,
      width,
      height,
      useContentSize: true,
      transparent: true,
      backgroundColor: '#00000000',
      webPreferences: { offscreen: true, backgroundThrottling: false, sandbox: true },
    });
    try {
      const files = [];
      for (const [name, w, h, paint] of sheets) {
        const doc =
          '<!doctype html><style>body{margin:0;overflow:hidden}</style>' +
          '<div style="width:' +
          w +
          'px;height:' +
          h +
          'px;background:' +
          paint.join(',') +
          '"></div>';
        await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(doc));
        await win.webContents.executeJavaScript(
          'new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))'
        );
        const piece = await win.webContents.capturePage({ x: 0, y: 0, width: w, height: h });
        assert.deepEqual(piece.getSize(), { width: w, height: h });
        const pixels = piece.toBitmap();
        assert.equal(pixels.length, w * h * 4);
        const middle = ((h / 2) * w + w / 2) * 4;
        if (name.endsWith('-edge')) assert.ok(pixels[middle + 3] < 100 && pixels[3] > 200);
        else assert.equal(pixels[middle + 3], 255);
        files.push([name + '.png', piece.toPNG()]);
      }
      fs.mkdirSync(output, { recursive: true });
      for (const [name, bytes] of files) {
        fs.writeFileSync(path.join(output, name), bytes);
        console.log(name, bytes.length);
      }
    } finally {
      win.destroy();
    }
  })
  .then(
    () => app.exit(),
    (error) => {
      console.error(error);
      app.exit(1);
    }
  );
