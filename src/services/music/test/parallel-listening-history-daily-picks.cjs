'use strict';
// Standalone, offline. Run with node. The hidden renderer uses only a synthetic library.
const path=require('node:path');
const fs=require('node:fs');
const root=path.resolve(__dirname,'../../../..');
const source=name=>fs.readFileSync(path.join(root,'src',name),'utf8');
const noise=source('renderer.js').match(/function stableTrackNoise\([^]*?\n\}/)[0];
const failures=[];
function check(label,pass,details=''){
  console.log(pass?'PASS':'FAIL',label,details);
  if(!pass)failures.push(label);
}
if(!process.versions.electron){
  const {order,localDay}=require('../../../daily-picks');
  const random=Function('return '+noise)();
  const options={day:'2026-12-20',liked:new Set(),recent:[],blocked:new Set(),offline:false,privateMode:false,penalty:()=>0,random};
  const rows=Array.from({length:5000},(_,i)=>({id:'L'+i,title:'Voice '+i,artist:'Studio '+i,path:'mock/'+i}));
  const [a,b,c]=rows;
  const mixed=[a,{...a,title:'Renamed'},{...a,id:'remaster',title:' Ｖｏｉｃｅ  0 '},{...b,title:'   '},{...c,title:a.title}];
  const result=order(mixed,options);
  check('One recording per ID and normalized song, keep distinct artists, omit blank titles',
    result.length===2&&result.some(t=>t.id===c.id)&&!result.some(t=>t.title==='Renamed'),result.map(t=>t.id));
  check('Reject blank or non-string local IDs',!order([null,{...a,id:'  '},{...b,id:1}],options).length);
  const ranked=order(rows,options);
  const reversed=order([...rows].reverse(),options);
  check('Same day independent of library order including score ties',ranked.length===90&&ranked.every((t,i)=>t===reversed[i]),'first difference '+ranked.findIndex((t,i)=>t!==reversed[i]));
  const repeated=['L0',...rows.slice(1,8).map(t=>t.id),'L0'];
  const pair=order([a,b],{...options,recent:repeated,random:t=>t===a?.4:.5});
  check('Repeated history keeps the most recent occurrence',pair[0]===b,pair.map(t=>t.id));
  const fail=()=>{throw Error('Private preference access');};
  const blind=order([a,b,c],{...options,privateMode:true,liked:{has:fail},recent:null,penalty:fail,blocked:new Set(['L1'])});
  check('Private order ignores likes, history and feedback, honors blocking',blind.length===2&&!blind.includes(b));
  check('Local leap day',localDay(new Date(2028,1,29,23,59))==='2028-02-29');
  const home=path.join(root,'work','parallel-listening-history-79','daily');
  fs.mkdirSync(home,{recursive:true});
  const dir=fs.mkdtempSync(path.join(home,'fixture-'));
  const env={...process.env,TEMP:dir,TMP:dir,TMPDIR:dir,APPDATA:dir,LOCALAPPDATA:dir};
  delete env.ELECTRON_RUN_AS_NODE;
  const child=require('node:child_process').spawnSync(require('electron'),[
    '--user-data-dir='+dir,'--mute-audio','--disable-background-networking',__filename
  ],{cwd:root,env,stdio:'inherit',windowsHide:true,timeout:60000});
  if(child.error)throw child.error;
  process.exitCode=failures.length||child.status!==0?1:0;
}else{
  const {app,session,BrowserWindow}=require('electron');
  app.disableHardwareAcceleration();
  app.setPath('userData',process.env.TEMP);
  app.setPath('sessionData',process.env.TEMP);
  app.whenReady().then(async()=>{
    const isolated=session.fromPartition('daily-fixture');
    isolated.setPermissionCheckHandler(()=>false);
    isolated.setPermissionRequestHandler((_w,_p,done)=>done(false));
    const network=[];
    isolated.webRequest.onBeforeRequest({urls:['https://*/*','http://*/*','ws://*/*','wss://*/*']},(_info,done)=>{
      network.push('blocked');done({cancel:true});
    });
    const win=new BrowserWindow({show:false,width:1200,height:800,webPreferences:{session:isolated,sandbox:true}});
    const web=win.webContents;
    web.setAudioMuted(true);
    await win.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent('<!doctype html><style>*{box-sizing:border-box}[hidden]{display:none!important}</style><main id="sourceHome"></main>'));
    await web.insertCSS(source('daily-picks.css'));
    await web.executeJavaScript(noise+'\n'+source('daily-picks.js'));
    const results=await web.executeJavaScript('('+exercise.toString()+')()');
    for(const line of results)check(...line);
    check('No network requests',network.length===0);
    app.exit(failures.length?1:0);
  }).catch(error=>{console.error(error);app.exit(1);});
}

async function exercise(){
  const checks=[];
  const check=(...args)=>checks.push(args);
  const Clock=Date;
  let now=new Clock(2026,11,31,23,59,59,900).getTime(),priv=false,requests=0,penalties=0;
  window.Date=class extends Clock{
    constructor(...args){super(...(args.length?args:[now]));}
    static now(){return now;}
  };
  let timer;
  window.setTimeout=(fn,delay)=>{timer={fn,delay};return 1;};
  window.clearTimeout=()=>{timer=null;};
  const make=n=>Array.from({length:n},(_,i)=>({id:'L'+i,title:'Voice '+i,artist:'Studio '+i,duration:100+i,path:'mock/'+i}));
  Object.defineProperty(navigator,'onLine',{value:true,configurable:true});
  Object.assign(window,{
    $:s=>document.querySelector(s),motionAllowed:()=>false,formatTime:()=>'01:40',escapeHtml:s=>s,
    ExperienceTools:{privateMode:()=>priv,feedbackPenalty:()=>{penalties++;return 0;}},
    RecordArt:{artwork:()=> 'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><circle cx="4" cy="4" r="3" fill="teal"/></svg>')},
    MusicSearch:{trackAccess:()=>null},queuedTrackFromOnline:t=>({...t,id:t.platform+':'+t.id,source:t.platform}),
    MAX_PLAY_QUEUE_TRACKS:5000,selectTrack:i=>{state.current=i;},persistPlayQueue:()=>{},toast:()=>{},
    state:{playQueue:[{trackId:'keep'}],tracks:[],liked:new Set(),radioBlocked:new Set(),recentTracks:[],libraryRevision:0,current:-1,playing:false,activeView:'online',onlineSource:'mix'},
    ripple:{netTaskCancel:async()=>{},playlistTracks:async()=>{requests++;return {tracks:[{id:'mock',title:'Chart song',platform:'netease'}]};}}
  });
  const box=$('#sourceHome');
  const ids=()=>Array.from(box.querySelectorAll('[data-listen]'),b=>b.dataset.trackId);
  const api=DailyPicks;
  const click=async s=>{$(s).click();await Promise.resolve();await Promise.resolve();};
  box.style.width='960px';
  api.mount(box,'');
  api.refresh();
  await Promise.resolve();await Promise.resolve();
  check('Empty library stays local without requesting a chart',!requests&&!ids().length&&$('[data-group]').disabled&&$('[data-turn]').disabled,'requests '+requests);
  state.tracks=make(20);
  api.refresh(true);
  const first=ids();
  await click('[data-turn]');
  const second=ids();
  check('Distinct successive groups',first.length===9&&second.length===9&&!first.some(id=>second.includes(id)));
  state.recentTracks=[second[0]];
  state.tracks.push({source:'qq',id:'stream',title:'One transient stream'});
  api.leave();api.refresh();
  check('Playback and appending a stream preserve the page',ids().join()===second.join(),api.inspect().page);
  const prior=requests;
  await click('[data-shelf=hot]');
  check('Explicit chart action sends one mock request',requests===prior+1&&api.inspect().tab==='hot');
  await click('[data-shelf=picks]');
  check('Returning from charts keeps the same group',ids().join()===second.join(),api.inspect().page);
  const target=$('[data-next="3"]');
  const focused=ids()[3];
  target.focus();
  const active=[target===document.activeElement,target.matches(':focus'),focused];
  box.style.width='610px';
  api.refresh();
  check('Narrow resize retains keyboard focus on the same song and action',ids()[Number(document.activeElement.dataset.next)]===focused&&api.inspect().per===5,[...active,document.activeElement.dataset.next,ids()]);
  box.style.width='960px';
  state.tracks=make(3);state.recentTracks=[];
  state.radioBlocked=new Set(['L0']);
  api.refresh();
  state.radioBlocked.delete('L0');state.radioBlocked.add('L1');
  api.refresh();
  check('Equal-size block replacement',ids().includes('L0')&&!ids().includes('L1'),ids());
  state.radioBlocked.clear();
  state.tracks.push(make(4)[3]);
  api.refresh();
  check('New local import appears in the small library',ids().includes('L3'));
  state.tracks[3]={...state.tracks[3],id:'replacement'};
  state.libraryRevision++;
  api.refresh();
  check('In-place record replacement',ids().includes('replacement')&&!ids().includes('L3'),ids());
  state.tracks[2].sourceUnavailable=true;
  api.refresh();
  check('Newly unavailable recording leaves the shelf',!ids().includes('L2'));
  state.liked.add('L1');api.refresh();
  const old=penalties;
  state.liked.delete('L1');state.liked.add('L0');api.refresh();
  check('Equal-size like replacement updates ranking',penalties>old);
  const beforeQueue=ids();
  state.tracks.find(t=>t.id===beforeQueue[1]).sourceUnavailable=true;
  await click('[data-group]');
  check('Group skips stale tracks and preserves the old queue',state.playQueue.map(t=>t.trackId).join()===[beforeQueue[2],'keep'].join(),state.playQueue);
  state.tracks=make(25);
  api.refresh();
  const lastDay=ids(),delay=timer.delay;
  now+=101;
  timer.fn();
  check('Clock reaches the local New Year and refreshes once',api.inspect().day==='2027-01-01'&&ids().join()!==lastDay.join()&&delay<=100,delay);
  const before=penalties;
  priv=true;
  api.refresh(true);
  api.leave();api.refresh();
  check('No private learning',penalties===before&&api.inspect().privacy);
  const cramped=[],widths=[];
  for(const count of [1,2,3,5])for(const width of [320,416,480,610,760]){
    box.style.width=width+'px';
    state.tracks=make(count);api.refresh();
    const hero=$('.pick-hero'),title=hero.querySelector('strong'),next=hero.querySelector('[data-next]');
    const rect=x=>x.getBoundingClientRect();
    const overlap=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
    if(width===320&&[2,3].includes(count))widths.push(title.clientWidth);
    if(box.scrollWidth>width+1||title.clientWidth<70||overlap(rect(title),rect(next))||overlap(rect(title),rect(hero.querySelector('.pick-toggle'))))cramped.push([count,width,title.clientWidth]);
  }
  check('Title and controls fit on 20 small shelves',!cramped.length,JSON.stringify({cramped,widths}));
  return checks;
}
