'use strict';
// Real native window, CDP pointer/keyboard input, isolated profile. Candidate
// rows in the matching layout stress case are labelled synthetic UI fixtures.
const fs = require('node:fs'), path = require('node:path'), net = require('node:net');
const { spawn } = require('node:child_process');
const [file, output, size = 'common'] = process.argv.slice(2);
if (!file || !output) throw new Error('Usage: node tools/run-layout-qa.js EXE OUTPUT [common|small|wide|dpi2]');
const out = path.resolve(output), executable = path.resolve(file), root = path.resolve(__dirname, '..');
const conditions = { common: [1180,780,1.5], small: [820,620,1.5], wide: [1920,1080,1], dpi2: [1180,780,2] }[size];
if (!conditions) throw new Error('Unknown dimensions');
fs.mkdirSync(out, { recursive: true });
const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
const report = { ok: false, checks: [], screenshots: [], geometry: {}, conditions: { requested: conditions, native: true, pointerInput: true } };
let child, connection, timer, processLog = '';
async function port() { const s = net.createServer(); await new Promise(r=>s.listen(0,'127.0.0.1',r)); const p=s.address().port; await new Promise(r=>s.close(r)); return p; }
async function connect(endpoint) {
  for (let i=0;i<200;i++) {
    try {
      const pages=await (await fetch(`${endpoint}/json/list`,{signal:AbortSignal.timeout(800)})).json();
      const page=pages.find(p=>p.type==='page'&&p.url.endsWith('/src/index.html'));
      if (page) {
        const ws=new WebSocket(page.webSocketDebuggerUrl); await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
        let seq=0; const requests=new Map();
        ws.onmessage=e=>{const m=JSON.parse(e.data);const pending=requests.get(m.id);if(pending){requests.delete(m.id);m.error?pending.reject(Error(JSON.stringify(m.error))):pending.resolve(m.result);}};
        ws.onclose=()=>{for(const pending of requests.values())pending.reject(Error('Native inspector closed'));requests.clear();};
        return { ws, call: (method,params={})=>new Promise((resolve,reject)=>{const id=++seq;requests.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));}) };
      }
    } catch {}
    await wait(100);
  }
  throw Error('Native UI inspection did not start');
}
const evaluate=async expression=>{
  const result=await connection.call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
  if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);
  return result.result.value;
};
const assert=(value,message)=>{if(!value)throw Error(message);report.checks.push(message);};
async function capture(name) {
  await connection.call('Page.bringToFront'); await wait(220);
  const result=await connection.call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
  fs.writeFileSync(path.join(out,`${name}.png`),Buffer.from(result.data,'base64')); report.screenshots.push(`${name}.png`);
}
async function click(selector, text = null) {
  const target = `(() => {const nodes=[...document.querySelectorAll(${JSON.stringify(selector)})];const n=${text===null?'nodes[0]':`nodes.find(n=>n.textContent.trim()===${JSON.stringify(text)})`};if(!n)throw Error('Missing click target');n.scrollIntoView({block:'nearest',inline:'nearest'});const r=n.getBoundingClientRect();const x=r.x+r.width/2,y=r.y+r.height/2;const hit=document.elementFromPoint(x,y);return {x,y,width:r.width,height:r.height,hit:!!hit&&(hit===n||n.contains(hit)),disabled:n.disabled};})()`;
  const point=await evaluate(target); assert(point.hit&&!point.disabled, `native pointer can reach ${text||selector}`);
  await connection.call('Input.dispatchMouseEvent',{type:'mousePressed',x:point.x,y:point.y,button:'left',clickCount:1});
  await connection.call('Input.dispatchMouseEvent',{type:'mouseReleased',x:point.x,y:point.y,button:'left',clickCount:1}); await wait(160);
}
async function escape() { await connection.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await connection.call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await wait(400); }
async function geometry(name, selectors) {
  const active=await evaluate('[innerWidth,innerHeight,devicePixelRatio]');
  report.conditions.active=active;
  report.conditions.observed ||= [];
  if(!report.conditions.observed.some(value=>JSON.stringify(value)===JSON.stringify(active))) report.conditions.observed.push(active);
  const boxes=await evaluate(`(() => {const result={};for(const s of ${JSON.stringify(selectors)}){const n=document.querySelector(s);if(!n)continue;const r=n.getBoundingClientRect(),c=getComputedStyle(n);result[s]={x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom,radius:c.borderTopLeftRadius,overflow:n.scrollWidth-n.clientWidth,marginTop:c.marginTop,position:c.position,translate:c.translate,transform:c.transform};}return result;})()`);
  report.geometry[name]=boxes;return boxes;
}
function inside(box) { const [w,h]=report.conditions.active||report.conditions.actual;return box.x>=-1&&box.y>=-1&&box.right<=w+1&&box.bottom<=h+1; }
(async()=>{
  try {
    const debugPort=await port(); const env={...process.env,RIPPLE_CAPTURE_WIDTH:String(conditions[0]),RIPPLE_CAPTURE_HEIGHT:String(conditions[1]),RIPPLE_STARTUP_METRICS:'1'};
    for(const key of ['RIPPLE_CAPTURE_PATH','RIPPLE_CAPTURE_EVAL','RIPPLE_TUNE_CHECK','ELECTRON_RUN_AS_NODE'])delete env[key];
    const args=[...(path.basename(executable).toLowerCase()==='electron.exe'?[root]:[]),`--remote-debugging-port=${debugPort}`,`--user-data-dir=${path.join(out,'profile')}`,`--force-device-scale-factor=${conditions[2]}`];
    child=spawn(executable,args,{env,windowsHide:true}); child.done=new Promise(r=>child.on('close',r));
    child.stdout.on('data',x=>processLog+=x);child.stderr.on('data',x=>processLog+=x);
    timer=setTimeout(()=>{report.error='Native UI QA timeout';child.kill();},180000);
    connection=await connect(`http://127.0.0.1:${debugPort}`);
    await connection.call('Runtime.enable');
    report.packagedSource=await require('./verify-runtime-package')(evaluate,executable,root);
    await evaluate(`(async()=>{const start=performance.now();while((!document.body||document.body.classList.contains('app-booting')||typeof UiLayout==='undefined')&&performance.now()-start<16000)await new Promise(r=>setTimeout(r,80));if(!document.body||document.body.classList.contains('app-booting')||typeof UiLayout==='undefined')throw Error('Shell did not become ready');await new Promise(r=>setTimeout(r,1200));window.__uiErrors=[];window.addEventListener('error',e=>__uiErrors.push(e.message));window.addEventListener('unhandledrejection',e=>__uiErrors.push(String(e.reason)));})()`);
    report.conditions.actual=await evaluate('[innerWidth,innerHeight,devicePixelRatio]');
    assert(Math.abs(report.conditions.actual[2]-conditions[2])<.01,'native DPR matches the requested test condition');
    await evaluate(`(async()=>{state.autoHide=false;setFocusHidden(false);state.onlineChart='qa-layout';state.mine.loaded=true;const [track]=await ripple.importAudioPaths([${JSON.stringify(path.join(root,'tools/fixtures/audio/gapless-a.wav'))}]);if(!track)throw Error('Missing real audio fixture');await ripple.matchSelect({trackId:track.id,pure:true});track.userConfirmed=true;track.title='沿海的慢旅程 · A long multilingual title / 静かな夜の音楽';track.artist='Ripple 布局检查 · A very long artist name';track.album='布局检查专辑';state.tracks=[track,...Array.from({length:11},(_,i)=>({...track,id:'ui-layout-fixture:'+i,title:'布局展示 '+(i+1)+' · 明确标注的合成曲目'}))];state.playQueue=[];state.current=-1;selectTrack(0,false,{deferEnrichment:true});await loadTrackLyrics(track);applyAmbientPreset('titanium',{announce:false});state.volume=0;ensureAudioAnalysis();applyMasterGain();renderTrackList();})()`);
    await evaluate('setMode("immersive");state.autoHide=false;setFocusHidden(false);');
    const sidebars=[];
    for(const view of ['library','online','mine','player']) {
      await evaluate(`switchView(${JSON.stringify(view)});state.autoHide=false;setFocusHidden(false);`);await wait(650);
      const boxes=await geometry(view,['.sidebar','.content','.library-header','.library-tools','#miniPlayer','.transport','.controls-row','#cover','#openPanel']);
      assert(inside(boxes['.sidebar']),`${view}: primary navigation stays inside the native viewport`);sidebars.push(boxes['.sidebar']);
      if(view==='library')assert(await evaluate('(()=>{const n=document.querySelector(".library-play-all");return n.scrollHeight<=n.clientHeight+1&&n.scrollWidth<=n.clientWidth+1;})()'),'library play action label fits its button');
      if(view==='player')assert(await evaluate('(()=>{const n=document.querySelector(".transport .volume-control input"),r=n.getBoundingClientRect();return r.width>=40&&getComputedStyle(n).display!=="none";})()'),'volume slider remains reachable in compact playback');
      if(view!=='player')assert(inside(boxes['#miniPlayer']),`${view}: cross-page playback remains inside the viewport`);
      else {assert(inside(boxes['.transport']),'player: transport stays inside the native viewport');assert(boxes['.controls-row'].overflow<=1,'player: playback control groups do not overflow');}
      await capture(`01-${view}`);
    }
    assert(sidebars.every(b=>Math.abs(b.x-sidebars[0].x)<2&&Math.abs(b.y-sidebars[0].y)<2&&Math.abs(b.width-sidebars[0].width)<2&&Math.abs(b.height-sidebars[0].height)<2),'all primary pages share navigation position and size');

    assert(await evaluate('!Object.hasOwn(SCENE_LABELS,"abyss")&&!Object.hasOwn(SCENE_LABELS,"refraction")&&!Object.hasOwn(SCENE_LABELS,"iridescence")'),'all three retired scenes are absent from the scene registry');
    assert(await evaluate('!document.querySelector("[data-scene=abyss],[data-scene=refraction],[data-scene=iridescence],[data-ambient-preset=interference],[data-theme=deepwater],[data-theme=refraction],[data-atmosphere=abyss],[data-atmosphere=refraction]")'),'retired scene, preset, exclusive theme and particle buttons are removed');
    assert(await evaluate('!Object.hasOwn(AMBIENT_PRESETS,"interference")&&ExpansionCatalog.items.length===4&&ExpansionCatalog.items.every(item=>SceneRegistry.byId.has(item.id)&&!Object.hasOwn(ExpansionCatalog.retiredScenes,item.id))'),'recommendation catalog contains all four retained expansion scenes');
    for(const [old,next,theme,atm] of [['abyss','tidal','deepwater','abyss'],['refraction','sanctum','refraction','refraction'],['iridescence','argent','dream','lens'],['museum','sanctum','opal','prisms'],['echo','halo','aurora','stars'],['noir','tidal','midnight','glass'],['voyage','tidal','voyage','glass'],['titanium','orrery','titanium','titanium']]) {
      await evaluate('setScene('+JSON.stringify(old)+',false)');
      assert(await evaluate('state.scene')===next,old+': retired active scene selects its retained replacement');
      const look=await evaluate('SceneLibrary.normalize({...state,scene:'+JSON.stringify(old)+',theme:'+JSON.stringify(theme)+',atmosphere:'+JSON.stringify(atm)+'})');
      assert(look&&look.scene===next,old+': saved atmosphere migrates without discarding the scheme');
    }
    await evaluate('applyAmbientPreset("titanium",{announce:false})');
    const controls=await geometry('primary-controls',['#previous','#next','#likeButton','#queueButton','#listeningToolsButton','#play','#noiseQuick','#sleepTimer','#openPanel']);
    assert(Object.values(controls).every(b=>b.width>=35.5&&b.height>=35.5),'all primary icon targets are at least 36x36 CSS pixels');
    assert(['#previous','#next','#likeButton','#queueButton','#listeningToolsButton','#openPanel'].every(k=>controls[k].radius==='11px'),'primary action controls share the 11px corner radius');
    await click('#listeningToolsButton');await wait(400);
    const underSettings=await geometry('player-under-settings',['.sidebar','.transport']);
    assert(Math.abs(underSettings['.sidebar'].y-sidebars.at(-1).y)<1&&Math.abs(underSettings['.sidebar'].x-sidebars.at(-1).x)<1,'opening settings preserves primary navigation position');
    assert(Math.abs(underSettings['.transport'].y-report.geometry.player['.transport'].y)<1,'opening settings preserves the transport position');
    assert(await evaluate('state.panelTab==="interface"'),'A/B entry opens the correct settings category');
    assert(await evaluate('(()=>{const n=document.querySelector("#lyricEarlier"),r=n.getBoundingClientRect(),h=document.querySelector(".panel-navigation").getBoundingClientRect();return r.top>=h.bottom&&r.bottom<=innerHeight;})()'),'direct listening entry lands below the fixed settings header');
    await capture('02-listening-tools');
    for(const tab of ['visual','environment','audio','interface','account']) {
      await click(`#panelTabs [data-panel-tab="${tab}"]`);await wait(300);
      assert(await evaluate(`state.panelTab===${JSON.stringify(tab)}`),`${tab}: real category click selects the intended page`);
      assert(await evaluate('(()=>{const nav=document.querySelector(".settings-jump-nav"),header=document.querySelector(".panel-navigation").getBoundingClientRect();return getComputedStyle(nav).overflowX==="auto"&&[...nav.querySelectorAll("button")].every(n=>{const r=n.getBoundingClientRect();return r.bottom<=header.bottom&&r.height>=36;});})()'),tab+': destinations keep a single scrollable row with reachable 36 px targets');
      assert(await evaluate('Math.abs(parseFloat(document.querySelector("#effectPanel").style.getPropertyValue("--ui-settings-offset"))-(document.querySelector(".panel-navigation").getBoundingClientRect().height+16))<2'),tab+': focus scroll offset tracks the measured header height');
      const labels=await evaluate('UiLayout.inspect().destinations');
      if (labels.length>1) {
        await click('.settings-jump-nav button',labels.at(-1));
        for (const [key,virtual,index] of [['Home',36,0],['ArrowRight',39,1],['End',35,labels.length-1]]) {
          await connection.call('Input.dispatchKeyEvent',{type:'keyDown',key,code:key,windowsVirtualKeyCode:virtual});
          await connection.call('Input.dispatchKeyEvent',{type:'keyUp',key,code:key,windowsVirtualKeyCode:virtual});
          assert(await evaluate('document.activeElement.textContent.trim()')===labels[index],tab+': native '+key+' focuses the intended destination');
        }
      }
      for(const label of labels) {
        await click('.settings-jump-nav button',label);await wait(80);
        const sticky=await geometry(`${tab}-${label}`,['.panel-navigation','#closePanel','#effectPanel']);
        assert(inside(sticky['.panel-navigation'])&&inside(sticky['#closePanel']),`${tab}/${label}: header and close remain reachable after deep navigation`);
        assert(Math.abs(sticky['.panel-navigation'].y-sticky['#effectPanel'].y)<2,`${tab}/${label}: pinned header covers the panel top without exposing scrolled content`);
      }
      await evaluate('document.querySelector("#effectPanel").scrollTop=0');await wait(250);await capture(`02-settings-${tab}`);
    }
    await click('#panelTabs [data-panel-tab="audio"]'); await click('.settings-jump-nav button','均衡器');await capture('03-equalizer');
    await click('#panelTabs [data-panel-tab="interface"]');await click('.settings-jump-nav button','存储');
    assert(await evaluate('document.querySelector(".storage-layout-setting").open'),'storage destination opens its disclosure');await capture('03-cache');
    await click('#closePanel');await wait(450);
    await click('#noiseQuick');await capture('03-white-noise');await click('[data-popover-close="noiseMenu"]');
    assert(await evaluate('document.querySelector("#noiseMenu").hidden&&document.activeElement.id==="noiseQuick"'),'popover close restores focus to white-noise trigger');
    await click('#sleepTimer');await capture('03-sleep');await click('[data-popover-close="sleepMenu"]');
    assert(await evaluate('document.querySelector("#sleepMenu").hidden&&document.activeElement.id==="sleepTimer"'),'popover close restores focus to sleep trigger');
    await click('#queueButton');await wait(450);assert(await evaluate('(()=>{const pane=document.querySelector(".queue-drawer"),list=document.querySelector(".queue-list"),footer=pane.querySelector("footer");const a=list.getBoundingClientRect(),b=footer.getBoundingClientRect();return a.bottom<=b.top+1&&pane.scrollHeight<=pane.clientHeight+1;})()'),'queue list reserves a separate row for its fixed footer');await capture('03-queue');await click('#queueClose');await wait(450);
    assert(await evaluate('document.activeElement.id==="queueButton"'),'queue close restores its invoking action');
    await evaluate('AdvancedListening.openMatching()');await wait(250);
    await evaluate(`(()=>{const list=document.querySelector('#matchCandidates');list.replaceChildren();for(let i=0;i<18;i++){const row=document.createElement('div');row.className='match-candidate';const cover=document.createElement('div');cover.className='match-candidate-cover';cover.textContent='R';const info=document.createElement('div');const title=document.createElement('strong');title.textContent='合成长标题候选 '+i+' · Synthetic version / 多语言布局压力';const description=document.createElement('small');description.textContent='仅检查布局与滚动，不作为在线服务结果';info.append(title,description);const actions=document.createElement('div');actions.className='match-candidate-actions';for(const label of ['预览歌词','确认版本']){const b=document.createElement('button');b.type='button';b.className='secondary-button';b.textContent=label;actions.append(b);}row.append(cover,info,actions);list.append(row);}document.querySelector('.matching-body').scrollTop=99999;})()`);
    const match=await geometry('matching',['#matchingDialog','#matchingClose','.matching-dialog > header','.matching-dialog > footer','.matching-body']);
    assert(inside(match['#matchingDialog'])&&inside(match['#matchingClose'])&&inside(match['.matching-dialog > footer']),'matching dialog header, close and footer remain visible with eighteen overflowing candidate rows');
    assert(await evaluate('(()=>{const n=document.querySelector(".matching-body");return n.scrollHeight>n.clientHeight&&n.scrollTop>0;})()'),'only matching results body scrolls');await capture('03-matching-long-results');await escape();
    assert(await evaluate('!document.querySelector("#matchingDialog").open'),'native Escape dismisses matching dialog');
    await click('#coverWrap');await wait(450);await capture('03-track-detail');
    await evaluate('(()=>{const meta=document.querySelector("#trackDetailMeta");for(let i=0;i<20;i++){const row=document.createElement("div");row.innerHTML="<dt>合成布局检查</dt><dd>仅用于长内容滚动验证 / Synthetic metadata field</dd>";meta.append(row);}document.querySelector(".track-detail-body").scrollTop=99999;})()');await wait(180);
    const detail=await geometry('detail-scroll',['.track-detail','.track-detail-header','.track-detail-body','.track-detail-actions','#trackDetailClose']);
    assert(inside(detail['.track-detail'])&&inside(detail['#trackDetailClose'])&&inside(detail['.track-detail-actions']),'song detail heading, close and footer remain reachable with twenty extra metadata fields');
    assert(await evaluate('(()=>{const body=document.querySelector(".track-detail-body"),sheet=document.querySelector(".track-detail");return body.scrollTop>0&&body.scrollHeight>body.clientHeight&&sheet.scrollHeight<=sheet.clientHeight+1;})()'),'song detail scrolls its body while its actions remain fixed');
    await capture('03-track-detail-long');await click('#trackDetailClose');await wait(450);
    await click('#shortcutGuideButton');await wait(450);assert(await evaluate('(()=>{const sheet=document.querySelector(".shortcut-dialog"),close=document.querySelector("#shortcutGuideClose"),note=document.querySelector(".shortcut-note");return [sheet,close,note].every(n=>{const r=n.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth;});})()'),'shortcut title, close and footer fit the native viewport');await capture('03-shortcuts');await click('#shortcutGuideClose');await wait(450);
    await click('#commandCenterButton');await wait(450);assert(await evaluate('(()=>{const sheet=document.querySelector(".command-dialog"),close=document.querySelector("#commandClose"),footer=sheet.querySelector("footer");return [sheet,close,footer].every(n=>{const r=n.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth;});})()'),'command center, close and footer fit the native viewport');await capture('03-command-center');await escape();
    await evaluate('setMode("lite");state.autoHide=false;setFocusHidden(false);');await wait(700);
    const lite=await geometry('lite',['.sidebar','.transport','.controls-row','#cover','.focus-lyric','#listeningToolsButton']);
    assert(inside(lite['.transport'])&&lite['.controls-row'].overflow<=1,'lite playback controls fit the viewport without horizontal overflow');
    assert(Math.abs(lite['#cover'].width-lite['#cover'].height)<1,'lite artwork stays square');await capture('01-player-lite');
    assert(Math.abs(lite['.sidebar'].width-sidebars[0].width)<1&&Math.abs(lite['.sidebar'].y-sidebars[0].y)<1,'lite mode preserves the shared primary navigation geometry');

    for (const mode of ['immersive','lite']) for(const material of ['default','frosted','liquid']) {
      await evaluate('setMode('+JSON.stringify(mode)+');applyMaterial('+JSON.stringify(material)+');state.autoHide=false;setFocusHidden(false)');await wait(650);
      for(const [trigger,id] of [['#noiseQuick','noiseMenu'],['#sleepTimer','sleepMenu']]) {
        await click(trigger);await wait(200);
        const geometryName='popup-'+mode+'-'+material+'-'+id;
        const b=await geometry(geometryName,['#'+id,trigger]);
        assert(inside(b['#'+id]),geometryName+': popover fits the native viewport');
        assert(await evaluate('document.querySelector("#'+id+'").matches(":popover-open")&&document.querySelector("#'+id+'").parentElement===document.body'),geometryName+': popover uses the top layer outside the transformed transport');
        assert(b['#'+id].bottom<=b[trigger].y-8+1/report.conditions.active[2]||b['#'+id].y>=b[trigger].bottom+8-1/report.conditions.active[2],geometryName+': menu leaves a visible gap to its actual trigger');
        if(id==='sleepMenu') {
          await click('#sleepMenu [data-sleep="15"]');
          assert(await evaluate('state.sleep.mode==="time"&&state.sleep.endAt>Date.now()&&document.querySelector("#sleepMenu").hidden'),geometryName+': timer selection applies and dismisses');
          await evaluate('setSleepTimer("0")');
        } else {
          await click('#noiseMenu [data-noise-preset="rain"]');
          assert(await evaluate('state.noisePreset==="rain"&&!document.querySelector("#noiseMenu").hidden'),geometryName+': preset selection acts inside the positioned menu');
          await escape();
          assert(await evaluate('document.querySelector("#noiseMenu").hidden&&document.activeElement.id==="noiseQuick"'),geometryName+': Escape closes only the menu and restores its trigger');
        }
        if(mode==='lite'&&material==='liquid') {
          await click(trigger);await capture('04-'+id+'-lite-liquid');await click('[data-popover-close="'+id+'"]');
        }
      }
    }
    await evaluate('setMode("immersive");applyMaterial("default");state.autoHide=false;setFocusHidden(false)');
    await click('#noiseQuick');await evaluate('openPanel("audio")');await wait(300);
    assert(await evaluate('!document.querySelector("#noiseMenu").matches(":popover-open")&&document.querySelector("#noiseMenu").hidden'),'opening a higher-level sheet dismisses the transport popover');
    await click('#openNoiseFromPanel');await wait(400);
    assert(await evaluate('document.querySelector("#noiseMenu").matches(":popover-open")&&!document.querySelector("#effectPanel").classList.contains("open")'),'settings white-noise entry closes its sheet and opens the anchored player menu');
    await escape();
    report.rendererErrors=await evaluate('__uiErrors');assert(report.rendererErrors.length===0,'native UI sequence has no uncaught renderer errors');
    report.ok=true;
  } catch(error) { report.error=error.stack; }
  finally {
    clearTimeout(timer);
    if(connection?.ws.readyState===WebSocket.OPEN){try{await evaluate('setTimeout(()=>ripple.windowAction("close"),30);true');}catch{}connection.ws.close();}
    if(child){await Promise.race([child.done,wait(5000)]);if(child.exitCode===null){const kill=spawn('taskkill',['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});await new Promise(r=>kill.once('close',r));}}
    fs.writeFileSync(path.join(out,'ui-qa.json'),JSON.stringify(report,null,2));fs.writeFileSync(path.join(out,'ui-qa.log'),processLog);
    console.log(JSON.stringify({ok:report.ok,error:report.error,checks:report.checks.length,screenshots:report.screenshots.length,conditions:report.conditions},null,2));if(!report.ok)process.exitCode=1;
  }
})();


