'use strict';
// 手机遥控：局域网 HTTP 服务。令牌校验 + 白名单命令 + 状态快照缓存。
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const QrEncode = require('./qr-encode');
const { normalize, selectionKey, canSeek } = require('./playback-command-core');
const { positionAt } = require('./playback-clock');
const { preset } = require('./companion-finish');

const ACTIONS = new Set(['toggle', 'next', 'prev', 'volume', 'seek', 'mute']);
const RATE_LIMIT = 180; // 每分钟

function createRemoteControlServer({ configPath, pagePath, onCommand, onPick, loopbackOnly=false }) {
  let server = null;
  let port = 0;
  let enabled = false;
  let restoreRequested = false, starting = null, generation = 0;
  let token = '';
  let snapshot = null;
  let requestTimes = [];
  // Only invalidations travel over the stream. The client always fetches an
  // authorised state again, even if permissions change during a slow response.
  const listeners=new Set();
  function subscribe(res){
    if(listeners.size>=8)return send(res,503,'{"error":"busy"}');
    res.writeHead(200,{
      'Content-Type':'text/event-stream; charset=utf-8',
      'Cache-Control':'no-store, no-transform'
    });
    listeners.add(res);
    const keepAlive=setInterval(()=>{
      if(!res.writableNeedDrain)res.write(': ping\n\n');
    },20000);
    keepAlive.unref?.();
    res.once('close',()=>{clearInterval(keepAlive);listeners.delete(res);});
    res.write('retry: 5000\n: connected\n\n');
  }
  function notify(change){
    for(const res of listeners){
      if(res.destroyed||res.writableEnded)continue;
      const data='data: '+change+'\n\n';
      if(change==='closed')res.end(data);
      else if(res.writableNeedDrain)res.destroy();
      else res.write(data);
    }
    if(change==='closed')listeners.clear();
  }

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
    if(loopbackOnly)return '127.0.0.1';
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
      // Let the OS reserve a free port atomically, including on rapid restarts.
      candidate.listen(0, loopbackOnly?'127.0.0.1':'0.0.0.0', () => {
        if(ticket!==generation){candidate.close();resolve(false);return;}
        port=candidate.address().port;enabled=true;saveConfig();resolve(true);
      });
    }).finally(()=>{starting=null;});
    return starting;
  }
  function stop() {
    generation++;restoreRequested=false;
    enabled = false;
    // A disconnected phone must not regain access if the same port is reused.
    token=crypto.randomBytes(16).toString('hex');
    snapshot=null;requestTimes=[];
    notify('closed');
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
    const assets={
      '/finish-palette.css':['finish-palette.css','text/css; charset=utf-8'],
      '/companion-material.css':['companion-material.css','text/css; charset=utf-8'],
      '/seek-control.js':['seek-control.js','text/javascript; charset=utf-8'],
      '/playback-clock.js':['playback-clock.js','text/javascript; charset=utf-8'],
      '/companion-motion.js':['companion-motion.js','text/javascript; charset=utf-8'],
      '/companion-finish.js':['companion-finish.js','text/javascript; charset=utf-8'],
      '/assets/pulp.png':['assets/pulp.png','image/png'],
      '/assets/alloy.png':['assets/alloy.png','image/png'],
      '/remote-surface.css':['remote-surface.css','text/css; charset=utf-8'],'/companion-ui.css':['companion-ui.css','text/css; charset=utf-8'],'/particle-motes.js':['particle-motes.js','text/javascript; charset=utf-8'],'/window-motion.js':['window-motion.js','text/javascript; charset=utf-8']};
    if(Object.hasOwn(assets,url.pathname)){const [file,type]=assets[url.pathname];try{return send(res,200,fs.readFileSync(require('path').join(require('path').dirname(pagePath),file)),type);}catch{return send(res,404,'missing asset','text/plain');}}
    if (url.pathname === '/' || url.pathname === '/index.html') {
      try { send(res, 200, fs.readFileSync(pagePath), 'text/html; charset=utf-8'); }
      catch { send(res, 500, 'remote page missing'); }
      return;
    }
    if (rateLimited()) return send(res, 429, '{"error":"rate"}');
    if (!enabled || !tokenOk(url.searchParams.get('tk'))) return send(res, 403, '{"error":"forbidden"}');
    if (url.pathname === '/api/events' && req.method === 'GET') return subscribe(res);
    if (url.pathname === '/api/state' && req.method === 'GET') {
      const snap = snapshot&&!snapshot.private ? { ...snapshot, position: positionAt(snapshot) } : snapshot;
      return send(res, 200, JSON.stringify(snap || { empty: true }));
    }
    if (url.pathname === '/api/cmd' && req.method === 'POST') {
      let body = '';
      for await (const chunk of req) { body += chunk; if (body.length > 512) { body = ''; break; } }
      let cmd;
      try { cmd = JSON.parse(body || '{}'); } catch { return send(res, 400, '{"error":"bad json"}'); }
      // Recheck after awaiting the body. Disconnecting or withdrawing permission
      // also invalidates a request already in flight.
      if(!enabled||!tokenOk(url.searchParams.get('tk')))return send(res,403,'{"error":"forbidden"}');
      if(cmd?.action==='pick'){
        if(!onPick||typeof cmd.value!=='string'||!snapshot?.queue?.some(row=>row.key===cmd.value))return send(res,403,'{"error":"forbidden"}');
        if(await onPick(cmd.value)===false)return send(res,503,'{"error":"player unavailable"}');
        return send(res,200,'{"ok":true}');
      }
      if (!ACTIONS.has(cmd?.action)) return send(res, 400, '{"error":"bad action"}');
      const command=normalize(cmd);
      if(!command)return send(res,400,'{"error":"bad value"}');
      if(command.action==='seek'&&!canSeek(command,snapshot))return send(res,409,'{"error":"selection changed"}');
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
      const before=snapshot;
      if (!snap || typeof snap !== 'object') {
        snapshot=null;
        if(before)notify('clear');
        return;
      }
      snapshot = {
        title: String(snap.title ?? '').slice(0, 160),
        artist: String(snap.artist ?? '').slice(0, 120),
        album: String(snap.album ?? '').slice(0, 120),
        playing: snap.playing === true,
        clockRunning: snap.clockRunning === true || (snap.clockRunning === undefined && snap.playing === true),
        rate: Number.isFinite(snap.rate) && snap.rate > 0 ? snap.rate : 1,
        position: Number.isFinite(snap.position) ? snap.position : 0,
        duration: Number.isFinite(snap.duration) ? snap.duration : 0,
        volume: Number.isFinite(snap.volume) ? snap.volume : 0,
        muted: snap.muted === true,
        updatedAt: Date.now(),
      };
      const shared=snap.share;
      if(snap.private===true){
        // No track, duration or previously authorised fields survive this change.
        snapshot={private:true,playing:snapshot.playing,volume:snapshot.volume,muted:snapshot.muted};
        if(!before?.private)notify('clear');
        return;
      }
      if(selectionKey(snap.selection))snapshot.selection=snap.selection;
      snapshot.buffering=snap.buffering===true;
      if(shared?.allowCover===true&&typeof shared.cover==='string'&&shared.cover.length<=180000&&/^data:image\/jpeg;base64,[a-z0-9+/]+=*$/i.test(shared.cover))snapshot.cover=shared.cover;
      if(snap.material!=null)snapshot.palette=preset(snap,Boolean(snapshot.cover));
      if(shared?.allowLyrics===true&&typeof shared.lyric==='string')snapshot.lyric=shared.lyric.slice(0,500);
      if(shared?.allowQueue===true&&Array.isArray(shared.queue)){
        snapshot.queue=shared.queue.filter(row=>row&&typeof row.key==='string'&&/^\d+-\d+$/.test(row.key))
          .map(row=>({key:row.key,title:String(row.title||'').slice(0,160),artist:String(row.artist||'').slice(0,120)}));
      }
      if(!listeners.size)return;
      if(before?.selection!==snapshot.selection||before?.private)notify('clear');
      else if((before?.queue&&!snapshot.queue)||(before?.cover&&!snapshot.cover)||
          (before?.lyric!==undefined&&snapshot.lyric===undefined))notify('revoke');
      else if(before?.queue?.[0]?.key!==snapshot.queue?.[0]?.key||
          !!before?.cover!==!!snapshot.cover||(before?.lyric===undefined&&snapshot.lyric!==undefined))notify('refresh');
    },
    configPath,
    get enabled() { return enabled; },
    get shouldRestore(){return restoreRequested;},
  };
}

module.exports = { createRemoteControlServer };
