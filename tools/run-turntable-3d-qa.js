'use strict';
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const asar=require('@electron/asar');
const {fileURLToPath,pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),[exeArg='node_modules/electron/dist/electron.exe',outArg='artifacts/qa-3d/source',size='common']=process.argv.slice(2);
const sourceRoot=process.env.RIPPLE_QA_SOURCE_ROOT?path.resolve(process.env.RIPPLE_QA_SOURCE_ROOT):root;
const exe=path.resolve(exeArg),out=path.resolve(outArg),conditions=size==='short'?[1180,660]:size==='960'?[960,820]:size==='1180'?[1180,860]:[1440,900];
fs.mkdirSync(out,{recursive:true});
// A new isolated profile for each run; only this run's restart reuses it.
const profile=path.join(out,'profiles',Date.now()+'-'+crypto.randomUUID());
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let child,ws,seq=0,port,log='',requests=new Map();
const report={ok:false,checks:[],screenshots:[],errors:[],conditions,profile,boundaries:['Real local playback uses synthetic WAV files. Cover images and album titles are original QA fixtures. QQ/Kugou account login is not performed; platform responses in automated regressions are fixtures.']};
function assert(ok,name,data){report.checks.push({name,ok:Boolean(ok),...(data?{data}:{})});if(!ok)throw Error(name);}
function call(method,params={}){return new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{requests.delete(id);reject(Error('Inspector timeout: '+method));},20000);requests.set(id,{resolve:v=>{clearTimeout(timer);resolve(v);},reject:e=>{clearTimeout(timer);reject(e);}});ws.send(JSON.stringify({id,method,params}));});}
async function evaluate(expression){if(/\bawait ListeningDesign\.go/.test(expression)&&!expression.startsWith('(async()=>'))expression='(async()=>{'+expression+'})()';const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;}
async function capture(name,delay=360){await wait(delay);const r=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(r.data,'base64'));report.screenshots.push(name+'.png');}
async function click(selector){const parents=await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing '+${JSON.stringify(selector)});const a=[];for(let p=e.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS'&&!p.open&&!(e.tagName==='SUMMARY'&&e.parentElement===p)){if(!p.id)p.id='qa-menu-'+Math.random().toString(36).slice(2);a.unshift('#'+p.id+' > summary');}return a;})()`);for(const parent of parents)await click(parent);const point=await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView({block:'nearest',inline:'nearest'});const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,h=document.elementFromPoint(x,y);return{x,y,hit:h===e||e.contains(h),tag:h?.outerHTML.slice(0,240),pointer:getComputedStyle(e).pointerEvents,inert:e.closest('[inert]')?.id};})()`);assert(point.hit,'Native pointer reaches '+selector,point);const r={x:point.x,y:point.y};await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...r});await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...r});await wait(180);}
async function start(){
  const server=net.createServer();await new Promise(r=>server.listen(40000+Math.floor(Math.random()*18000),'127.0.0.1',r));port=server.address().port;await new Promise(r=>server.close(r));
  const env={...process.env,RIPPLE_STARTUP_METRICS:'1',RIPPLE_CAPTURE_WIDTH:String(conditions[0]),RIPPLE_CAPTURE_HEIGHT:String(conditions[1])};delete env.ELECTRON_RUN_AS_NODE;delete env.RIPPLE_CAPTURE_PATH;delete env.RIPPLE_CAPTURE_EVAL;
  child=spawn(exe,[...(path.basename(exe).toLowerCase()==='electron.exe'?[sourceRoot]:[]),'--user-data-dir='+profile,'--remote-debugging-port='+port,'--force-device-scale-factor=1','--disable-features=CalculateNativeWinOcclusion'],{env,windowsHide:true});
  child.on('error',e=>report.errors.push(e.message));for(const s of [child.stdout,child.stderr])s.on('data',x=>log+=x);
  let page;
  for(let i=0;i<200;i++){try{const pages=await(await fetch(`http://127.0.0.1:${port}/json/list`,{signal:AbortSignal.timeout(600)})).json();page=pages.find(p=>p.url.endsWith('/src/index.html'));if(page)break;}catch{}await wait(100);}
  if(!page)throw Error('Native inspector unavailable');
  ws=new WebSocket(page.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
  ws.onmessage=e=>{const m=JSON.parse(e.data),p=requests.get(m.id);if(p){requests.delete(m.id);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result);}if(m.method==='Runtime.exceptionThrown')report.errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);};
  await call('Runtime.enable');
  await evaluate(`(async()=>{const start=performance.now();while((!document.body||document.body.classList.contains('app-booting'))&&performance.now()-start<15000)await new Promise(r=>setTimeout(r,100));if(!document.body||document.body.classList.contains('app-booting'))throw Error('Boot did not finish');Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>false});state.autoHide=false;state.autoRotate=false;closePanel();switchView('player',{transition:false});MusicSpace.setMode('immersive');})()`);
  const bootDiagnostic=await evaluate('({space:typeof MusicSpace,hidden:document.hidden,ready:document.body.className,studio:window.ListeningStudio?.ready})');
  assert(await evaluate('typeof MusicSpace === "object" && !document.hidden'),'Native app boots with shared playback views',bootDiagnostic);
  report.initialScripts=await evaluate('[...document.scripts].map(s=>s.src.split("/").at(-1))');report.startup={...(await evaluate('({shellMs:Number(localStorage.getItem("ripple-last-startup-ms")),domReadyMs:performance.getEntriesByType("navigation")[0]?.domContentLoadedEventEnd,resources:performance.getEntriesByType("resource").filter(e=>e.initiatorType==="script").map(e=>({name:e.name.split("/").at(-1),duration:e.duration,bytes:e.decodedBodySize}))})')),readyMs:Number(log.match(/STARTUP_READY_MS=(\d+)/)?.[1])||null};const runtime=await evaluate('location.href');if(runtime.includes('.asar/')&&size!=='baseline'){
    const f=fileURLToPath(runtime),archive=f.slice(0,f.indexOf('.asar')+5),hash=b=>crypto.createHash('sha256').update(b).digest('hex');let files=0;
    const visit=directory=>{for(const e of fs.readdirSync(directory,{withFileTypes:true})){const f=path.join(directory,e.name),relative=path.relative(sourceRoot,f);if(relative.replaceAll('\\','/').startsWith('src/services/music/test/'))continue;if(e.isDirectory())visit(f);else{assert(hash(asar.extractFile(archive,relative))===hash(fs.readFileSync(f)),'Packaged source matches '+relative);files++;}}};
    visit(path.join(sourceRoot,'src'));assert(!asar.listPackage(archive).some(n=>n.endsWith('/qishui.js')),'Final package has no removed provider');report.package={files,version:JSON.parse(asar.extractFile(archive,'package.json')).version,sha256:hash(fs.readFileSync(exe))};
  }
}
async function stop(){try{if(ws)await Promise.race([evaluate("ripple.windowAction('close')"),wait(800)]);}catch{}try{ws?.close();}catch{}await wait(800);child?.kill();}
(async()=>{try{await start();if(size!=='baseline'){await require('./qa-turntable-3d').run({evaluate,click,call,capture,assert,wait,report,out,root,port});await stop();await start();await require('./qa-turntable-3d').restart({evaluate,assert,wait});}assert(report.errors.length===0,'No renderer exceptions',report.errors);report.ok=true;}catch(e){report.error=e.stack;console.error(e.stack);}finally{await stop();fs.writeFileSync(path.join(out,'turntable-3d-qa.json'),JSON.stringify(report,null,2));fs.writeFileSync(path.join(out,'runtime.log'),log);console.log(JSON.stringify({ok:report.ok,checks:report.checks.length,error:report.error,output:out}));process.exitCode=report.ok?0:1;}})();
