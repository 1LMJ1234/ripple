'use strict';
const fs = require('node:fs'),
  path = require('node:path'),
  net = require('node:net'),
  { spawn } = require('node:child_process');
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function attach(port, part, out) {
  let page;
  for (let i = 0; i < 80; i++) {
    try {
      const pages = await (
        await fetch('http://127.0.0.1:' + port + '/json/list', { signal: AbortSignal.timeout(1000) })
      ).json();
      page = pages.find((p) => p.type === 'page' && p.url.includes(part));
      if (!page && i % 20 === 0)
        console.log(
          'inspect',
          pages.map((p) => [p.type, p.url.split(':')[0]])
        );
    } catch {}
    if (page) break;
    await pause(150);
  }
  if (!page) throw Error('Missing QA window');
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((yes, no) => {
    socket.onopen = yes;
    socket.onerror = no;
  });
  const pending = new Map(),
    errors = [];
  let seq = 0;
  const call = (method, params = {}) =>
    new Promise((yes, no) => {
      if (socket.readyState !== WebSocket.OPEN) return no(Error('QA window already closed'));
      const id = ++seq;
      pending.set(id, { yes, no });
      socket.send(JSON.stringify({ id, method, params }));
    });
  socket.onmessage = (e) => {
    const m = JSON.parse(e.data),
      req = pending.get(m.id);
    if (m.method === 'Runtime.exceptionThrown')
      errors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0] || 'error');
    if (req) {
      pending.delete(m.id);
      if (m.error) req.no(new Error(m.error.message));
      else req.yes(m.result);
    }
  };
  socket.onclose = () => {
    for (const r of pending.values()) r.no(Error('QA window closed'));
    pending.clear();
  };
  await call('Runtime.enable');
  const evaluate = async (expression) => {
    const r = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails)
      throw new Error(r.exceptionDetails.exception?.description?.split('\n')[0] || r.exceptionDetails.text);
    return r.result.value;
  };
  for (let i = 0; i < 80; i++) {
    if (await evaluate('document.readyState==="complete"')) break;
    await pause(100);
  }
  const snap = async (name, ms = 400) => {
    await pause(ms);
    const { data } = await call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(data, 'base64'));
    console.log('saved', name);
  };
  const rect = (sel) =>
    evaluate(
      '(' +
        function (s) {
          const el = document.querySelector(s);
          if (!el) throw Error('missing target ' + s);
          el.scrollIntoView({ block: 'nearest' });
          const r = el.getBoundingClientRect();
          return { x: r.x, y: r.y, w: r.width, h: r.height };
        } +
        ')(' +
        JSON.stringify(sel) +
        ')'
    );
  const point = (type, x, y, button = 'left') =>
    call('Input.dispatchMouseEvent', {
      type,
      x,
      y,
      button,
      buttons: type === 'mousePressed' || (type === 'mouseMoved' && button === 'left') ? 1 : 0,
      clickCount: 1,
    });
  const at = async (s, type, f = 0.5) => {
    const b = await rect(s);
    if (!b.w || !b.h) throw Error('hidden ' + s);
    await point(type, b.x + b.w * f, b.y + b.h / 2);
    await pause(60);
  };
  const click = async (s, hold = 320) => {
    await at(s, 'mousePressed');
    await at(s, 'mouseReleased');
    await pause(hold);
  };
  const over = async (s) => {
    const b = await rect(s);
    await point('mouseMoved', b.x + b.w / 2, b.y + b.h / 2, 'none');
    await pause(350);
  };
  return { call, e: evaluate, click, rect, snap, at, over, errors, close: () => socket.close() };
}
async function phone(url, out) {
  if (new URL(url).hostname !== '127.0.0.1') throw Error('Local-only');
  const sock = net.createServer();
  await new Promise((r) => sock.listen(0, '127.0.0.1', r));
  const port = sock.address().port;
  await new Promise((r) => sock.close(r));
  const root = path.resolve(__dirname, '../..');
  const stop = path.join(out, 'phone-stop-' + port + '-' + Date.now());
  const child = spawn(
    path.join(root, 'node_modules/electron/dist/electron.exe'),
    [
      path.join(__dirname, 'phone.cjs'),
      '--mute-audio',
      '--remote-debugging-port=' + port,
      '--user-data-dir=' + path.join(out, 'handset'),
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
    ],
    {
      cwd: root,
      windowsHide: true,
      env: { ...process.env, RIPPLE_TEST_PHONE: url, RIPPLE_PHONE_STOP: stop },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
  for (const s of [child.stdout, child.stderr])
    s.on('data', (b) =>
      console.log(
        b
          .toString()
          .replaceAll(/(?:tk=)?[0-9a-f]{10,}/gi, '…')
          .slice(0, 145)
      )
    );
  child.on('exit', (code) => console.log('helper exit', code));
  const finish = () => fs.writeFileSync(stop, 'close');
  try {
    const p = await attach(port, 'http://127.0.0.1:', out);
    await p.call('Emulation.setDeviceMetricsOverride', {
      width: 393,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    return {
      ...p,
      close() {
        p.close();
        finish();
      },
    };
  } catch (err) {
    finish();
    throw err;
  }
}
module.exports = { attach, phone };
