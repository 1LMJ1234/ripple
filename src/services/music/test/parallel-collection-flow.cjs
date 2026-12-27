'use strict';
// node src/services/music/test/parallel-collection-flow.cjs wide|large|compact|dpi2
// Load the actual renderer and preload. Replace desktop services with an in-memory IPC fixture.
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const root = path.resolve(__dirname, '../../../..');
const modes = {wide:[1480,860,1],large:[2560,1368,1],compact:[820,620,1.5],dpi2:[820,620,2]};
const mode = process.versions.electron ? process.env.COLLECTION_MODE : process.argv[2] || 'wide';
const [width,height,scale] = modes[mode];
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
if (!process.versions.electron) {
  const parent = path.join(root,'work','parallel-collection-79','flow');
  fs.mkdirSync(parent,{recursive:true});
  const dir = fs.mkdtempSync(path.join(parent,mode+'-'));
  const env = {...process.env,COLLECTION_MODE:mode,TEMP:dir,TMP:dir,TMPDIR:dir,APPDATA:dir,LOCALAPPDATA:dir};
  delete env.ELECTRON_RUN_AS_NODE;
  console.log(dir);
  const child = spawnSync(require('electron'),['--mute-audio','--disable-background-networking',
    '--force-device-scale-factor='+scale,'--user-data-dir='+dir,__filename],{
    cwd:root,env,stdio:'inherit',timeout:135000,windowsHide:true
  });
  if (child.error) throw child.error;
  process.exitCode = child.status ?? 1;
} else {
  const {app, BrowserWindow, session, ipcMain} = require('electron');
  const dir = process.env.TEMP;
  assert.equal(path.dirname(dir),path.join(root,'work','parallel-collection-79','flow'));
  app.setPath('userData',dir);
  app.setPath('sessionData',dir);

  const report = {mode,network:[],ipc:[],errors:[],checks:[]};
  let win;
  const snap = async name => {
    const wc=win.webContents;
    wc.invalidate();
    await wc.executeJavaScript('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))');
    const frame = await wc.capturePage();
    fs.writeFileSync(path.join(dir,name+'.png'),frame.toPNG());
  };
  async function run(){
    const isolated = session.fromPartition('collection-flow');
    isolated.setPermissionRequestHandler((_w,_p,done)=>done(false));
    isolated.setPermissionCheckHandler(()=>false);
    isolated.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']},(req,cb)=>{
      report.network.push(req.resourceType);
      cb({cancel:true});
    });
    const preload = path.join(root,'src','preload.js');
    const channels = [...fs.readFileSync(preload,'utf8').matchAll(/ipcRenderer\.invoke\('([^']+)'/g)].map(m=>m[1]);
    for(const channel of new Set(channels)) ipcMain.handle(channel,(_e,data)=>{
      if(/^net:|^room:/.test(channel)) report.ipc.push([channel,data?.query||'',data?.source||'']);
      if(channel==='app:version') return 'test';
      if(channel==='library:read') return {found:false};
      if(channel==='cache:get'||channel==='match:get') return null;
      if(channel==='library:lyrics') return [];
      if(channel==='net:search') return {netease:[],qq:[],kugou:[]};
      return {};
    });
    win = new BrowserWindow({width,height,show:false,frame:false,useContentSize:true,
      webPreferences:{session:isolated,preload,sandbox:true,backgroundThrottling:false}});
    const wc = win.webContents;
    wc.setAudioMuted(true);
    wc.on('console-message',({message,lineNumber,sourceId})=>{
      if(/Uncaught|SyntaxError|ReferenceError|TypeError/.test(message))
        report.errors.push([message,lineNumber,path.basename(sourceId)]);
    });
    wc.debugger.attach('1.3');
    const call = (cmd,params)=>wc.debugger.sendCommand(cmd,params);
    const ev = (fn,...args)=>wc.executeJavaScript(typeof fn==='string'?fn:'('+fn.toString()+')(...'+JSON.stringify(args)+')');
    const until = async (predicate,ms=7000)=>{
      const end=Date.now()+ms;
      while(Date.now()<end){
        if(await ev(predicate))return;
        await wait(70);
      }
      throw Error('Timed out: '+predicate);
    };
    const click = async (selector,ms=230)=>{
      await ev(s=>document.querySelector(s)?.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'}),selector);
      await wait(125);
      const pt = await ev(s=>{
        const a=document.querySelector(s);
        if(!a) return {ok:false,hit:'missing'};
        a.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
        const b=a.getBoundingClientRect(),x=b.left+b.width/2,y=b.top+b.height/2;
        const el=document.elementFromPoint(x,y);
        return {x,y,ok:a.contains(el)&&!a.disabled,hit:el?.id||el?.className};
      },selector);
      assert.ok(pt.ok,selector+' unreachable '+JSON.stringify(pt));
      const {x,y}=pt;
      await call('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});
      await wait(60);
      for(const type of ['mousePressed','mouseReleased'])
        await call('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});
      await wait(ms);
    };
    const key = async (name,code,modifiers=0)=>{
      for(const type of ['keyDown','keyUp'])
        await call('Input.dispatchKeyEvent',{type,key:name,code:name.length===1?'Key'+name.toUpperCase():name,
          text:name==='Enter'&&type==='keyDown'?'\r':'',windowsVirtualKeyCode:code,modifiers});
      await wait(210);
    };
    const activate = async selector=>{
      const active = await ev(s=>{
        const el=document.querySelector(s);
        if(!el||!el.getClientRects().length||el.disabled)return false;
        el.focus({preventScroll:true});
        el.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
        return el===document.activeElement;
      },selector);
      assert.ok(active,'Cannot focus '+selector);
      await key('Enter',13);
    };
    const type = async text=>{await call('Input.insertText',{text});await wait(280);};
    const check=(label,result,evidence)=>{
      report.checks.push({label,result,evidence});
      console.log(result?'PASS':'FAIL',label,JSON.stringify(evidence??''));
      assert.ok(result,label);
    };
    await win.loadFile(path.join(root,'src','index.html'));
    wc.send('window:firstShow');
    await until("!document.body.classList.contains('app-booting')");
    await ev('EntryMotion.finished.then(()=>true)');
    await wait(470);
    report.viewport=await ev('[innerWidth,innerHeight,devicePixelRatio]');
    console.log('viewport',report.viewport);
    await ev(()=>{
      state.tracks=Array.from({length:1600},(_,i)=>({
        id:'isle-'+i,path:'fixture/组'+(i%184)+'/样本'+i+'.flac',duration:144+i%90,lyricSongId:'offline',
        title:'泊岸 '+String(i).padStart(4,'0')+(i%13===0?' · 灯塔以北'.repeat(24):''),
        artist:'浅海来信 '+(i%153),album:'海图 '+(i%219),addedAt:100000+i
      }));
      state.current=65;
      state.autoHide=false;
      state.comfortMotion=innerWidth<1000;
      syncComfortMotion();
      state.playMode='shuffle';
      state.mine.loaded=false;
      const playlists=Array.from({length:24},(_,i)=>({
        id:'book-'+i,name:'泊岸 · 范例 '+String(i).padStart(2,'0'),
        items:i===23?[]:state.tracks.slice(i,i+(i===19?480:9)).map(({id,title,artist})=>({id,title,artist})),
        createdAt:12000+i
      }));
      localStorage.setItem('ripple-local-playlists',JSON.stringify({version:1,playlists}));
      LocalPlaylistsUI.render();
      state.libraryRowsKey='';
      renderTrackList();
      replacePlayQueue(Array.from({length:460},(_,i)=>({queueEntryId:'waiting-'+i,trackId:'isle-'+(i%110)})));
      switchView('player',{transition:false});
      syncTransportAvailability();
      return true;
    });
    await wait(460);
    const read = ()=>ev(()=>{
      const field=document.querySelector('#musicFinder input');
      const focus=document.activeElement;
      return {view:state.activeView,open:$('#musicFinder').open,step:$('#musicFinder').dataset.step,
        query:field.value,action:focus.dataset.finderAction,key:focus.dataset.key,focus:focus.id,
        top:$('#musicFinder .finder-results').scrollTop,rows:document.querySelectorAll('#musicFinder .finder-row').length};
    });
    await key('f',70,10);
    await until("$('#musicFinder').open");
    await type('泊岸');
    const preview=await read();
    check('local preview',preview.open&&preview.rows===10&&preview.query==='泊岸',preview);
    await snap('preview');
    await activate('.finder-group:first-child [data-finder-action=expand]');
    await until("$('#musicFinder').dataset.step==='all'");
    await activate('[data-finder-action=more]');
    await until("document.querySelectorAll('#musicFinder .finder-row').length===120");
    const detail='[data-key="isle-65"] + [data-finder-action=inspect]';
    await ev(s=>document.querySelector(s).scrollIntoView({block:'center',behavior:'instant'}),detail);
    await wait(320);
    const wanted=await read();
    await activate(detail);
    await activate('[data-finder-action=next]');
    await key('Escape',27);
    const restored=await read();
    check('restore detail',restored.rows===120&&restored.query==='泊岸'&&restored.action==='inspect'&&
      wanted.top>500&&Math.abs(restored.top-wanted.top)<2,{before:wanted.top,restored});
    check('encore current song',await ev("state.playQueue[0].playNext&&state.playQueue[0].trackId===state.tracks[state.current].id && new Set(state.playQueue.map(s=>s.queueEntryId)).size===461"));
    await key('Escape',27);
    check('return to overview',(await read()).action==='expand');
    await activate('.finder-group:last-child [data-finder-action=expand]');
    await ev(()=>document.querySelector('[data-key="book-19"]').scrollIntoView({block:'center',behavior:'instant'}));
    await ev("new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))");
    const listOrigin=await read();
    await activate('[data-key="book-19"]');
    await wait(430);
    const pl=await ev("[$('#mineView').dataset.playlistLayout,$('#mineView').dataset.playlistScope,$('#mineView').dataset.playlistDetail,state.activeView]");
    check('playlist detail',pl.join(',')===[width<900?'page':'split','local','local','mine'].join(','),pl);
    await snap('playlist');
    await click('#pageBack');
    await until("$('#musicFinder').open");
    const back=await read();
    check('playlist to search',back.open&&back.key==='book-19'&&back.query==='泊岸'&&
      Math.abs(back.top-listOrigin.top)<2,{before:listOrigin.top,back});
    await key('Escape',27);
    await key('Escape',27);
    await wait(270);
    await click('#queueButton',460);
    await until("$('#queueDrawer').classList.contains('open')");
    await wait(450);
    await click('#queueExpand',420);
    check('expanded queue',await ev("$('#queueDrawer').hasAttribute('data-expanded')"));
    await snap('queue');
    check('queue now',await ev("$('#queueNowTitle').textContent===state.tracks[state.current].title && $('#queueList .queue-row').dataset.trackId==='isle-65'"));
    await click('#queueSavePlaylist');
    check('saved duplicate slots in order',await ev(()=>{
      const ids=[state.tracks[state.current].id,...state.playQueue.map(t=>t.trackId)];
      return JSON.stringify(ids)===JSON.stringify(LocalPlaylistsUI.read().at(-1).items.map(t=>t.id));
    }));
    await click('#queueMulti',440);
    await click('#queueList article:nth-child(1) .queue-select');
    await click('#queueList article:nth-child(2) .queue-select');
    const saved=await ev("JSON.stringify(state.playQueue)");
    await click('#queueRemoveSelected');
    check('remove just two occurrences',await ev("state.playQueue.length===459&&state.playQueue[0].queueEntryId==='waiting-1'"));
    await click('#queueUndo',400);
    check('undo selection',await ev("JSON.stringify(state.playQueue)")===saved);
    await click('#queueClear');
    check('empty queue',await ev("!state.playQueue.length&&!$('#queueList .queue-row')"));
    await click('#queueUndo');
    check('undo clear',await ev("JSON.stringify(state.playQueue)")===saved);
    await click('#queueClose',450);
    check('focus returns',await ev("document.activeElement.id==='queueButton'"));
    check('no online lookup',!report.ipc.length&&!report.network.length,report.ipc.slice(0,6));
    await click('#duetFind');
    await type('泊岸');
    await click('#musicFinder footer button',650);
    const issued=report.ipc.filter(([ch])=>ch==='net:search');
    const sources=await ev('SourceCatalog.mixed.slice().sort()');
    check('explicit online request',issued.length>0&&issued.every(([,q])=>q==='泊岸')&&
      issued.map(([, ,source])=>source).sort().join()===sources.join(),issued);
    await click('#pageBack');
    await until("$('#musicFinder').open");
    const fromOnline=await read();
    check('online to search',fromOnline.open&&fromOnline.query==='泊岸'&&fromOnline.action==='online',fromOnline);
    check('no extra requests on return',issued.length===report.ipc.filter(([ch])=>ch==='net:search').length);
    await key('Escape',27);
    await until("!$('#musicFinder').open");
    // Use the same privacy event as the application. Also cover an input
    // that has yet to reach the 85 ms queue debounce.
    const privacy=await ev(async()=>{
      const enter=(selector,value)=>{
        const field=document.querySelector(selector);
        field.value=value;
        field.dispatchEvent(new InputEvent('input',{bubbles:true}));
      };
      const before=JSON.stringify(state.playQueue);
      const values=()=>[$('#librarySearch').value,$('#playlistSearch').value,$('#queueSearch').value,state.queueQuery];
      ExperienceTools.setPrivate(true,false);
      enter('#librarySearch','泊岸 1301');
      enter('#playlistSearch','范例 16');
      enter('#queueSearch','泊岸 0020');
      const pending=$('#queueList').getAttribute('aria-busy');
      const populated=values().slice(0,3).every(Boolean);
      ExperienceTools.setPrivate(false,false);
      await new Promise(done=>setTimeout(done,260));
      return {populated,pending,empty:values().every(v=>!v),busy:$('#queueList').hasAttribute('aria-busy'),
        queueUnchanged:JSON.stringify(state.playQueue)===before};
    });
    check('private filters leave no pending query',privacy.populated&&privacy.pending==='true'&&
      privacy.empty&&!privacy.busy&&privacy.queueUnchanged,privacy);
    check('no real requests or errors',!report.network.length&&!report.errors.length,report.errors);
  }
  app.whenReady().then(run).catch(async e=>{
    report.failure=e.message;
    console.error(e,report.errors);
    if(win)await snap('failure').catch(()=>{});
  }).finally(()=>{
    fs.writeFileSync(path.join(dir,'flow.json'),JSON.stringify(report,null,2));
    app.exit(report.failure?1:0);
  });
}
