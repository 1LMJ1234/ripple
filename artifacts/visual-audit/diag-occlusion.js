'use strict';
/* 遮挡检测：找出"被上层元素盖住的可见文字"。
   做法：临时把所有元素的 pointer-events 置为 auto，再对每段文字的采样点做命中测试；
   只要在文字之上出现一个"有实际涂料"（不透明背景 / 图片 / 画布）且与文字不属于同一祖先链的元素，
   就记为被遮挡。玻璃层（低透明度背景）不算，避免把设计上的毛玻璃误判成 bug。 */
const fs = require('node:fs'), path = require('node:path'), net = require('node:net'), crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname, '..', '..');
const exe = process.env.RIPPLE_VERIFY_EXE || path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe');
const packaged = Boolean(process.env.RIPPLE_VERIFY_EXE);
const WIDTH = process.env.RIPPLE_SWEEP_W || '1440', HEIGHT = process.env.RIPPLE_SWEEP_H || '900';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const profile = path.join(__dirname, 'profiles', 'occ-' + crypto.randomUUID());
  const server = net.createServer(); await new Promise((r) => server.listen(0, '127.0.0.1', r)); const port = server.address().port; await new Promise((r) => server.close(r));
  const env = { ...process.env, RIPPLE_CAPTURE_WIDTH: WIDTH, RIPPLE_CAPTURE_HEIGHT: HEIGHT }; delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(exe, [...(packaged ? [] : [root]), '--user-data-dir=' + profile, '--remote-debugging-port=' + port, '--force-device-scale-factor=1', '--disable-features=CalculateNativeWinOcclusion'], { env, windowsHide: true });
  let page; for (let i = 0; i < 240; i++) { try { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(600) })).json(); page = pages.find((p) => p.url.endsWith('/src/index.html')); if (page) break; } catch {} await wait(100); }
  if (!page) throw new Error('inspector unavailable');
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let seq = 0; const pending = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data), p = pending.get(m.id); if (p) { pending.delete(m.id); p(m.result); } };
  const call = (method, params = {}) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (expr) => { const r = await call('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  await call('Runtime.enable');
  await ev('(async()=>{const s=performance.now();while((!document.body||document.body.classList.contains("app-booting"))&&performance.now()-s<25000)await new Promise(r=>setTimeout(r,100));})()');
  const fixtures = ['tone.wav'].map((f) => path.join(root, 'tools/fixtures/audio', f));
  await ev(`(async()=>{state.tracks=await ripple.importAudioPaths(${JSON.stringify(fixtures)});
    for(let i=0;i<20;i++)state.tracks.push({...state.tracks[0],id:'t'+i,title:'测试歌曲 '+i,artist:'歌手 '+i,album:'专辑 '+(i%5)});
    selectTrack(0,false,{deferEnrichment:true});state.volume=0;applyMasterGain();MusicSpace.refresh();state.autoHide=false;Appearance.set('dark');})()`);
  await ev(`(function(){
    if(document.getElementById('occlusionProbe'))return;
    const style=document.createElement('style');style.id='occlusionProbe';style.textContent='*{pointer-events:auto!important}';
    document.head.append(style);
    window.__occlusionAudit=()=>{
      const W=innerWidth,H=innerHeight,seen=new Map();
      const effectiveOpacity=(el)=>{let a=1;for(let n=el;n&&n.nodeType===1;n=n.parentElement){const v=+getComputedStyle(n).opacity;if(Number.isFinite(v))a*=v;if(a<=.04)return 0;}return a;};
      const overlayWhitelist='#effectPanel,#queueDrawer,.command-center,.mini-player,#miniPlayer,.track-detail-overlay,.matching-dialog,.shortcut-overlay';
      const paintedAt=(el,px,py)=>{const s=getComputedStyle(el);
        if(s.visibility==='hidden'||s.display==='none')return false;
        if(effectiveOpacity(el)<=.05)return false;
        if(el.tagName==='CANVAS'){
          const ctx=el.getContext&&el.getContext('2d');
          if(!ctx)return true;
          const r=el.getBoundingClientRect();
          const sx=Math.round((px-r.left)/Math.max(1,r.width)*el.width);
          const sy=Math.round((py-r.top)/Math.max(1,r.height)*el.height);
          try{const d=ctx.getImageData(Math.max(0,Math.min(el.width-1,sx)),Math.max(0,Math.min(el.height-1,sy)),1,1).data;return d[3]>16;}catch{return true;}
        }
        if(el.matches('img,video,svg'))return true;
        const bg=s.backgroundColor,m=bg.match(/rgba?\\(([^)]+)\\)/);
        if(m){const parts=m[1].split(',').map(Number);const a=parts.length>3?parts[3]:1;if(a>.5)return true;}
        if(s.backgroundImage&&s.backgroundImage!=='none')return true;
        return false;};
      const chainContains=(a,b)=>{for(let n=a;n;n=n.parentElement)if(n===b)return true;for(let n=b;n;n=n.parentElement)if(n===a)return true;return false;};
      const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT,{acceptNode:n=>{
        if(!n.nodeValue||n.nodeValue.trim().length<2)return NodeFilter.FILTER_REJECT;
        const p=n.parentElement;if(!p||p.closest('#occlusionProbe'))return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;}});
      let node;
      while((node=walker.nextNode())){
        const owner=node.parentElement;if(!owner)continue;
        const s=getComputedStyle(owner);if(s.visibility==='hidden'||s.display==='none')continue;
        if(effectiveOpacity(owner)<=.05)continue;
        const range=document.createRange();range.selectNodeContents(node);
        const rects=[...range.getClientRects()].filter(r=>r.width>6&&r.height>6);
        for(const rect of rects){
          const cx=rect.x+rect.width/2,cy=rect.y+rect.height/2;
          if(cx<4||cy<4||cx>W-4||cy>H-4)continue;
          const points=[[cx,cy],[rect.x+rect.width*.2,cy],[rect.x+rect.width*.8,cy]];
          for(const [px,py] of points){
            const stack=document.elementsFromPoint(px,py);
            const ownerIndex=stack.findIndex(el=>el===owner||chainContains(el,owner));
            if(ownerIndex<=0)continue;
            for(let i=0;i<ownerIndex;i+=1){
              const cover=stack[i];
              if(cover.closest('#occlusionProbe'))continue;
              if(chainContains(cover,owner))continue;
              if(cover.closest(overlayWhitelist))continue;
              if(!paintedAt(cover,px,py))continue;
              const key=(cover.id||cover.className||cover.tagName)+'|'+node.nodeValue.trim().slice(0,14);
              if(!seen.has(key))seen.set(key,{text:node.nodeValue.trim().slice(0,24),cover:(cover.id||String(cover.className)||cover.tagName).slice(0,40),coverTag:cover.tagName.toLowerCase(),points:0});
              const hit=seen.get(key);hit.points+=1;
              break;
            }
          }
        }
      }
      return [...seen.values()].filter(v=>v.points>=2).slice(0,14);
    };
  })()`);
  const report = {};
  const scan = async (label) => { await ev('(async()=>{const start=performance.now();while(window.ParticleMotes&&performance.now()-start<1800){const p=ParticleMotes.inspect();if(!p.motes&&!p.rings)return;await new Promise(r=>setTimeout(r,40));}const p=window.ParticleMotes?.inspect();if(p&&(p.motes||p.rings))throw Error("Interaction particles did not settle before idle layout audit: "+JSON.stringify({particles:p,paused:audio.paused,view:state.activeView,mode:document.body.dataset.singleMode}));})()'); const found = await ev('window.__occlusionAudit()'); if (found.length) report[label] = found; };
  for (const view of ['player', 'library', 'online', 'mine']) {
    await ev(`switchView(${JSON.stringify(view)},{transition:false})`); await wait(700); await scan('view:' + view);
  }
  await ev(`switchView('player',{transition:false});openPanel()`); await wait(500); await scan('panel');
  await ev(`closePanel();document.getElementById('queueButton').click()`); await wait(500); await scan('queue');
  await ev(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`); await wait(400);
  await ev(`MusicSpace.setMode('vinyl')`); await wait(1600); await scan('vinyl');
  await ev(`MusicSpace.setMode('immersive')`); await wait(500);
  await ev(`document.querySelector('button[data-playback-view="collage"]').click()`); await wait(900); await scan('collage');
  await ev(`document.querySelector('button[data-playback-view="single"]').click();document.getElementById('occlusionProbe')?.remove()`);
  const total = Object.values(report).reduce((n, list) => n + list.length, 0);
  console.log('OCCLUSION ' + JSON.stringify({ size: WIDTH + 'x' + HEIGHT, total, report }));
  try { await ev(`ripple.windowAction('close')`); } catch {}
  try { ws.close(); } catch {}
  await wait(600); try { child.kill(); } catch {}
  process.exitCode = total > 0 ? 1 : 0;
})().catch((e) => { console.error('OCC FAIL:', e.message); process.exit(1); });
