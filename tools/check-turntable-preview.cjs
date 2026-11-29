'use strict';
const {app,BrowserWindow}=require('electron'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),out=path.join(root,'outputs/ripple-turntable-3d'),report={ok:false,checks:[],errors:[]};
app.setPath('userData',process.env.RIPPLE_PREVIEW_PROFILE);app.commandLine.appendSwitch('disable-features','CalculateNativeWinOcclusion');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function check(ok,name,data){report.checks.push({ok:!!ok,name,data});if(!ok)throw Error(name);}
app.whenReady().then(async()=>{
 const win=new BrowserWindow({width:1440,height:960,show:true,backgroundColor:'#ece9df',webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}}),web=win.webContents;
 web.on('console-message',(_event,level,message)=>{if(level===3)report.errors.push(message.slice(0,1000));});
 const ev=code=>web.executeJavaScript(code,true);
 const capture=async name=>{await sleep(450);fs.writeFileSync(path.join(out,name+'.png'),(await web.capturePage()).toPNG());};
 const click=async id=>{const p=await ev(`(()=>{const e=document.getElementById(${JSON.stringify(id)}),r=e.getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)};})()`);web.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...p});web.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,...p});await sleep(200);};
 try{
  await win.loadFile(path.join(out,'Ripple-RP02-preview.html'));
  const initial=await ev('(async()=>{const end=performance.now()+20000;while(!window.turntablePreview&&performance.now()<end)await new Promise(r=>setTimeout(r,100));return window.turntablePreview?.inspect()||{error:document.getElementById("error").textContent};})()');
  check(initial.ready&&initial.meshes>100&&initial.triangles>10000,'Offline file initializes actual WebGL geometry',initial);await capture('RP02-light');
  await click('spin');const before=await ev('turntablePreview.model.record.rotation.y');await sleep(400);check(await ev('turntablePreview.inspect().spinning')&&Math.abs(await ev('turntablePreview.model.record.rotation.y')-before)>.1,'Native preview button starts actual disc rotation');await click('spin');
  await click('lift');check(await ev('turntablePreview.inspect().lift')===1,'Native lift button raises the actual arm');await click('lift');
  await ev('document.getElementById("progress").value="65";document.getElementById("progress").dispatchEvent(new Event("input"));');check(await ev('turntablePreview.inspect().progress')===.65,'Preview needle range drives model pose');
  const camera=await ev('turntablePreview.camera.position.toArray()');web.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,x:230,y:430});web.sendInputEvent({type:'mouseMove',button:'left',buttons:['left'],x:360,y:475});web.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,x:360,y:475});await sleep(450);const moved=await ev('turntablePreview.camera.position.toArray()');check(moved.some((n,i)=>Math.abs(n-camera[i])>.01),'Native drag changes real 3D viewpoint',{camera,moved});await capture('RP02-angle');
  await click('theme');check(await ev('turntablePreview.inspect().theme')==='dark','Native theme control updates model and scene');await capture('RP02-dark');
  check(await ev('document.querySelectorAll("audio,video").length')===0,'Standalone preview does not create a second player');check(!report.errors.length,'No preview renderer errors',report.errors);report.ok=true;
 }catch(error){report.error=error.stack;process.exitCode=1;}finally{fs.writeFileSync(path.join(out,'preview-native-qa.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));win.destroy();app.quit();}
}).catch(error=>{console.error(error);app.exit(1);});
