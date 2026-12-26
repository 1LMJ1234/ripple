'use strict';
const path = require('node:path'),
  fs = require('node:fs');
module.exports = async function film({
  call,
  socket,
  out,
  name = 'film',
  maxWidth = 1500,
  maxHeight = 940,
  quality = 91,
}) {
  const dir = path.resolve(out, name);
  fs.mkdirSync(dir, { recursive: true });
  const frames = [],
    marks = [],
    writes = new Set(),
    ws = socket();
  const wall = () => performance.timeOrigin + performance.now();
  const handle = (event) => {
    const { method, params } = JSON.parse(event.data);
    if (method !== 'Page.screencastFrame') return;
    const { sessionId, data, metadata } = params;
    call('Page.screencastFrameAck', { sessionId }).catch(() => {});
    const file = 'frame-' + String(frames.length).padStart(5, '0') + '.jpg';
    frames.push({ time: metadata.timestamp * 1e3 || wall(), received: wall(), file });
    const w = fs.promises.writeFile(path.join(dir, file), Buffer.from(data, 'base64'));
    writes.add(w);
    w.then(() => writes.delete(w));
  };
  ws.addEventListener('message', handle);
  await call('Page.startScreencast', { format: 'jpeg', maxWidth, maxHeight, quality, everyNthFrame: 1 });
  const mark = (tag, details) => marks.push({ tag, at: wall(), details });
  const stop = async () => {
    await call('Page.stopScreencast');
    ws.removeEventListener('message', handle);
    await Promise.all([...writes]);
    const capture = { frames, marks, end: wall() };
    fs.writeFileSync(path.join(dir, 'capture.json'), JSON.stringify(capture, null, 1));
    console.log('Recorded', frames.length, frames.length ? Math.ceil(frames.at(-1).time - frames[0].time) : 0);
    return capture;
  };
  return { mark, stop, frames };
};
