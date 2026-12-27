'use strict';
// Run with Node. An isolated Electron renderer uses the real wall markup,
// styles and event handlers with local, synthetic tracks and cover graphics.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../../../..');
const scratch = path.join(root, 'work/parallel-wall-79/access');
if (!process.versions.electron) {
  fs.mkdirSync(scratch, {recursive: true});
  const dir = fs.mkdtempSync(path.join(scratch, 'run-'));
  const env = {...process.env, APPDATA: dir, LOCALAPPDATA: dir, TEMP: dir, TMP: dir, RIPPLE_WALL_ACCESS: dir};
  delete env.ELECTRON_RUN_AS_NODE;
  const child = require('node:child_process').spawnSync(require('electron'), [
    '--user-data-dir=' + dir, '--disable-background-networking', '--mute-audio', __filename
  ], {cwd: root, env, windowsHide: true, stdio: 'inherit', timeout: 180000});
  if (child.error) throw child.error;
  process.exitCode = child.status ?? 1;
} else {
  const {app, BrowserWindow, session} = require('electron');
  const dir = process.env.RIPPLE_WALL_ACCESS;
  assert.ok(dir && path.dirname(dir) === scratch, 'Launch the isolated test with Node');
  app.setPath('userData', dir);
  app.setPath('sessionData', dir);
  app.disableHardwareAcceleration();
  app.whenReady().then(async () => {
    const isolated = session.fromPartition('wall-access');
    isolated.setPermissionRequestHandler((_web, _perm, cb) => cb(false));
    isolated.setPermissionCheckHandler(() => false);
    isolated.webRequest.onBeforeRequest({urls: ['http://*/*', 'https://*/*']}, (_data, cb) => cb({cancel: true}));
    const win = new BrowserWindow({width:820,height:620,show:false,frame:false,
      webPreferences:{session:isolated,backgroundThrottling:false,sandbox:true}});
    const wc = win.webContents;
    const run = code => wc.executeJavaScript(code, true);
    const read = name => fs.readFileSync(path.join(root, 'src', name), 'utf8');
    const html = read('index.html');
    const styles = html.match(/<link rel="stylesheet"[^>]+>/g).join('\n');
    const wall = html.slice(html.indexOf('<div id="collageTools"'),html.indexOf('<section class="lyric-stage"'));
    const base = require('node:url').pathToFileURL(path.join(root,'src','index.html')).href;
    const page = path.join(dir,'wall.html');
    fs.writeFileSync(page,'<!doctype html><html lang="zh-CN" data-theme="light"><meta charset="utf-8"><base href="'+base+'">'+styles+
      '<body data-material="liquid" data-design="glass" data-finish="clear" class="mat-liquid reduced-motion" data-view="player" data-player-shell="collage">'+
      '<div class="app-shell"><div class="content"><section id="playerView" class="active view"><div class="player-stage"></div>'+wall+
      '</section></div></div></body></html>');
    await win.loadFile(page);
    await run('('+fixture.toString()+')()');
    for(const name of ['queue-wall','wall-transition','queue-view','surface-geometry','music-space']) await run(read(name+'.js'));
    await run('MusicSpace.init();MusicSpace.setRoom("collage")');
    wc.debugger.attach('1.3');
    const frame = () => run('new Promise(ok => requestAnimationFrame(()=> requestAnimationFrame(()=> ok(true))))');
    const key = async (key,virtual) => {
      for(const type of [key==='Enter'?'keyDown':'rawKeyDown','keyUp']) await wc.debugger.sendCommand('Input.dispatchKeyEvent',
        {type,key,code:key,text:type==='keyDown'?'\r':'',windowsVirtualKeyCode:virtual,nativeVirtualKeyCode:virtual});
    };
    const click = async selector => {
      const point = await run('(()=>{const r=$('+JSON.stringify(selector)+').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()');
      for (const type of ['mousePressed','mouseReleased']) await wc.debugger.sendCommand('Input.dispatchMouseEvent',
        {type,...point,button:'left',clickCount:1});
      assert.ok(await run('window.lastClick?.closest('+JSON.stringify(selector)+') != null'),selector);
      await run('window.lastClick=null');
    };
    await run("document.addEventListener('click',e=>{if(e.isTrusted)window.lastClick=e.target},true)");
    const results = [];
    console.log(dir);
    const record = async (name,ordered,save=true) => {
      await frame();
      const values = await run('('+inspect.toString()+')()');
      results.push({name,...values});
      fs.writeFileSync(path.join(dir,'metrics.json'),JSON.stringify(results,null,2));
      if (save || values.issues.length) {
        await frame();
        fs.writeFileSync(path.join(dir,name+'.png'),(await wc.capturePage()).toPNG());
      }
      console.log(name,values.frame,values.issues);
      assert.equal(values.ordered,ordered,name);
      assert.deepEqual(values.issues,[],name);
    };
    const head = async () => {
      await run('MusicSpace.focusCurrent(true);$("#collageSearch").focus()');
      await key('ArrowDown',40);
      assert.ok(await run('document.activeElement.matches(".current.expanded:focus-visible")'));
    };
    for(const [w,h,z] of [[820,806,2],[820,620,1.5],[820,620,2],[820,620,1],[820,752,2],[820,804,2],[820,808,2],[820,978,2],[820,984,2],[1480,860,1],[2560,1368,1]]){
      win.setContentSize(w,h);
      wc.setZoomFactor(z);
      await frame();
      const tag = [w,h,z].join('-');
      await head();
      await record('free-'+tag,false,h===620);
      await click('#collageArrange');
      await head();
      await record('ordered-'+tag,true,h===620);
      if(h===806 || (h===620 && z===1.5)){
        await run("("+enlarge.toString()+")()");
        await record('large-lyrics-'+tag,true);
      }
      if(h===620){
        await key('Tab',9);
        assert.ok(await run('document.activeElement.matches("[data-poster-play]:focus-visible")'));
        await key('Tab',9);
        assert.ok(await run('document.activeElement.matches("[data-poster-lyrics]:focus-visible")'));
        await key('Enter',13);
        assert.equal(await run('window.destination'),'lyrics');
        await key('Escape',27);
        await head();
        await key('ArrowRight',39);
        await key('Enter',13);
        assert.ok(await run('document.activeElement.matches(".expanded:focus-visible:not(.current)")'));
        await record('album-'+tag,true,z!==2);
        await head();
        await run('state.tracks[0].sourceUnavailable=true;MusicSpace.refresh()');
        await record('unavailable-'+tag,true,false);
        await run('state.tracks[0].sourceUnavailable=false;MusicSpace.refresh();window.destination=""');
        await click('.current [data-poster-lyrics]');
        assert.equal(await run('window.destination'),'lyrics');
      }
      if(h===620&&z===2){
        await click('#collageSearch');
        await wc.debugger.sendCommand('Input.insertText',{text:'不存在的标题'});
        await key('Enter',13);
        await record('empty-search',true);
        await click('#collageEmptyClear');
        assert.equal(await run('MusicSpace.inspect().query'),'');
        await run('window.saved=state.playQueue;state.playQueue=[];MusicSpace.refresh()');
        await record('empty-queue',true);
        await run('state.playQueue=window.saved;MusicSpace.refresh()');
      }
      await click('#collageArrange');
      assert.equal(await run('MusicSpace.inspect().organized'),false);
    }
    console.log('Wall access checks passed',results.length);
    wc.debugger.detach();
    win.destroy();
    app.exit(0);
  }).catch(e=>{ console.error(e); app.exit(1); });
}

function fixture(){
  const tracks = Array.from({length:26},(_,i)=>({id:'track'+i,title:'湖上初雪与候鸟的回声'.repeat(5)+i,artist:'自拟乐队'.repeat(8),album:'长标题'.repeat(10)}));
  const playQueue = tracks.slice(1).map(({id})=>({trackId:id,queueEntryId:'slot-'+id}));
  Object.assign(window, {
    $: selector=>document.querySelector(selector),
    state:{tracks,playQueue,current:0,currentQueueEntryId:'head',trackSelectionGeneration:1,lyrics:[{text:'暮色追着小船远行'.repeat(6)}]},
    audio: document.createElement('audio'),
    RecordArt:{artwork:track=>'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 140">'+
      (track.id==='track1'?'<rect width="140" height="140" fill="#fff"/>':
      '<rect width="140" height="140" fill="#306178"/><circle cx="79" cy="24" r="36" fill="#fabb72"/>'+
      '<path fill="#359096" d="M0 126L75 45L140 79V140H0Z"/><path fill="#773647" d="M0 67L140 122V140H0Z"/>')+'</svg>')},
    ListeningDesign:{go:view=>{window.destination=view}},
    motionAllowed:()=>false,RecordRoom:{init:room=>{room.innerHTML='<i id="stylus"></i>'},leave(){}},
    UiMotion:{requestFrame:fn=>{const ref=requestAnimationFrame(fn);return ()=>cancelAnimationFrame(ref)}},
    ListeningTools:{offset:()=>0},lyricIndexAt:()=>0,ReadingLayout:{labels:{}},setFocusHidden(){},setMode(){},toggleLyricStage(){}
  });
  for (const id of ['collageOutcome','collageFollow','collageLens','collageSoftness','collageRadius']){
    const node=document.createElement('input');node.id=id;node.hidden=true;document.body.append(node);
  }
}

// Mirror the focus spans created by the player while retaining its font rules.
function enlarge(){
  const line=$('.expanded .poster-lyric');
  const word=document.createElement('span');
  word.className='lyric-unit lyric-focus-unit';
  word.textContent=line.textContent;
  line.style.setProperty('--studio-mode-lyric-scale',1.4);
  line.replaceChildren(word);
}

function inspect(){
  const issues=[];
  const bounds=node=>node.getBoundingClientRect();
  const inside=(inner,outer)=>inner.x>=outer.x-1&&inner.right<=outer.right+1&&inner.y>=outer.y-1&&inner.bottom<=outer.bottom+1;
  const overlaps=(a,b)=>a.x<b.right&&a.right>b.x&&a.y<b.bottom&&a.bottom>b.y;
  const rect=({x,y,width,height})=>[x,y,width,height].map(n=>Math.round(n*10)/10);
  const frame=bounds($('#collageViewport')), tools=bounds($('#collageTools'));
  const ordered=MusicSpace.inspect().organized;
  if(overlaps(frame,tools))issues.push('toolbar overlaps covers');
  const card=$('.expanded');
  const area=card?bounds(card):frame;
  const title=bounds(card?card.querySelector('h3'):$('#collageEmpty strong'));
  if(!inside(title,area)||!inside(title,frame)||title.width<28||title.height<14)issues.push('title clipped');
  const buttons=[];
  for(const button of document.querySelectorAll('#collageTools button,#collageEmpty button,.expanded button')){
    const r=bounds(button);
    if(!r.width)continue;
    const id=button.id||button.textContent;
    if(!inside(r,button.closest('#collageTools')?tools:frame))issues.push(id+' clipped');
    if(r.width<35.5 || r.height<35.5)issues.push(id+' small target');
    if(overlaps(r,title)||buttons.some(b=>overlaps(b.r,r)))issues.push(id+' overlaps');
    if(!button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))issues.push(id+' unreachable');
    buttons.push({id,r});
  }
  if(card){
    const art=card.querySelector('.poster-art'), label=card.querySelector('h3');
    if(!inside(bounds(art),frame))issues.push('cover clipped');
    if(getComputedStyle(art,'::after').outlineStyle==='none')issues.push('no keyboard focus');
    if(!card.getAttribute('aria-label').includes(label.textContent)||getComputedStyle(label).textOverflow!=='ellipsis')issues.push('long title');
    const line=card.querySelector('.poster-lyric');
    const lyric=bounds(line);
    if(frame.height>=132 && (!lyric.width || getComputedStyle(line).color!=='rgb(255, 255, 255)'))issues.push('dimmed or missing album/lyric');
    if(lyric.width && line.scrollHeight>line.clientHeight+1)issues.push('wrapped lyric token');
    if(lyric.width&&(!inside(lyric,bounds(art))||overlaps(lyric,title)||buttons.some(b=>overlaps(lyric,b.r))))issues.push('album/lyric clipped or overlapping');
    if(buttons.filter(b=>!b.id.startsWith('collage')).length!==(card.classList.contains('current')?2:1))issues.push('missing controls');
  }
  return {view:[innerWidth,innerHeight],ordered,lyric:card&&rect(bounds(card.querySelector('.poster-lyric'))),frame:rect(frame),area:rect(area),title:rect(title),
    buttons:buttons.map(({id,r})=>[id,...rect(r)]),issues};
}
