'use strict';
const {app,BrowserWindow,screen,ipcMain,powerMonitor}=require('electron');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
module.exports=function installStageOutput(getHost,diagnostic){
  let target=null,active=false,displayId=null,token=0,previousThrottle,health=null;
  const entry=path.join(__dirname,'stage-view.html');
  const mainURL=pathToFileURL(path.join(__dirname,'index.html')).href;
  const host=()=>{const w=getHost();return w&&!w.isDestroyed()?w.webContents:null;};
  const owner=e=>e.sender===host()&&e.senderFrame===e.sender.mainFrame&&e.senderFrame.url===mainURL;
  const status=()=>({active,displayId,token,health});
  function announce(reason){
    const wc=host();if(wc&&!wc.isDestroyed())wc.send('stage:state',{...status(),reason});
  }
  function close(reason='closed'){
    const win=target;target=null;active=false;displayId=null;health=null;
    const wc=host();
    if(wc&&!wc.isDestroyed()&&previousThrottle!==undefined)wc.setBackgroundThrottling(previousThrottle);
    previousThrottle=undefined;
    if(win&&!win.isDestroyed())win.destroy();
    if(win)announce(reason);
  }
  function screens(){
    const current=screen.getDisplayMatching(getHost().getBounds());
    return screen.getAllDisplays().map((d,i)=>({id:d.id,label:d.label||'屏幕 '+(i+1),
      width:Math.round(d.size.width*d.scaleFactor),height:Math.round(d.size.height*d.scaleFactor),
      x:d.bounds.x,y:d.bounds.y,current:d.id===current.id}));
  }
  async function open(id){
    const display=id===null?null:screen.getAllDisplays().find(d=>d.id===id);
    if(id!==null&&(!display||screens().find(d=>d.id===id)?.current))throw Error('Screen unavailable');
    close();token++;displayId=id;
    const preview={width:880,height:526,minWidth:420,minHeight:296};
    const win=target=new BrowserWindow({...(display?display.bounds:preview),show:false,
      title:display?'Ripple · 副屏演出':'Ripple · 窗口预演',frame:!display,resizable:!display,
      autoHideMenuBar:true,skipTaskbar:diagnostic,backgroundColor:'#0b0e17',
      webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false,
        partition:'ripple-stage-'+token,preload:path.join(__dirname,'stage-present-preload.js')}});
    const wc=win.webContents;
    wc.setAudioMuted(true);win.setMenu(null);
    wc.session.setPermissionRequestHandler((_wc,_perm,done)=>done(false));
    wc.setWindowOpenHandler(()=>({action:'deny'}));
    wc.on('will-navigate',e=>e.preventDefault());
    wc.on('before-input-event',(event,input)=>{
      if(input.type==='keyDown'&&input.key==='Escape'&&win===target){event.preventDefault();close();}
    });
    win.on('closed',()=>{if(win===target)close();});
    wc.on('render-process-gone',()=>{if(win===target)close('failed');});
    try{
      await win.loadFile(entry);
      // Loading can outlive a cancellation, a display change or a new request.
      if(win!==target)return null;
      if(!host()){close();return null;}
      if(display){
        const live=screen.getAllDisplays().find(d=>d.id===id);
        if(!live){close('removed');return null;}
        if(screen.getDisplayMatching(getHost().getBounds()).id===id){close('unavailable');return null;}
        win.setBounds(live.bounds);
        win.setFullScreen(true);
      }
      if(diagnostic)win.setPosition(64+Math.max(...screen.getAllDisplays().map(d=>d.bounds.x+d.bounds.width)),950);
      win.showInactive();
      previousThrottle=host().getBackgroundThrottling();
      host().setBackgroundThrottling(false);active=true;announce('opened');return status();
    }catch(err){
      if(target!==win)return null;
      close('failed');throw err;
    }
  }
  ipcMain.handle('stage:control',async(e,action,id)=>{
    if(!owner(e))return null;
    if(action==='list')return {...status(),screens:screens()};
    if(action==='open')return open(id);
    if(action==='close')close();
    return status();
  });
  // Only the host may publish a score. A child never gets the player bridge.
  ipcMain.on('stage:frame',(e,packet)=>{
    if(!owner(e)||!active||packet?.token!==token||!target||!Number.isFinite(packet.tick?.time))return;
    const cover=packet.snapshot?.track?.coverUrl;
    if(cover&&(!/^data:image\/(?:jpeg|png|webp|gif);base64,/i.test(cover)||cover.length>1200000))packet.snapshot.track.coverUrl='';
    target.webContents.send('stage:render',packet);
  });
  ipcMain.on('stage:health',(e,v)=>{
    if(!active||target?.webContents!==e.sender||e.senderFrame!==e.sender.mainFrame||v?.token!==token)return;
    health={};
    for(const key of ['seq','seek','time','at','index','generation','revision','interval','frame95','drift','frames','audio','quality','width','height'])
      if(Number.isFinite(v[key]))health[key]=v[key];
    health.ready=!!v.ready;health.error=!!v.error;health.style=String(v.style||'').slice(0,48);
    announce('health');
  });
  app.whenReady().then(()=>{
    screen.on('display-removed',(_e,d)=>{
      if(target&&d.id===displayId)close('removed');else announce('screens');
    });
    screen.on('display-added',()=>announce('screens'));
    screen.on('display-metrics-changed',(_e,d)=>{
      if(active&&displayId===d.id)target.setBounds(d.bounds);
      announce('screens');
    });
    powerMonitor.on('resume',()=>announce('resume'));
  });
  app.on('will-quit',()=>close());
  return {close};
};