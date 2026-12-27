'use strict';
// node src/services/music/test/parallel-listening-history-flow.cjs wide|compact|dpi2|large [--baseline]
// Real renderer, preload and gestures. No Ripple main process, services, accounts or external media.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {spawnSync, execFileSync} = require('node:child_process');
const root = path.resolve(__dirname, '../../../..');
const home = path.join(root, 'work', 'parallel-listening-history-79', 'flow');
const sizes = {wide: [1480,860,1], compact: [820,620,1.5], dpi2: [820,620,2], large: [2560,1368,1]};
const baseRef = '9d9b956b5c5e81fb78c5bdd45ab25dc27d885818';
const modules = ['daily-picks.js','daily-picks.css','listening-stats-core.js','listening-stats-ui.js',
  'smart-playlist-core.js','smart-playlists.js'];
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

if (!process.versions.electron) {
  const mode = process.argv.slice(2).find(a => Object.hasOwn(sizes,a)) || 'wide';
  const baseline = process.argv.includes('--baseline');
  fs.mkdirSync(home, {recursive:true});
  const dir = fs.mkdtempSync(path.join(home,(baseline?'before-':'after-')+mode+'-'));
  const env = {...process.env, TEMP:dir, TMP:dir, TMPDIR:dir, APPDATA:dir, LOCALAPPDATA:dir,
    HISTORY_VIEW:mode, HISTORY_BASE:baseline?'1':'0'};
  delete env.ELECTRON_RUN_AS_NODE;
  console.log(dir);
  const result = spawnSync(require('electron'),['--disable-background-networking','--mute-audio',
    '--user-data-dir='+dir,'--force-device-scale-factor='+sizes[mode][2],__filename],
    {cwd:root,env,stdio:'inherit',windowsHide:true,timeout:180000});
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} else {
  const {app, BrowserWindow, ipcMain, session} = require('electron');
  const {TEMP:dir,HISTORY_VIEW:mode,HISTORY_BASE:before} = process.env;
  assert.equal(path.dirname(dir),home);
  const [width,height] = sizes[mode];
  const baseline = before === '1';
  app.setPath('userData',dir);
  app.setPath('sessionData',dir);
  const log = {mode,baseline,checks:[],errors:[],blocked:[],charts:[],permissions:[],intercepted:[]};
  let win;
  const check = (name,pass,actual) => {
    log.checks.push({name,pass:!!pass,actual});
    console.log(pass?'ok':'FAIL',name,JSON.stringify(actual));
  };
  async function run() {
    const isolated = session.fromPartition('history-'+path.basename(dir));
    isolated.setPermissionCheckHandler(()=>false);
    isolated.setPermissionRequestHandler((_,type,cb)=>{log.permissions.push(type);cb(false);});
    isolated.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']},
      (req,cb)=>{log.blocked.push(req.resourceType);cb({cancel:true});});
    const preload = path.join(root,'src','preload.js');
    const channels = new Set([...fs.readFileSync(preload,'utf8').matchAll(/ipcRenderer\.invoke\('([^']+)'/g)].map(m=>m[1]));
    for (const channel of channels) ipcMain.handle(channel,(_,data)=>{
      if (channel==='library:read') return {found:false};
      if (channel==='app:version') return '8.100.79';
      if (channel==='match:get'||channel==='cache:get') return null;
      if (channel==='library:lyrics') return [];
      if (channel==='net:playlistTracks') {
        log.charts.push(data.id);
        return {tracks:Array.from({length:12},(_,i)=>({id:'c'+i,platform:'netease',
          title:'蓝色试纸 '+(i+1),artist:'试音员',duration:90+i}))};
      }
      if (channel==='room:mic') log.permissions.push(channel);
      return {};
    });
    win = new BrowserWindow({width,height,frame:false,show:false,useContentSize:true,
      webPreferences:{session:isolated,preload,sandbox:true,backgroundThrottling:false}});
    const wc = win.webContents;
    wc.setAudioMuted(true);
    wc.on('console-message',({message,lineNumber,sourceId})=>{
      if (/Uncaught|SyntaxError|ReferenceError|TypeError/.test(message))
        log.errors.push([message,lineNumber,path.basename(sourceId)]);
    });
    wc.debugger.attach('1.3');
    const send = (method,params)=>wc.debugger.sendCommand(method,params);
    if (baseline) {
      // Serve only these six files from the release commit, without changing any files on disk.
      const bodies = new Map(modules.map(name=>[name,execFileSync('git',['show',baseRef+':src/'+name],
        {cwd:root,windowsHide:true}).toString('base64')]));
      wc.debugger.on('message',(_,method,p)=>{
        if (method!=='Fetch.requestPaused') return;
        const name=p.request.url.split('/').pop();
        const mime=name.endsWith('.css')?'text/css':'text/javascript';
        log.intercepted.push(name);
        void send('Fetch.fulfillRequest',{requestId:p.requestId,responseCode:200,body:bodies.get(name),
          responseHeaders:[{name:'Content-Type',value:mime+'; charset=utf-8'}]});
      });
      await send('Fetch.enable',{patterns:modules.map(name=>({urlPattern:'*/src/'+name}))});
    }
    const evaluate = (fn,...args)=>wc.executeJavaScript('('+fn.toString()+')(...'+JSON.stringify(args)+')');
    const until = async fn=>{
      const end=Date.now()+12000;
      while(Date.now()<end) {
        if (await evaluate(fn)) return;
        await wait(80);
      }
      throw Error('Timeout '+fn);
    };
    const paint = ()=>evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))));
    const snap = async name=>{
      if(name==='daily'||name==='return') {
        await until(()=>[...document.querySelectorAll('.picks article')].every(el=>Number(getComputedStyle(el).opacity)>.99));
      }
      await wait(260);
      wc.invalidate();
      await paint();
      fs.writeFileSync(path.join(dir,name+'.png'),(await wc.capturePage()).toPNG());
    };
    const click = async selector=>{
      await evaluate(s=>document.querySelector(s)?.scrollIntoView({block:'nearest',behavior:'instant'}),selector);
      await wait(120);
      const pt=await evaluate(s=>{
        const el=document.querySelector(s);
        if(!el)return {};
        const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
        const hit=document.elementFromPoint(x,y);
        return {x,y,ok:el.contains(hit)&&!el.disabled,hit:hit?.id||hit?.tagName};
      },selector);
      assert.ok(pt.ok,selector+' '+JSON.stringify(pt));
      for(const type of ['mouseMoved','mousePressed','mouseReleased'])
        await send('Input.dispatchMouseEvent',{type,x:pt.x,y:pt.y,button:type==='mouseMoved'?'none':'left',clickCount:1});
      await wait(170);
    };
    const key=async(name,code)=>{
      for (const type of ['keyDown','keyUp']) await send('Input.dispatchKeyEvent',{type,key:name,code:name,
        windowsVirtualKeyCode:code,text:type==='keyDown'&&name==='Enter'?'\r':''});
      await wait(120);
    };
    await win.loadFile(path.join(root,'src','index.html'));
    wc.send('window:firstShow');
    await until(()=>!document.body.classList.contains('app-booting'));
    await evaluate(()=>EntryMotion.finished.then(()=>true));
    await until(()=>!document.elementFromPoint(innerWidth/2,innerHeight/2)?.closest('#startupLoader'));
    if(baseline) assert.deepEqual([...new Set(log.intercepted)].sort(),modules.slice().sort());
    log.viewport=await evaluate(()=>[innerWidth,innerHeight,devicePixelRatio]);
    console.log('viewport',log.viewport);
    await evaluate(()=>{
      // Use the local calendar; only this isolated renderer sees the artificial date.
      const Native=Date;
      window.fixtureTime=new Native(2028,1,29,20,15).getTime();
      window.Date=class extends Native {
        constructor(...args){super(...(args.length?args:[window.fixtureTime]));}
        static now(){return window.fixtureTime;}
      };
      Object.defineProperty(navigator,'onLine',{value:true,configurable:true});
      state.autoHide=false;
      state.comfortMotion=innerWidth<1000;
      syncComfortMotion();
      state.tracks=[];state.current=-1;
      state.onlineSource='mix';
      switchView('online',{transition:false});
      OnlineWorkspace.select('discover',{animate:false});
      SourceBrowser.sync();
    });
    await until(()=>!!document.querySelector('#sourceHome [data-open-chart]'));
    check('empty library does not request a chart',log.charts.length===0,log.charts.length);
    await click('#sourceHome [data-open-chart]');
    await until(()=>DailyPicks.inspect().tab==='hot');
    check('explicit chart uses a single fixture request',log.charts.length===1,log.charts.length);
    await click('[data-shelf="picks"]');
    await wait(220);
    const empty=await evaluate(()=>DailyPicks.inspect());
    check('empty local tab stays local',empty.tab==='picks'&&!empty.count&&!empty.pending,empty);
    await evaluate(()=>{
      // An in-memory mono PCM buffer of digital silence. No local media or device input.
      const frames=8000*60;
      const wav=new Uint8Array(44+frames),dv=new DataView(wav.buffer);
      wav.fill(128,44);
      for(const [offset,tag] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])wav.set(new TextEncoder().encode(tag),offset);
      for(const [k,v] of [[4,frames+36],[16,16],[24,8000],[28,8000],[40,frames]])dv.setUint32(k,v,true);
      for(const [k,v] of [[20,1],[22,1],[32,1],[34,8]])dv.setUint16(k,v,true);
      const url=URL.createObjectURL(new Blob([wav],{type:'audio/wav'}));
      const titles=['停靠在星光以前','雨天书简','斜阳候车厅','山风的刻度','水边的放映室','留一盏青灯',
        '沿着石阶去看海','黑板上最后一笔','纸船经过码头','玻璃屋的清晨','归途有风','晚班渡船',
        '木窗和月牙','巷尾的矮墙','明信片的背面','薄荷夜航','叶脉上的桥','第七列慢车','橘红沙滩'];
      const local=titles.map((title,i)=>({id:'f'+i,artist:['青苔合奏团','灰蓝工作室','遥山','阿弦','六月的桨'][i%5],
        title,genre:i%2?['合成器','民谣']:['原声','氛围'],album:'星光入港',path:'fixture/'+i+'.wav',
        addedAt:Date.now()-50000+i,lyricSongId:'offline',duration:60,url}));
      state.tracks=[...local,{...local[1],id:'private',source:'webdav',path:'',title:'仅在远端'},
        {...local[1],id:'gone',title:'来源已移除',sourceUnavailable:true}];
      state.liked=new Set(['f0','f1','f5','f10','f15','private','gone']);
      state.radioBlocked=new Set(['f18']);
      invalidateLibraryRows();
      renderTrackList();
      replacePlayQueue(['f8','f8']);
      SourceBrowser.sync();
      DailyPicks.refresh(true);
    });
    await until(()=>DailyPicks.inspect().count===18);
    const shelf=()=>evaluate(()=>[...document.querySelectorAll('.picks [data-listen]')].map(el=>el.dataset.trackId));
    const first=await shelf();
    await snap('daily');
    const deck=await evaluate(()=>{const el=document.querySelector('.picks');return [el.clientWidth,el.scrollWidth];});
    check('daily shelf fits its container',deck[1]<=deck[0]+1,deck);
    await click('.picks [data-turn]');
    const second=await shelf();
    check('next page is distinct',second.length>0&&second.every(id=>!first.includes(id)),[first,second]);
    await click('[data-shelf="hot"]');
    await until(()=>DailyPicks.inspect().tab==='hot');
    await click('[data-shelf="picks"]');
    const back=await shelf();
    await snap('return');
    check('return from chart keeps the local page',JSON.stringify(back)===JSON.stringify(second),back);
    await evaluate(()=>{switchView('library',{transition:false});switchView('online',{transition:false});});
    await wait(350);
    const returned=await shelf();
    check('return from library keeps the same songs',JSON.stringify(returned)===JSON.stringify(back),returned);
    const queue=()=>evaluate(()=>state.playQueue.map(s=>s.trackId));
    const events=()=>evaluate(()=>JSON.parse(localStorage.getItem('ripple-listening-log')||'{"events":[]}').events);
    const stamp=()=>evaluate(()=>({recent:state.recentTracks,history:localStorage.getItem('ripple-listening-log'),
      current:localStorage.getItem('ripple-current-track')}));
    await click('.picks [data-group]');
    await until(()=>!audio.paused&&audio.currentTime>0);
    const group=await queue(),current=await evaluate(()=>state.tracks[state.current]?.id);
    check('group begins with selected song and retains both old queue occurrences',
      current===returned[0]&&JSON.stringify(group)===JSON.stringify([...returned.slice(1),'f8','f8']),{current,group});
    const initial=await events();
    check('one group start records only one play',initial.length===1&&initial[0].id===current,initial.length);
    await evaluate(()=>{audio.pause();ExperienceTools.setPrivate(true,false);});
    const original=await stamp();
    await evaluate(()=>{
      window.fixtureTime+=60000;
      selectTrack(3,true);
    });
    await until(()=>!audio.paused&&audio.currentTime>0);
    await evaluate(()=>audio.pause());
    const guarded=await stamp();
    check('private selection preserves history and recent tracks',JSON.stringify(guarded)===JSON.stringify(original),
      await evaluate(()=>[ExperienceTools.privateMode(),DailyPicks.inspect().privacy]));
    await evaluate(()=>{ListeningStatsUI.record(state.tracks[3]);});
    check('private direct callback does not write a play',JSON.stringify(await stamp())===JSON.stringify(original),(await events()).length);
    await evaluate(()=>{
      ExperienceTools.setPrivate(false,false);
      // Use the same track on both runs, even when the original shelf returns to page one.
      const starter=state.tracks[1];
      const event=(t,ms)=>({id:t.id,title:t.title,artist:t.artist,t:ms});
      const days=[1,0,3,6,0,2,4,1,0,5,3,2,0];
      const history=days.flatMap((count,day)=>Array.from({length:count},(_,i)=>
        event(state.tracks[(day+i)%8],new Date(2028,1,16+day,12,i).getTime())));
      const first=event(starter,JSON.parse(localStorage.getItem('ripple-listening-log')).events[0].t);
      localStorage.setItem('ripple-listening-log',JSON.stringify({version:1,events:[...history,first,first]}));
      window.fixtureTime=new Date(2028,2,1,0,0,0,100).getTime();
      ListeningStatsUI.record(starter);
      switchView('library',{transition:false});
      FeatureStudios.visit('statsStudio');
    });
    await wait(300);
    const charts=()=>evaluate(()=>({
      labels:[...document.querySelectorAll('#statsBars button')].slice(-2).map(el=>el.getAttribute('aria-label')),
      heights:[...document.querySelectorAll('#statsBars button')].slice(-3).map(el=>el.querySelector('i')?.getBoundingClientRect().height||0),
      total:document.querySelector('#statsSummary strong').innerText,
      range:document.getElementById('statsRange').innerText,
      daily:document.querySelectorAll('#statsBars button').length,
      weeks:document.querySelectorAll('#statsHeatmap button').length,
      focus:document.activeElement.dataset.day,
      active:document.querySelectorAll('#statsCharts [aria-pressed=true]').length
    }));
    const bars=await charts();
    check('Feb 29 duplicate collapses and Mar 1 new play remains',bars.daily===14&&bars.weeks===84&&
      bars.labels[0].includes('02-29')&&bars.labels[1].includes('03-01')&&bars.labels.every(x=>x.includes('1 次'))&&+bars.total===29,bars);
    check('zero day has no visible bar',bars.heights[0]===0,bars.heights);
    const fiveSix=await evaluate(()=>['2028-02-25','2028-02-19'].map(day=>
      document.querySelector('#statsBars [data-day="'+day+'"] i').getBoundingClientRect().height));
    check('five and six plays have proportional bars',Math.abs(fiveSix[0]/fiveSix[1]-5/6)<.015,fiveSix);
    await until(()=>!document.getElementById('toast').classList.contains('show'));
    await snap('stats');
    await evaluate(()=>document.querySelector('#statsBars button:last-child').focus());
    await key('ArrowLeft',37);
    await key('Enter',13);
    const selected=await charts();
    check('keyboard selects the same leap day on both charts',selected.focus==='2028-02-29'&&selected.active===2,selected);
    await evaluate(()=>{window.fixtureTime+=1;ListeningStatsUI.record(state.tracks[1]);});
    await wait(100);
    const live=await charts();
    check('new play updates totals without losing date focus',+live.total===+selected.total+1&&live.focus===selected.focus&&
      live.active===2&&live.range===selected.range,live);
    await click('#statsAllDays');
    const gone=await evaluate(()=>{
      const button=document.querySelector('#statsTopTracks button');
      const row=state.tracks.find(t=>t.id===button.dataset.trackId);
      const current=state.current;
      row.sourceUnavailable=true;
      button.click();
      const result={view:state.activeView,unchanged:current===state.current};
      delete row.sourceUnavailable;
      if(state.activeView!=='library')switchView('library',{transition:false});
      FeatureStudios.visit('statsStudio');
      return result;
    });
    check('unavailable ranked track keeps the stats page',gone.view==='library'&&gone.unchanged,gone);
    await click('#statsBack');
    check('stats back clears hidden ranks',await evaluate(()=>document.querySelector('#statsStudio').hidden&&
      !document.querySelector('#statsTopTracks').childElementCount),await evaluate(()=>document.activeElement.id));
    await evaluate(()=>{FeatureStudios.visit('smartStudio');});
    const form=async (limit,fill=false)=>{
      await evaluate((number,fill)=>{
        const field=(id,value)=>{
          const el=document.getElementById(id);
          el.value=value;
          el.dispatchEvent(new Event('input',{bubbles:true}));
        };
        if(fill){
          field('smartName','午夜来信');
          field('smartText','星光');
          field('smartGenre','民谣');
          document.getElementById('smartLiked').checked=true;
        }
        field('smartLimit',number);
      },limit,fill);
      await paint();
      return evaluate(()=>({count:document.querySelector('#smartMatchCount').innerText,names:document.querySelector('#smartMatchTitles').innerText,
        locked:document.querySelector('#smartPreview').disabled&&document.querySelector('#smartListen').disabled}));
    };
    const bad=await form(501,true);
    await evaluate(()=>document.getElementById('smartMatchCount').scrollIntoView({block:'nearest',behavior:'instant'}));
    await until(()=>!document.getElementById('toast').classList.contains('show'));
    await snap('invalid');
    const oldQueue=await queue();
    await evaluate(()=>document.getElementById('smartPreview').click());
    check('invalid limit protects the existing queue',bad.locked&&JSON.stringify(oldQueue)===JSON.stringify(await queue()),bad);
    const valid=await form(500);
    check('local + album + genre + liked excludes unavailable and remote tracks',
      !valid.locked&&!valid.names.includes('仅在远端')&&!valid.names.includes('来源已移除')&&valid.count.includes('3'),valid);
    await snap('smart');
    const layout=await evaluate(()=>['#smartStudio .feature-body','#smartForm','#smartStudio .smart-matches'].map(s=>{
      const el=document.querySelector(s);
      return el.scrollWidth-el.clientWidth;
    }));
    check('smart filters and feedback fit the width',layout.every(n=>n<=1),layout);
    await click('#smartPreview');
    const preview=await queue();
    const active=await evaluate(()=>state.tracks[state.current].id);
    check('replace preserves current and follows library order',preview.join(',')==='f1,f5,f15'&&active==='f3',{preview,active});
    await form(1);
    await click('#smartSave');
    await until(()=>!!document.querySelector('#smartRules [data-play]'));
    const count=(await events()).length;
    await evaluate(()=>{window.fixtureTime+=60000;});
    await click('#smartRules [data-play]');
    await until(()=>!audio.paused&&audio.currentTime>0);
    const saved=await evaluate(()=>{audio.pause();return {id:state.tracks[state.current].id,pending:state.playQueue.length};});
    check('saved one-song rule starts first track with no pending and one new record',
      saved.id==='f1'&&!saved.pending&&(await events()).length===count+1,saved);
    await evaluate(()=>{switchView('online',{transition:false});});
    await until(()=>DailyPicks.inspect().day==='2028-03-01');
    const today=await shelf();
    check('new calendar day reaches daily shelf',today.length===first.length&&today.join()!==first.join(),
      await evaluate(()=>DailyPicks.inspect()));
    check('no external requests, permission prompts or renderer errors',
      !log.blocked.length&&!log.permissions.length&&!log.errors.length,[log.blocked,log.permissions,log.errors]);
  }
  app.whenReady().then(run).catch(async e=>{
    log.failure=e.stack;
    console.error(e,log.errors);
    if(win)fs.writeFileSync(path.join(dir,'failure.png'),(await win.webContents.capturePage()).toPNG());
  }).finally(()=>{
    fs.writeFileSync(path.join(dir,'flow.json'),JSON.stringify(log,null,2));
    const failures=log.checks.filter(c=>!c.pass).length;
    console.log(log.checks.length+' checks, '+failures+' differences');
    app.exit(log.failure||(!baseline&&failures)?1:0);
  });
}
