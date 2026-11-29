'use strict';
// 手机遥控：局域网 HTTP 服务。令牌校验 + 白名单命令 + 状态快照缓存。
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const QrEncode = require('./qr-encode');
const { normalize } = require('./playback-command-core');
const { positionAt } = require('./playback-clock');

const ACTIONS = new Set(['toggle', 'next', 'prev', 'volume', 'seek', 'mute']);
const RATE_LIMIT = 180; // 每分钟

function createRemoteControlServer({ configPath, pagePath, onCommand }) {
  let server = null;
  let port = 0;
  let enabled = false;
  let restoreRequested = false, starting = null, generation = 0;
  let token = '';
  let snapshot = null;
  let requestTimes = [];

  function loadConfig() {
    try {
      const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      if (typeof raw?.token === 'string' && /^[0-9a-f]{16,64}$/.test(raw.token)) token = raw.token;
      restoreRequested = raw?.enabled === true;
    } catch {}
    if (!token) token = crypto.randomBytes(16).toString('hex');
  }
  function saveConfig() {
    try { fs.writeFileSync(configPath, JSON.stringify({ token, enabled, port })); } catch {}
  }
  loadConfig();

  function lanAddress() {
    for (const list of Object.values(os.networkInterfaces())) {
      for (const item of list || []) {
        if (item.family === 'IPv4' && !item.internal) return item.address;
      }
    }
    return '127.0.0.1';
  }
  function shareUrl() { return `http://${lanAddress()}:${port}/#tk=${token}`; }
  function qr() { return QrEncode.qrSvg(shareUrl(), 4, 'currentColor', 'transparent'); }

  function tokenOk(candidate) {
    if (typeof candidate !== 'string') return false;
    const a = Buffer.from(candidate);
    const b = Buffer.from(token);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  function rateLimited() {
    const now = Date.now();
    requestTimes = requestTimes.filter((t) => now - t < 60000);
    requestTimes.push(now);
    return requestTimes.length > RATE_LIMIT;
  }

  function status() {
    return { enabled, port, url: enabled ? shareUrl() : '', qr: enabled ? qr() : '' };
  }

  function start() {
    if (starting) return starting;
    if (server?.listening) return Promise.resolve(true);
    restoreRequested=false;
    const ticket=++generation;
    const candidate = http.createServer((req, res) => {
      void handle(req, res).catch(()=>{if(!res.headersSent)res.statusCode=500;res.end();});
    });
    server=candidate;
    starting=new Promise((resolve) => {
      candidate.once('error', () => { if(server===candidate){server=null;enabled=false;port=0;}resolve(false); });
      candidate.listen(crypto.randomInt(40000,58000), '0.0.0.0', () => {
        if(ticket!==generation){candidate.close();resolve(false);return;}
        port=candidate.address().port;enabled=true;saveConfig();resolve(true);
      });
    }).finally(()=>{starting=null;});
    return starting;
  }
  function stop() {
    generation++;restoreRequested=false;
    enabled = false;
    saveConfig();
    return new Promise((resolve) => {
      if (!server) return resolve();
      server.close(() => resolve());
      server = null;
      port = 0;
    });
  }

  function send(res, code, body, type = 'application/json; charset=utf-8') {
    res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    res.end(body);
  }
  async function handle(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const assets={'/companion-ui.css':['companion-ui.css','text/css; charset=utf-8'],'/particle-motes.js':['particle-motes.js','text/javascript; charset=utf-8'],'/window-motion.js':['window-motion.js','text/javascript; charset=utf-8'],'/playback-clock.js':['playback-clock.js','text/javascript; charset=utf-8']};
    if(Object.hasOwn(assets,url.pathname)){const [file,type]=assets[url.pathname];try{return send(res,200,fs.readFileSync(require('path').join(require('path').dirname(pagePath),file)),type);}catch{return send(res,404,'missing asset','text/plain');}}
    if (url.pathname === '/' || url.pathname === '/index.html') {
      try { send(res, 200, fs.readFileSync(pagePath), 'text/html; charset=utf-8'); }
      catch { send(res, 500, 'remote page missing'); }
      return;
    }
    if (rateLimited()) return send(res, 429, '{"error":"rate"}');
    if (!tokenOk(url.searchParams.get('tk'))) return send(res, 403, '{"error":"forbidden"}');
    if (url.pathname === '/api/state' && req.method === 'GET') {
      // Position is already this server's projection. Clients advance it with a monotonic clock.
      const now = Date.now();
      const snap = snapshot ? { ...snapshot, position: positionAt(snapshot, now), updatedAt: now } : null;
      return send(res, 200, JSON.stringify(snap || { empty: true }));
    }
    if (url.pathname === '/api/cmd' && req.method === 'POST') {
      let body = '';
      for await (const chunk of req) { body += chunk; if (body.length > 512) { body = ''; break; } }
      let cmd;
      try { cmd = JSON.parse(body || '{}'); } catch { return send(res, 400, '{"error":"bad json"}'); }
      if (!ACTIONS.has(cmd?.action)) return send(res, 400, '{"error":"bad action"}');
      const command=normalize(cmd);
      if(!command)return send(res,400,'{"error":"bad value"}');
      if(await onCommand(command)===false)return send(res,503,'{"error":"player unavailable"}');
      return send(res, 200, '{"ok":true}');
    }
    send(res, 404, '{"error":"not found"}');
  }

  return {
    status,
    ready:()=>starting||Promise.resolve(true),
    start,
    stop,
    setSnapshot(snap) {
      if (!snap || typeof snap !== 'object') return;
      snapshot = {
        title: String(snap.title ?? '').slice(0, 160),
        artist: String(snap.artist ?? '').slice(0, 120),
        album: String(snap.album ?? '').slice(0, 120),
        lyric: String(snap.lyric ?? '').slice(0, 400),
        precisionLabel: String(snap.precisionLabel ?? '').slice(0, 32),
        playing: snap.playing === true,
        clockRunning: snap.clockRunning === true || (snap.clockRunning === undefined && snap.playing === true),
        rate: Number.isFinite(snap.rate) && snap.rate > 0 ? snap.rate : 1,
        position: Number.isFinite(snap.position) ? snap.position : 0,
        duration: Number.isFinite(snap.duration) ? snap.duration : 0,
        volume: Number.isFinite(snap.volume) ? snap.volume : 0,
        muted: snap.muted === true,
        updatedAt: Date.now(),
      };
    },
    configPath,
    get enabled() { return enabled; },
    get shouldRestore(){return restoreRequested;},
  };
}

module.exports = { createRemoteControlServer };
