(() => {
  'use strict';
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const native = window.Mobile || null;
  const state = { tracks: [], view: [], filter: 'tracks', current: null, playback: {}, lyrics: [], plainLyrics: [], lyricCandidates: [], covers: new Map(), coverPending: new Set(), shuffle: false, playMode: storeValue('playMode','list'), immersive: false, lyricStatus: 'idle', scene: storeValue('scene','cyber'), particle: storeValue('particle','mist'), selectedTrack: null };
  const store = {
    get(k, fallback) { try { const v = localStorage.getItem(k); return v == null ? fallback : JSON.parse(v); } catch (_) { return fallback; } },
    set(k, v) { localStorage.setItem(k, JSON.stringify(v)); }
  };
  function storeValue(key, fallback) { try { const value = localStorage.getItem(key); return value ? JSON.parse(value) : fallback; } catch (_) { return fallback; } }
  let favorites = new Set(store.get('favorites', []));
  let playlists = store.get('playlists', { '驾驶模式': [], '深夜收藏': [], '学习专注': [] });
  let toastTimer, seekDragging = false, touchX = 0, touchY = 0, coverPressTimer = 0;

  function bridge(name, ...args) { try { return native && typeof native[name] === 'function' ? native[name](...args) : null; } catch (_) { return null; } }
  function haptic(n = 14) { bridge('haptic', n); }
  function toast(message) { const el = $('#toast'); el.textContent = message; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 1800); }
  function fmt(ms = 0) { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
  function esc(s = '') { const d = document.createElement('div'); d.textContent = s; return d.innerHTML; }
  function trackKey(t) { return String(t.id || t.uri); }
  function initials(text = 'R') { return text.trim().slice(0, 1).toUpperCase() || 'R'; }

  function go(id) {
    if (!document.getElementById(id)) return;
    document.body.dataset.page = id;
    $$('.page').forEach(p => p.classList.toggle('active', p.id === id));
    $$('[data-go]').forEach(b => b.classList.toggle('active', b.dataset.go === id));
    window.scrollTo({ top: 0, behavior: 'instant' });
    if (id === 'library') renderLibrary();
    if (id === 'scenes') setTimeout(()=>window.dispatchEvent(new Event('resize')),40);
    haptic(8);
  }

  function receiveLibrary(rows) {
    state.tracks = Array.isArray(rows) ? rows : [];
    $('#libraryCount').textContent = `${state.tracks.length} 首本地歌曲`;
    $('#emptyState').classList.toggle('hidden', state.tracks.length > 0);
    renderRecent(); renderLibrary();
  }

  function renderRecent() { $('#recentList').innerHTML = state.tracks.slice(0, 6).map((t, i) => trackHtml(t, i, 'recent')).join(''); hydrateCovers($('#recentList')); }
  function currentFiltered() {
    const q = $('#searchInput').value.trim().toLowerCase();
    let rows = state.tracks.filter(t => !q || `${t.title} ${t.artist} ${t.album}`.toLowerCase().includes(q));
    if (state.filter === 'favorites') rows = rows.filter(t => favorites.has(trackKey(t)));
    return rows;
  }
  function renderLibrary() {
    const list = $('#libraryList');
    if (state.filter === 'playlists') {
      const cards = Object.entries(playlists).map(([name, ids]) => `<button class="playlist-card" data-playlist="${esc(name)}"><span class="playlist-icon">♫</span><div><strong>${esc(name)}</strong><small>${ids.length} 首歌曲 · 保存在本机</small></div><i>›</i></button>`).join('');
      list.innerHTML = `<button class="playlist-card" data-create-playlist><span class="playlist-icon">＋</span><div><strong>新建歌单</strong><small>整理属于你的声音空间</small></div></button>${cards}`;
      $('#resultCount').textContent = `${Object.keys(playlists).length} 个歌单`; state.view = []; return;
    }
    if (state.filter === 'artists') {
      const artists = new Map(); currentFiltered().forEach(t => { const a = t.artist || '未知歌手'; if (!artists.has(a)) artists.set(a, []); artists.get(a).push(t); });
      state.view = [...artists.values()].flat();
      list.innerHTML = [...artists.entries()].map(([name, rows]) => `<button class="artist-card" data-artist="${esc(name)}"><span class="artist-avatar">${esc(initials(name))}</span><div><strong>${esc(name)}</strong><small>${rows.length} 首歌曲</small></div><i>›</i></button>`).join('');
      $('#resultCount').textContent = `${artists.size} 位歌手`; return;
    }
    state.view = currentFiltered();
    list.innerHTML = state.view.map((t, i) => trackHtml(t, i, 'library')).join('');
    $('#resultCount').textContent = `${state.view.length} 首`; hydrateCovers(list);
  }
  function trackHtml(t, index, source) {
    return `<div class="track" data-index="${index}" data-source="${source}"><div class="track-art" data-track-key="${esc(trackKey(t))}">${esc(initials(t.title))}</div><button class="track-info"><strong>${esc(t.title)}</strong><span>${esc(t.artist)} · ${fmt(t.duration)}</span></button><button class="track-more" data-track-menu="${esc(trackKey(t))}">${favorites.has(trackKey(t)) ? '♥' : '···'}</button></div>`;
  }
  function hydrateCovers(root) {
    const load = el => { const track=state.tracks.find(t=>trackKey(t)===el.dataset.trackKey);if(!track)return;const key=trackKey(track),data=state.covers.get(key);if(data){el.style.backgroundImage=`url(${data})`;return;}if(!state.coverPending.has(key)){state.coverPending.add(key);bridge('requestCover',JSON.stringify(track));} };
    if (!('IntersectionObserver' in window)) { $$('.track-art[data-track-key]',root).slice(0,20).forEach(load); return; }
    const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{if(entry.isIntersecting){load(entry.target);observer.unobserve(entry.target);}}),{rootMargin:'160px'});
    $$('.track-art[data-track-key]',root).forEach(el=>observer.observe(el));
  }
  function playQueue(rows, index) {
    if (!rows.length) return toast('曲库里还没有可播放的歌曲');
    state.view = rows;
    bridge('play', JSON.stringify(rows), Math.max(0, index));
    setCurrent(rows[Math.max(0, index)]); go('player');
  }
  function setCurrent(track) {
    if (!track) return; state.current = track;
    $('#playerTitle').textContent = track.title; $('#playerArtist').textContent = track.artist;
    $('#miniTitle').textContent = track.title; $('#miniArtist').textContent = track.artist;
    $('#miniPlayer').classList.remove('hidden');
    $('#favoriteBtn').classList.toggle('on', favorites.has(trackKey(track))); $('#favoriteBtn').textContent = favorites.has(trackKey(track)) ? '♥' : '♡';
    const key=trackKey(track),cover = state.covers.get(key) || '';
    if(!cover&&!state.coverPending.has(key)){state.coverPending.add(key);bridge('requestCover',JSON.stringify(track));}
    $('#cover').style.backgroundImage = cover ? `url(${cover})` : ''; $('#cover span').style.opacity = cover ? 0 : 1;
    $('#playerBackdrop').style.backgroundImage = cover ? `url(${cover})` : '';
    $('#miniCover').style.backgroundImage = cover ? `url(${cover})` : ''; $('#miniCover').textContent = cover ? '' : initials(track.title);
    loadLyrics(track);
  }
  function toggleFavorite(track = state.current) {
    if (!track) return; const key = trackKey(track);
    favorites.has(key) ? favorites.delete(key) : favorites.add(key); store.set('favorites', [...favorites]);
    setCurrent(track); renderLibrary(); toast(favorites.has(key) ? '已加入我喜欢' : '已取消喜欢'); haptic(18);
  }

  function onPlaybackState(s) {
    if (!s) return; state.playback = s;
    if (s.count && !state.view.length) { try { const restored=JSON.parse(bridge('sessionQueue')||'[]');if(restored.length)state.view=restored; } catch (_) { } }
    if (s.track && (!state.current || trackKey(s.track) !== trackKey(state.current))) setCurrent(s.track);
    const playing = !!s.playing; $('#playBtn').textContent = playing ? 'Ⅱ' : '▶'; $('#miniPlay').textContent = playing ? 'Ⅱ' : '▶';
    $('#queuePosition').textContent = s.count ? `${Number(s.index) + 1} / ${s.count}` : '播放队列';
    if (!seekDragging) $('#progress').value = s.duration ? Math.round(s.position / s.duration * 1000) : 0;
    $('#currentTime').textContent = fmt(s.position); $('#duration').textContent = fmt(s.duration);
    $('#eqName').textContent = ({flat:'平直',bass:'低频',vocal:'人声',detail:'明亮',warm:'温暖',pop:'流行',rock:'摇滚',electronic:'电子',classical:'古典',jazz:'爵士',night:'深夜',custom:'自定义'})[s.eq] || '平直';
    state.shuffle=!!s.shuffle; state.playMode=state.shuffle?'shuffle':(s.repeatMode||state.playMode||'list'); updatePlayMode(false);
    syncLyrics(s.position || 0);
  }
  function parseLyrics(raw) {
    const lines = []; String(raw || '').split(/\r?\n/).forEach(line => {
      const text = line.replace(/\[[^\]]+\]/g, '').trim();
      const tags = [...line.matchAll(/\[(\d{1,3}):(\d{2}(?:\.\d{1,3})?)\]/g)];
      tags.forEach(m => lines.push({ time: (+m[1] * 60 + +m[2]) * 1000, text }));
    }); return lines.filter(x => x.text).sort((a,b) => a.time - b.time);
  }
  function loadLyrics(track) {
    const raw = bridge('lyricFor', JSON.stringify(track)) || bridge('lyric', track.title) || '';
    if (raw === '__INSTRUMENTAL__') { state.lyrics=[];state.plainLyrics=[];state.lyricStatus='instrumental';$('#lyrics').innerHTML='<span class="active">纯音乐，请欣赏</span>';$('#lyricMatchBadge').textContent='已识别为纯音乐';return; }
    state.lyrics = parseLyrics(raw); state.plainLyrics = raw && !state.lyrics.length ? raw.split(/\r?\n/).filter(Boolean).slice(0,20) : [];
    $('#lyrics').innerHTML = state.lyrics.length ? state.lyrics.slice(0, 2).map((x,i) => `<span class="${i===0?'active':''}">${esc(x.text)}</span>`).join('') : state.plainLyrics.length ? state.plainLyrics.slice(0,2).map((x,i)=>`<span class="${i===0?'active':''}">${esc(x)}</span>`).join('') : `<span class="active">${/纯音乐|instrumental/i.test(`${track.title} ${track.artist}`) ? '纯音乐，请欣赏' : '正在尝试自动匹配歌词…'}</span>`;
    if (raw) { state.lyricStatus='cached';$('#lyricMatchBadge').textContent='离线歌词缓存'; }
    else if (store.get('autoLyricMatch',true)) { state.lyricStatus='matching';$('#lyricMatchBadge').textContent='正在自动匹配歌词…';bridge('matchLyrics',JSON.stringify(track),false); }
    else { state.lyricStatus='disabled';$('#lyricMatchBadge').textContent='自动匹配已关闭'; }
  }
  function syncLyrics(pos) {
    if (!state.lyrics.length) return; let at = 0;
    for (let i=0;i<state.lyrics.length;i++) { if (state.lyrics[i].time <= pos) at=i; else break; }
    const rows = state.lyrics.slice(at, at+2); $('#lyrics').innerHTML = rows.map((x,i)=>`<span class="${i===0?'active':''}">${esc(x.text)}</span>`).join('');
  }

  function updatePlayMode(send = true) {
    const modes={list:['↻','列表循环'],one:['↻¹','单曲循环'],shuffle:['⤨','随机播放'],sequential:['→','顺序播放']};
    const current=modes[state.playMode]||modes.list;
    $('#playModeIcon').textContent=current[0]; $('#playModeText').textContent=current[1];
    $('#playModeBtn').classList.toggle('active',state.playMode!=='sequential');
    state.shuffle=state.playMode==='shuffle'; store.set('playMode',state.playMode);
    if(send){bridge('setShuffle',state.shuffle);bridge('setRepeat',state.playMode==='one'?'one':state.playMode==='sequential'?'sequential':'list');toast(`已切换为${current[1]}`);haptic(16);}
  }

  function smartRadio(mood = 'discovery') {
    let rows = [...state.tracks]; if (!rows.length) return toast('先允许访问本地音乐');
    const liked = rows.filter(t => favorites.has(trackKey(t))); if (mood === 'discovery' && liked.length > 4) rows = liked;
    const words = {melancholy:/夜|雨|月|梦|离|sad|blue|slow/i,focus:/钢琴|轻|纯音乐|piano|study|lofi/i,energy:/rock|电音|舞|燃|remix|dj/i}[mood];
    if (words) { const hit = rows.filter(t => words.test(`${t.title} ${t.artist} ${t.album}`)); if (hit.length > 2) rows = hit; }
    rows.sort(() => Math.random() - .5); playQueue(rows.slice(0, 80), 0); toast('已生成设备内智能电台');
  }
  function openSheet(kind) {
    const body = $('#sheetBody');
    if (kind === 'eq') {
      $('#sheetTitle').textContent = '专业均衡器';
      const options = [['flat','平直'],['bass','低频'],['vocal','人声'],['detail','明亮'],['warm','温暖'],['pop','流行'],['rock','摇滚'],['electronic','电子'],['classical','古典'],['jazz','爵士'],['night','深夜']];
      body.innerHTML = `<div class="option-list">${options.map(o=>`<button data-eq="${o[0]}">${o[1]}</button>`).join('')}</div><h3>自定义频段</h3><div class="eq-custom">${['60','230','910','3.6K','14K'].map((f,i)=>`<label><input type="range" min="-12" max="12" value="0" data-eq-custom="${i}" orient="vertical"><span>${f}</span></label>`).join('')}</div><button class="primary" id="applyCustomEq">应用自定义 EQ</button>`;
    } else if (kind === 'sleep') {
      $('#sheetTitle').textContent = '睡眠定时'; const options=[[0,'关闭'],[15,'15 分钟'],[30,'30 分钟'],[45,'45 分钟'],[60,'60 分钟'],[90,'90 分钟']];
      body.innerHTML=`<div class="option-list">${options.map(o=>`<button data-sleep="${o[0]}">${o[1]}</button>`).join('')}</div>`;
    } else if (kind === 'noise') {
      $('#sheetTitle').textContent='白噪音空间'; body.innerHTML=`<div class="noise-grid">${[['rain','细雨'],['ocean','海浪'],['wind','夜风'],['cafe','咖啡馆'],['pink','粉红噪音'],['brown','棕色噪音']].map(x=>`<button data-noise="${x[0]}">${x[1]}</button>`).join('')}</div><label class="setting-row"><span><b>音量</b><small>可与歌曲同时播放</small></span><input id="noiseVolume" type="range" min="0" max="100" value="35"></label><button class="secondary" data-noise="off">关闭白噪音</button>`;
    } else if (kind === 'queue') {
      $('#sheetTitle').textContent='当前播放队列'; const rows=state.view.length?state.view:state.tracks;
      body.innerHTML=`<div>${rows.slice(0,100).map((t,i)=>`<button class="queue-row" data-queue-index="${i}"><span>${i+1}</span><strong>${esc(t.title)}</strong><span>${esc(t.artist)}</span></button>`).join('')}</div>`;
    } else if (kind === 'track') {
      const t=state.selectedTrack; $('#sheetTitle').textContent=t?t.title:'歌曲操作';
      body.innerHTML=t?`<div class="option-list"><button data-play-next>下一首播放</button><button data-toggle-like>${favorites.has(trackKey(t))?'取消喜欢':'加入我喜欢'}</button>${Object.keys(playlists).map(n=>`<button data-add-playlist="${esc(n)}">加入「${esc(n)}」</button>`).join('')}<button data-search-title>搜索同名歌曲</button><button data-search-artist>查看该歌手</button><button data-share-track>分享这首歌</button></div>`:'';
    } else if (kind === 'cache') {
      $('#sheetTitle').textContent='缓存与空间'; const stats=bridge('cacheStats')||'{}'; let parsed={};try{parsed=JSON.parse(stats)}catch(_){ }
      body.innerHTML=`<div class="option-list"><button><b>封面缓存</b><br><small>${parsed.covers||0} 个文件 · 离线可用</small></button><button><b>歌词缓存</b><br><small>${parsed.lyrics||0} 份 · 离线可用</small></button><button data-clear-cache>清理歌词与封面缓存</button></div>`;
    } else if (kind === 'online') {
      $('#sheetTitle').textContent='在线聚合找歌'; const query=$('#searchInput').value.trim();
      body.innerHTML=`<label class="search glass"><span>⌕</span><input id="onlineQuery" value="${esc(query)}" placeholder="输入歌名或歌手"></label><div class="option-list"><button data-platform-search="qq">使用 QQ 音乐搜索</button><button data-platform-search="netease">使用网易云音乐搜索</button><button data-platform-search="kugou">使用酷狗音乐搜索</button><button data-platform-search="web">全网搜索</button></div><small>优先唤起已安装的音乐应用，否则使用系统浏览器。</small>`;
    } else if (kind === 'lyrics') {
      $('#sheetTitle').textContent='歌词匹配与缓存';
      body.innerHTML=`<div class="option-list"><button><b>当前状态</b><br><small>${esc($('#lyricMatchBadge').textContent)}</small></button><button data-rematch-lyrics>重新联网精确匹配</button><button data-search-lyric-versions>选择其他歌词版本</button><button data-import-lyrics>手动导入 LRC</button></div><small>自动匹配会综合歌名、歌手、专辑和时长；结果写入离线缓存，不会重复请求。</small>`;
    } else if (kind === 'lyricCandidates') {
      $('#sheetTitle').textContent='选择歌词版本';
      body.innerHTML=state.lyricCandidates.length?`<div class="option-list">${state.lyricCandidates.map(c=>`<button data-lyric-id="${c.id}"><b>${esc(c.title)}</b><br><small>${esc(c.artist)} · ${fmt(c.duration*1000)} ${c.synced?'· 逐字同步':''}</small></button>`).join('')}</div>`:'<div class="empty"><h3>没有找到其他版本</h3><p>可以返回后手动导入 LRC。</p></div>';
    }
    $('#sheetBackdrop').classList.remove('hidden'); $('#optionSheet').classList.add('open');
  }
  function closeSheet(){ $('#sheetBackdrop').classList.add('hidden'); $('#optionSheet').classList.remove('open'); }

  const noise = { ctx:null, nodes:[], active:'off', start(type){this.stop();if(type==='off'){update();return;}const AC=window.AudioContext||window.webkitAudioContext;this.ctx=this.ctx||new AC();this.ctx.resume();const seconds=3,buffer=this.ctx.createBuffer(2,this.ctx.sampleRate*seconds,this.ctx.sampleRate);for(let c=0;c<2;c++){const d=buffer.getChannelData(c);let brown=0;for(let i=0;i<d.length;i++){const white=Math.random()*2-1;brown=(brown+.025*white)/1.025;d[i]=type==='brown'?brown*3.5:type==='pink'?(white*.35+brown*2):white*.32;}}const source=this.ctx.createBufferSource(),gain=this.ctx.createGain(),filter=this.ctx.createBiquadFilter();source.buffer=buffer;source.loop=true;filter.type=type==='rain'?'highpass':'lowpass';filter.frequency.value=type==='rain'?900:type==='ocean'?520:type==='wind'?350:1200;gain.gain.value=(+($('#noiseVolume')?.value||35))/100*.28;source.connect(filter).connect(gain).connect(this.ctx.destination);source.start();this.nodes=[source,gain,filter];this.active=type;update();function update(){$('#noiseStatus').textContent=type==='off'?'白噪音已关闭':`正在播放 · ${type}`;$$('[data-noise]').forEach(x=>x.classList.toggle('active',x.dataset.noise===type));}},stop(){this.nodes.forEach(n=>{try{n.stop?.();n.disconnect?.();}catch(_){}});this.nodes=[];this.active='off';}};

  const sceneEngine={canvas:null,ctx:null,last:0,pulses:[],particles:[],touch:{x:.5,y:.5},init(){this.canvas=$('#sceneCanvas');if(!this.canvas)return;this.ctx=this.canvas.getContext('2d',{alpha:false});const resize=()=>{const r=this.canvas.getBoundingClientRect(),d=Math.min(devicePixelRatio,innerWidth<500?1.5:2);this.canvas.width=Math.max(1,r.width*d);this.canvas.height=Math.max(1,r.height*d);this.ctx.setTransform(d,0,0,d,0,0);this.seed();};resize();addEventListener('resize',resize);this.canvas.addEventListener('pointerdown',e=>{const r=this.canvas.getBoundingClientRect();this.touch={x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height};this.pulses.push({x:e.clientX-r.left,y:e.clientY-r.top,r:2,a:1});haptic(18);});requestAnimationFrame(t=>this.draw(t));},seed(){this.particles=Array.from({length:90},()=>({x:Math.random(),y:Math.random(),z:Math.random(),v:.0001+Math.random()*.0006,p:Math.random()*6.28}));},setScene(name){state.scene=name;store.set('scene',name);$('#scenePreview').dataset.scene=name;$('#sceneActiveName').textContent=({cyber:'赛博像素海',rain:'雨夜霓虹',lightsea:'忧郁光海',aurora:'极光丝幕',lunar:'月尘静域',obsidian:'黑曜镜厅'})[name];$$('[data-mobile-scene]').forEach(x=>x.classList.toggle('active',x.dataset.mobileScene===name));this.pulses.push({x:this.canvas.clientWidth*.5,y:this.canvas.clientHeight*.5,r:2,a:1});},draw(t){requestAnimationFrame(n=>this.draw(n));const fps=ambient.fps||60;if(t-this.last<1000/fps)return;this.last=t;const x=this.ctx,w=this.canvas.clientWidth,h=this.canvas.clientHeight;if(!w||!h)return;const palettes={cyber:['#08071a','#e55cff','#8d8cff'],rain:['#06111b','#37b7db','#b65cff'],lightsea:['#030a19','#426bda','#9ca9ff'],aurora:['#041713','#55e5c5','#9a75ff'],lunar:['#080b18','#b9caff','#ffffff'],obsidian:['#090807','#c49a5a','#5c4d82']},p=palettes[state.scene]||palettes.cyber;const g=x.createLinearGradient(0,0,w,h);g.addColorStop(0,p[0]);g.addColorStop(1,'#020309');x.fillStyle=g;x.fillRect(0,0,w,h);const time=t*.001,amount=+($('#particleAmount')?.value||58)/100;this.particles.slice(0,Math.floor(30+amount*60)).forEach((d,i)=>{d.y-=d.v;if(d.y<0)d.y=1;let px=d.x*w,py=d.y*h;if(state.scene==='cyber'){const zone=i%3,energy=state.playback.playing?(zone===0?.9:zone===1?.58:.32):.12;const bh=(5+Math.sin(time*(3+zone)+d.p)*4+energy*(18+zone*9));x.fillStyle=i%5?p[2]:p[1];x.globalAlpha=.16+d.z*.5;x.fillRect(px,py-bh,Math.max(1,2*d.z),bh);}else if(state.scene==='rain'){x.strokeStyle=i%4?p[1]:p[2];x.globalAlpha=.12+d.z*.55;x.beginPath();x.moveTo(px,py);x.lineTo(px-3,py+12+d.z*20);x.stroke();}if(state.particle==='off')return;x.fillStyle=state.particle==='embers'?'#ff9a63':state.particle==='moondust'?'#dce5ff':state.particle==='bubbles'?'#8ce8ff':p[2];x.globalAlpha=.07+d.z*.4;if(state.particle==='mist'){x.beginPath();x.ellipse(px+Math.sin(time+d.p)*18,py,12+d.z*25,2+d.z*5,d.p,0,6.29);x.fill();}else if(state.particle==='bubbles'){x.strokeStyle=x.fillStyle;x.beginPath();x.arc(px,py,2+d.z*5,0,6.29);x.stroke();}else{x.beginPath();x.arc(px+Math.sin(time+d.p)*8,py,0.6+d.z*2,0,6.29);x.fill();}});x.globalAlpha=1;this.pulses=this.pulses.filter(q=>q.a>.02);this.pulses.forEach(q=>{q.r+=2.8;q.a*=.96;x.strokeStyle=p[1];x.globalAlpha=q.a;x.lineWidth=1.4;x.beginPath();x.arc(q.x,q.y,q.r,0,6.29);x.stroke();});x.globalAlpha=1;}};

  function createPlaylist(){const name=prompt('输入歌单名称');if(!name||!name.trim())return;playlists[name.trim()]=[];store.set('playlists',playlists);renderLibrary();toast('歌单已创建');}
  function addToPlaylist(name,track){if(!track||!playlists[name])return;const key=trackKey(track);if(!playlists[name].includes(key))playlists[name].push(key);store.set('playlists',playlists);closeSheet();toast(`已加入「${name}」`);}
  function setImmersive(enabled, landscape=true){state.immersive=enabled;document.body.classList.toggle('immersive-player',enabled);$('#exitImmersive').classList.toggle('hidden',!enabled);if(enabled)go('player');bridge('setImmersive',enabled,landscape);haptic(18);}

  function bind() {
    document.addEventListener('click', e => {
      const goBtn=e.target.closest('[data-go]'); if(goBtn){go(goBtn.dataset.go);return;}
      const track=e.target.closest('.track'); if(track && !e.target.closest('[data-track-menu]')) { const rows=track.dataset.source==='recent'?state.tracks.slice(0,6):state.view; playQueue(rows,+track.dataset.index); return; }
      const menu=e.target.closest('[data-track-menu]'); if(menu){state.selectedTrack=state.tracks.find(x=>trackKey(x)===menu.dataset.trackMenu);openSheet('track');return;}
      const playlist=e.target.closest('[data-playlist]'); if(playlist){const ids=playlists[playlist.dataset.playlist]||[];const rows=ids.map(id=>state.tracks.find(t=>trackKey(t)===id)).filter(Boolean);playQueue(rows,0);return;}
      if(e.target.closest('[data-create-playlist]')){createPlaylist();return;}
      const artist=e.target.closest('[data-artist]'); if(artist){const rows=state.tracks.filter(t=>t.artist===artist.dataset.artist);playQueue(rows,0);return;}
      const mood=e.target.closest('[data-mood]'); if(mood){smartRadio(mood.dataset.mood);return;}
      const sheet=e.target.closest('[data-sheet]'); if(sheet){openSheet(sheet.dataset.sheet);return;}
      const eq=e.target.closest('[data-eq]'); if(eq){bridge('setEq',eq.dataset.eq);closeSheet();toast('音效已应用');return;}
      const sleep=e.target.closest('[data-sleep]'); if(sleep){bridge('sleep',+sleep.dataset.sleep);$('#sleepName').textContent=+sleep.dataset.sleep?`${sleep.dataset.sleep} 分钟`:'关闭';closeSheet();toast(+sleep.dataset.sleep?'睡眠定时已开启':'睡眠定时已关闭');return;}
      const noiseBtn=e.target.closest('[data-noise]'); if(noiseBtn){noise.start(noiseBtn.dataset.noise);if(noiseBtn.dataset.noise==='off')closeSheet();return;}
      const sceneBtn=e.target.closest('[data-mobile-scene]'); if(sceneBtn){sceneEngine.setScene(sceneBtn.dataset.mobileScene);return;}
      const particle=e.target.closest('[data-particle]'); if(particle){state.particle=particle.dataset.particle;store.set('particle',state.particle);$$('[data-particle]').forEach(x=>x.classList.toggle('active',x===particle));return;}
      if(e.target.closest('[data-toggle-like]')){toggleFavorite(state.selectedTrack);closeSheet();return;}
      if(e.target.closest('[data-play-next]')){bridge('playNext',JSON.stringify(state.selectedTrack));closeSheet();toast('已加入下一首播放');return;}
      if(e.target.closest('[data-share-track]')){bridge('shareTrack',JSON.stringify(state.selectedTrack));return;}
      const add=e.target.closest('[data-add-playlist]'); if(add){addToPlaylist(add.dataset.addPlaylist,state.selectedTrack);return;}
      if(e.target.closest('[data-search-title]')){$('#searchInput').value=state.selectedTrack?.title||'';state.filter='tracks';closeSheet();go('library');renderLibrary();return;}
      if(e.target.closest('[data-search-artist]')){$('#searchInput').value=state.selectedTrack?.artist||'';state.filter='tracks';closeSheet();go('library');renderLibrary();return;}
      const queue=e.target.closest('[data-queue-index]');if(queue){playQueue(state.view.length?state.view:state.tracks,+queue.dataset.queueIndex);closeSheet();return;}
      if(e.target.closest('[data-clear-cache]')){bridge('clearOfflineCache');state.covers.clear();state.coverPending.clear();closeSheet();toast('离线歌词与封面缓存已清理');return;}
      const platform=e.target.closest('[data-platform-search]');if(platform){const query=$('#onlineQuery')?.value.trim();if(!query){toast('请先输入歌名或歌手');return;}bridge('openMusicSearch',platform.dataset.platformSearch,query);return;}
      if(e.target.closest('[data-rematch-lyrics]')){if(!state.current)return;bridge('matchLyrics',JSON.stringify(state.current),true);$('#lyricMatchBadge').textContent='正在重新匹配…';closeSheet();return;}
      if(e.target.closest('[data-search-lyric-versions]')){if(!state.current)return;bridge('searchLyricCandidates',JSON.stringify(state.current));$('#lyricMatchBadge').textContent='正在搜索歌词版本…';closeSheet();return;}
      const lyricVersion=e.target.closest('[data-lyric-id]');if(lyricVersion){bridge('selectLyricCandidate',JSON.stringify(state.current),+lyricVersion.dataset.lyricId);closeSheet();$('#lyricMatchBadge').textContent='正在应用歌词版本…';return;}
      if(e.target.closest('[data-import-lyrics]')){bridge('importLyrics');closeSheet();return;}
      const theme=e.target.closest('[data-theme]'); if(theme){applyTheme(theme.dataset.theme);return;}
    });
    $('#searchInput').addEventListener('input', renderLibrary);
    $$('.tabs button').forEach(b=>b.addEventListener('click',()=>{$$('.tabs button').forEach(x=>x.classList.remove('active'));b.classList.add('active');state.filter=b.dataset.filter;renderLibrary();}));
    $('#playAll').onclick=()=>playQueue(currentFiltered(),0); $('#rescan').onclick=$('#scanSettings').onclick=$('#grantAccess').onclick=()=>bridge('requestLibrary');
    $('#smartPlay').onclick=()=>smartRadio('discovery'); $('#playBtn').onclick=$('#miniPlay').onclick=()=>bridge('toggle'); $('#nextBtn').onclick=$('#miniNext').onclick=()=>bridge('next'); $('#prevBtn').onclick=()=>bridge('previous');
    $('#favoriteBtn').onclick=()=>toggleFavorite(); $('#lyricsBtn').onclick=()=>openSheet('lyrics'); $('#importLyrics').onclick=()=>bridge('importLyrics');
    $('#openQueue').onclick=$('#queueShortcut').onclick=()=>openSheet('queue'); $('#cacheManager').onclick=()=>openSheet('cache');
    $('#outputDevice').onclick=()=>{bridge('openAudioOutput');toast('请选择蓝牙或系统音频设备');};
    $('#onlineSearch').onclick=()=>openSheet('online');
    $('#immersiveToggle').onclick=$('#landscapeImmersive').onclick=()=>setImmersive(true,true);$('#exitImmersive').onclick=()=>setImmersive(false,false);
    $('#progress').addEventListener('input',()=>seekDragging=true); $('#progress').addEventListener('change',e=>{seekDragging=false;bridge('seek',Math.round((state.playback.duration||0)*e.target.value/1000));});
    $('#playModeBtn').onclick=()=>{const order=['list','one','shuffle','sequential'];state.playMode=order[(order.indexOf(state.playMode)+1)%order.length];updatePlayMode(true);};
    $('#playerTitle').onclick=()=>{if(!state.current)return;state.filter='tracks';$('#searchInput').value=state.current.title;go('library');renderLibrary();};
    $('#playerArtist').onclick=()=>{if(!state.current)return;state.filter='tracks';$('#searchInput').value=state.current.artist;go('library');renderLibrary();};
    $('#sheetBackdrop').onclick=closeSheet;
    $('#coverStage').addEventListener('touchstart',e=>{touchX=e.changedTouches[0].clientX;touchY=e.changedTouches[0].clientY;coverPressTimer=Date.now();},{passive:true});
    $('#coverStage').addEventListener('touchend',e=>{const dx=e.changedTouches[0].clientX-touchX,dy=e.changedTouches[0].clientY-touchY;if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)){dx<0?bridge('next'):bridge('previous');haptic(22);toast(dx<0?'下一首':'上一首');return;}if(Math.abs(dy)>48&&Math.abs(dy)>Math.abs(dx)){bridge('adjustVolume',dy<0?1:-1);haptic(10);toast(dy<0?'音量已提高':'音量已降低');return;}if(Date.now()-coverPressTimer>520&&state.current){state.selectedTrack=state.current;openSheet('track');}},{passive:true});
    $('#coverStage').addEventListener('dblclick',()=>toggleFavorite());
    $('#fpsSelect').onchange=e=>{store.set('fps',+e.target.value);ambient.fps=+e.target.value;toast(`动画已限制为 ${e.target.value} FPS`);};
    $('#reduceMotion').onchange=e=>{document.body.classList.toggle('reduce-motion',e.target.checked);store.set('reduceMotion',e.target.checked);};
    $('#driveMode').onchange=e=>{document.body.classList.toggle('drive-mode',e.target.checked);bridge('keepScreenOn',e.target.checked);if(e.target.checked)go('player');toast(e.target.checked?'驾车模式已开启':'驾车模式已关闭');};
    $('#oneHandMode').onchange=e=>{document.body.classList.toggle('one-hand',e.target.checked);store.set('oneHand',e.target.checked);};
    $('#autoLyricMatch').onchange=e=>{store.set('autoLyricMatch',e.target.checked);if(e.target.checked&&state.current)loadLyrics(state.current);toast(e.target.checked?'自动歌词匹配已开启':'自动歌词匹配已关闭');};
    $('#lyricScale').oninput=e=>{const value=+e.target.value;$('#lyricScaleText').textContent=`${value}%`;$('#lyrics').style.setProperty('--lyric-scale',value/100);store.set('lyricScale',value);};
    $('#lyricFont').onchange=e=>{const el=$('#lyrics');el.className=`lyrics font-${e.target.value}`;store.set('lyricFont',e.target.value);};
    $('#sheetBody').addEventListener('input',e=>{if(e.target.id==='noiseVolume'&&noise.nodes[1])noise.nodes[1].gain.value=+e.target.value/100*.28;});
    $('#sheetBody').addEventListener('click',e=>{if(e.target.id==='applyCustomEq'){const values=$$('[data-eq-custom]').map(x=>+x.value);bridge('setEqBands',JSON.stringify(values));closeSheet();toast('自定义 EQ 已应用');}});
  }
  function applyTheme(name){document.body.dataset.theme=name;store.set('theme',name);$$('[data-theme]').forEach(x=>x.classList.toggle('active',x.dataset.theme===name));haptic(10);}

  window.onRippleCover=function(result){if(!result||!result.key)return;const key=String(result.key);state.coverPending.delete(key);if(!result.data)return;state.covers.set(key,result.data);$$('.track-art[data-track-key]').filter(el=>el.dataset.trackKey===key).forEach(el=>el.style.backgroundImage=`url(${result.data})`);if(state.current&&trackKey(state.current)===key){$('#cover').style.backgroundImage=`url(${result.data})`;$('#playerBackdrop').style.backgroundImage=`url(${result.data})`;$('#cover span').style.opacity=0;$('#miniCover').style.backgroundImage=`url(${result.data})`;$('#miniCover').textContent='';}};

  const ambient = { fps: store.get('fps',60), last:0, dots:[], start(){const c=$('#ambient'),x=c.getContext('2d');const resize=()=>{c.width=innerWidth*devicePixelRatio;c.height=innerHeight*devicePixelRatio;x.setTransform(devicePixelRatio,0,0,devicePixelRatio,0,0);this.dots=Array.from({length:innerWidth<500?34:55},()=>({x:Math.random()*innerWidth,y:Math.random()*innerHeight,r:.5+Math.random()*1.5,v:.04+Math.random()*.12,a:.08+Math.random()*.24}));};resize();addEventListener('resize',resize);const draw=t=>{requestAnimationFrame(draw);if(t-this.last<1000/this.fps)return;this.last=t;x.clearRect(0,0,innerWidth,innerHeight);const g=x.createRadialGradient(innerWidth*.75,innerHeight*.16,0,innerWidth*.75,innerHeight*.16,innerWidth*.75);g.addColorStop(0,'rgba(110,126,255,.12)');g.addColorStop(1,'transparent');x.fillStyle=g;x.fillRect(0,0,innerWidth,innerHeight);x.fillStyle=getComputedStyle(document.body).getPropertyValue('--accent');this.dots.forEach(d=>{d.y-=d.v;if(d.y<0)d.y=innerHeight;x.globalAlpha=d.a;x.beginPath();x.arc(d.x,d.y,d.r,0,Math.PI*2);x.fill();});x.globalAlpha=1;};requestAnimationFrame(draw);}};

  window.RippleMobile = { receiveLibrary, onPlaybackState, permissionDenied(){ $('#libraryCount').textContent='需要音乐权限'; $('#emptyState').classList.remove('hidden'); toast('需要音乐访问权限才能建立曲库'); }, lyricsImported(n){ toast(n ? `已缓存 ${n} 份歌词` : '没有识别到 LRC 文件'); if(state.current)loadLyrics(state.current); }, onLyricMatched(result){if(!result)return;if(result.status==='matching'){$('#lyricMatchBadge').textContent='正在联网匹配歌词…';return;}if(!state.current||result.title!==state.current.title)return;if(result.status==='candidates'){state.lyricCandidates=result.candidates||[];openSheet('lyricCandidates');return;}if(result.status==='matched'||result.status==='cached'||result.status==='instrumental'){loadLyrics(state.current);toast(result.status==='instrumental'?'已识别为纯音乐':'歌词匹配成功并已离线缓存');}else if(result.status==='offline'){$('#lyricMatchBadge').textContent='当前离线 · 保留本地歌词';$('#lyrics').innerHTML='<span class="active">网络不可用，可稍后重新匹配</span>';}else{$('#lyricMatchBadge').textContent='暂未找到匹配歌词';$('#lyrics').innerHTML='<span class="active">暂未找到歌词 · 点击歌词卡片可重试或导入</span>';}}, back(){ if(state.immersive){setImmersive(false,false);return;}const active=$('.page.active'); if(active && active.id!=='home')go('home'); else bridge('exitApp'); } };
  bind(); updatePlayMode(false); ambient.start(); sceneEngine.init(); sceneEngine.setScene(state.scene); applyTheme(store.get('theme','midnight')); $('#fpsSelect').value=String(ambient.fps); $('#reduceMotion').checked=store.get('reduceMotion',false); document.body.classList.toggle('reduce-motion',$('#reduceMotion').checked); const lyricScale=store.get('lyricScale',100),lyricFont=store.get('lyricFont','modern'),oneHand=store.get('oneHand',false),autoLyrics=store.get('autoLyricMatch',true);$('#lyricScale').value=lyricScale;$('#lyricScaleText').textContent=`${lyricScale}%`;$('#lyrics').style.setProperty('--lyric-scale',lyricScale/100);$('#lyricFont').value=lyricFont;$('#lyrics').className=`lyrics font-${lyricFont}`;$('#oneHandMode').checked=oneHand;document.body.classList.toggle('one-hand',oneHand);$('#autoLyricMatch').checked=autoLyrics;$('#version').textContent=bridge('version')||'1.5.0';$('.scene-copy span')?.classList.add('interaction-fade');bridge('ready');setTimeout(()=>bridge('restoreSession'),450);
})();
