'use strict';
// Offscreen renderer, original geometric samples and an isolated in-memory library.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../../..');
const work = path.join(root, 'work/parallel-creative-79/layout');
const read = file => fs.readFileSync(path.join(root, 'src', file), 'utf8');
if (!process.versions.electron) {
  fs.mkdirSync(work, {recursive: true});
  const profile = fs.mkdtempSync(path.join(work, 'render-'));
  const env = {...process.env, APPDATA:profile, LOCALAPPDATA:profile, TEMP:profile, TMP:profile, TMPDIR:profile};
  delete env.ELECTRON_RUN_AS_NODE;
  const child = require('node:child_process').spawnSync(require('electron'),
    ['--user-data-dir='+profile, '--disable-background-networking', '--mute-audio', __filename],
    {cwd:root,env,windowsHide:true,stdio:'inherit',timeout:90000});
  if (child.error) throw child.error;
  process.exitCode = child.status ?? 1;
} else {
  const {app, BrowserWindow, session} = require('electron');
  const dir = process.env.TEMP;
  assert.equal(path.dirname(dir), work);
  app.setPath('userData', dir);
  app.setPath('sessionData', dir);
  app.disableHardwareAcceleration();
  app.whenReady().then(async () => {
    const isolated = session.fromPartition('creative-layout');
    isolated.setPermissionCheckHandler(() => false);
    isolated.setPermissionRequestHandler((_wc, _permission, done) => done(false));
    isolated.webRequest.onBeforeRequest({urls:['https://*/*','http://*/*']}, (_d, cb) => cb({cancel:true}));
    const win = new BrowserWindow({show:false,width:1480,height:860,frame:false,useContentSize:true,
      webPreferences:{session:isolated,offscreen:true,backgroundThrottling:false,sandbox:true}});
    const web = win.webContents;
    web.setAudioMuted(true);
    const links = read('index.html').match(/<link rel="stylesheet" href="[^"]+\.css"[^>]*>/g).join('\n');
    const base = require('node:url').pathToFileURL(path.join(root, 'src')+path.sep);
    const fixture = path.join(dir,'studio.html');
    fs.writeFileSync(fixture, '<!doctype html><html lang="zh-CN" data-theme="light"><meta charset="utf-8">'+
      '<base href="'+base+'">'+links+'<body data-design="glass" data-finish="clear" data-material="liquid"></body>');
    await win.loadFile(fixture);
    const run = code => web.executeJavaScript(code);
    const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
    for (const file of ['creative-core', 'creative-layout', 'creative-studio']) await run(read(file+'.js'));
    await run('('+setup.toString()+')()');
    await run('CreativeStudio.open()');
    web.debugger.attach('1.3');
    const logs=[];
    const input=(action,params)=>web.debugger.sendCommand('Input.'+action,params);
    const mouse=async (type,x,y,buttons=0)=>{
      await input('dispatchMouseEvent',{type,x,y,button:'left',buttons,clickCount:1});
      await wait(35);
    };
    async function key(key,windowsVirtualKeyCode){
      for(const type of ['rawKeyDown','keyUp'])await input('dispatchKeyEvent',{type,key,code:key,windowsVirtualKeyCode});
      await wait(60);
    }
    async function drag(cancel){
      const [x,y,w,h]=await run('measure().preview');
      const startX=x+w/2,startY=y+h/2;
      await mouse('mousePressed',startX,startY,1);
      assert(await run('$("#creativePreview").hasAttribute("data-dragging")'));
      await mouse('mouseMoved',startX+w*.25,startY+h*.15,1);
      const inFlight=await run('CreativeStudio.inspect().design');
      assert(inFlight.panX<50 && inFlight.panY<50,JSON.stringify(inFlight));
      if(cancel)await key('Escape',27);
      await mouse('mouseReleased',startX+w*.25,startY+h*.15);
      assert(!await run('$("#creativePreview").hasAttribute("data-dragging")'));
      const final=await run('CreativeStudio.inspect()');
      assert(final.opened);
      assert.equal(final.design.panX,cancel?50:inFlight.panX);
      assert.equal(final.design.panY,cancel?50:inFlight.panY);
    }
    console.log(dir);
    async function inspect(label){
      await run('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))))');
      const metrics=await run('measure()');
      console.log(label, JSON.stringify(metrics.preview),JSON.stringify(metrics.panel));
      assert.deepEqual(metrics.overflow,[],label+' horizontal overflow');
      assert.deepEqual(metrics.covered,[],label+' hit targets');
      const [x,y,w,h]=metrics.preview,[bx,by,bw,bh]=metrics.body;
      assert(w>=40&&h>=70&&x>=bx&&y>=by&&x+w<=bx+bw+1&&y+h<=by+bh+1,label+' visible preview');
      assert(metrics.panel[3]>=100&&metrics.panel[1]+metrics.panel[3]<=metrics.footer[1]+1,label+' accessible controls');
      logs.push({label,...metrics});
      web.invalidate(); await wait(120);
      fs.writeFileSync(path.join(dir,label+'.png'),(await web.capturePage()).toPNG());
    }
    const setViewport = async (w,h,zoom) => {
      win.setContentSize(w,h);
      web.setZoomFactor(zoom);
      for(let i=0;i<40;i++){
        const [width,height]=await run('[innerWidth,innerHeight]');
        if(Math.abs(width-w/zoom)<3&&Math.abs(height-h/zoom)<3)return;
        await wait(80);
      }
      throw Error('Viewport did not settle at '+w+' × '+h+' × '+zoom);
    };
    await inspect('wide-portrait');
    await setViewport(2560,1368,1);
    await run('document.documentElement.dataset.theme="dark";document.body.dataset.design="album";document.body.dataset.material="frosted"');
    await inspect('large-dark');
    await setViewport(820,620,1);
    await run('document.body.dataset.material="default"');
    await inspect('standard');
    await run('document.documentElement.dataset.theme="light";document.body.dataset.design="glass";document.body.dataset.material="liquid"');
    for (const zoom of [1.5,2]) {
      await setViewport(820,620,zoom);
      await run('$("#art-tab-picture").click()');
      await inspect('portrait-'+zoom);
      await key('ArrowRight',39);
      assert.equal(await run('document.activeElement.id'),'art-tab-layout');
      await run('$("#art-layout details").open=true;$("#creativeGuideToggle").click()');
      await wait(80);
      assert.deepEqual(await run('measure().preview'),logs.at(-1).preview,'guide must not resize the preview');
      await inspect('layout-'+zoom);
      await key('ArrowRight',39);
      assert.equal(await run('document.activeElement.id'),'art-tab-text');
      await run('$("#creativeTitle").setSelectionRange(7,17)');
      await inspect('text-'+zoom);
      await key('End',35);
      assert.equal(await run('document.activeElement.id'),'art-tab-works');
      assert.deepEqual(await run('[$("#creativeTitle").selectionStart,$("#creativeTitle").selectionEnd]'),[7,17]);
      await inspect('save-'+zoom);
    }
    await run('window.failDraft=true;edit("shade",35);CreativeStudio.flushDraft()');
    assert.equal(await run('$("#creativeDraftRetry").hidden'),false);
    await run('$("#creativeStatus").textContent="已保存 "+"黎明之前".repeat(18)+".png"');
    await inspect('retry');
    await run('window.failDraft=false;$("#creativeDraftRetry").click();CreativeStudio.flushDraft()');
    assert.equal(await run('$("#creativeDraftRetry").hidden'),true);
    await run('$("#creativeStatus").textContent="";$("#art-tab-picture").click()');
    await run('edit("zoom",160)');
    await wait(130);
    await drag(true);
    await drag(false);
    await run('edit("zoom",100)');
    console.log('[PASS] high-zoom tabs, guide, text selection, retry and cancelled/committed native drag');
    for(const [name,ratio,axes,cursor] of [['portrait',9/16,'x','ew-resize'],['square',1,'x','ew-resize'],['desktop',16/9,'none','default'],['wide',16/9,'none','default']]){
      await run('edit("format",'+JSON.stringify(name)+')');
      await inspect('format-'+name);
      const [tw,th]=logs.at(-1).thumbnail,[,,dw,dh]=logs.at(-1).display;
      assert(Math.abs(tw/th-ratio)<.01&&Math.abs(dw/dh-ratio)<.04,name+' picker aspect');
      assert.deepEqual(await run('[$("#creativePreview").dataset.panAxes,getComputedStyle($("#creativePreview")).cursor]'),[axes,cursor]);
    }
    for(const template of ['quiet','lyric','sleeve']){
      await run('$("[data-template='+template+']").click()');
      await wait(120);
      assert.equal(await run('$("#creativeTruncation").hidden'),template==='lyric');
    }
    await run('$("#creativeGalleryToggle").click()');
    await wait(200);
    const compact=await run('[$("#creativeGallery").clientHeight,$(".creative-work").offsetHeight,$("#creativeGallery").scrollWidth-$("#creativeGallery").clientWidth]');
    assert(compact[0]>=compact[1]&&compact[2]===0,JSON.stringify(compact));
    fs.writeFileSync(path.join(dir,'gallery-compact.png'),(await web.capturePage()).toPNG());
    await setViewport(1480,860,1);
    await wait(250);
    const gallery=await run('[".creative-work img",".creative-placeholder"].map(s=>{const r=$(s).getBoundingClientRect();return [r.width,r.height]})');
    fs.writeFileSync(path.join(dir,'gallery.png'),(await web.capturePage()).toPNG());
    const buttons=await run('[...document.querySelectorAll("[data-work-action=remove]")].map(b=>b.getBoundingClientRect().top)');
    console.log('gallery geometry',gallery,buttons);
    assert(gallery[0].every((size,i)=>Math.abs(gallery[1][i]-size)<1));
    assert(await run('$(".creative-work h4").scrollWidth<=$(".creative-work h4").clientWidth'));
    assert.equal(buttons.length,2);
    assert(Math.abs(buttons[0]-buttons[1])<1);
    fs.writeFileSync(path.join(dir,'measurements.json'),JSON.stringify(logs,null,2));
    console.log('[PASS] all output formats, thumbnail proportions, pan cursors and missing gallery previews');
    app.exit(0);
  }).catch(err=>{ console.error(err);app.exit(1); });
}
function setup() {
  const noop=()=>{};
  function pattern(size) {
    const c=document.createElement('canvas');
    c.width=size;c.height=720;
    const ctx=c.getContext('2d'),g=ctx.createLinearGradient(0,0,0,720);
    g.addColorStop(0,'#9ed7d1');g.addColorStop(.55,'#fa976f');g.addColorStop(1,'#133f5f');
    ctx.fillStyle=g;ctx.fillRect(0,0,size,720);
    ctx.fillStyle='#ffedb1';ctx.beginPath();ctx.arc(size/2,252,93,0,Math.PI*2);ctx.fill();
    for (let i=0;i<4;i++) {
      ctx.fillStyle=['#9d6173','#6b557b','#244e71','#14334a'][i];
      ctx.beginPath();ctx.moveTo(0,720);
      for(let x=0;x<=size+1;x+=8)ctx.lineTo(x,370+68*i+Math.cos(x/100+i*3)*38+Math.sin(x/32+i)*12);
      ctx.lineTo(size,720);ctx.fill();
    }
    return c.toDataURL('image/png');
  }
  const project={schema:CreativeCore.SCHEMA,version:1,background:pattern(1280),cover:pattern(720),createdAt:'2026-01-01T00:00:00Z',
    design:{template:'sleeve',title:'湖面留住清晨第一道光'.repeat(9),subtitle:'群山与薄雾',quote:'雾里近山\n晨光渐明',format:'portrait'}};
  Object.assign(window,{
    UiMotion:{content:noop,presentSheet:noop},ListeningStudio:{closeMenu:noop,sync:noop},syncVisualRendererVisibility:noop,
    closePanel:noop,closePlayQueue:noop,stopRenderLoop:noop,startRenderLoop:noop,
    ripple:{creativeLibrary:async req=>req.action==='list'?{ok:true,bytes:0,limit:24,maxBytes:1048576,works:[
      {id:'one',name:'湖面留住清晨第一道光'.repeat(6),thumbnail:project.cover,updatedAt:project.createdAt},
      {id:'two',name:'山雾',thumbnail:'',updatedAt:project.createdAt,unavailable:'缩略图暂时不可用'}
    ]}:window.failDraft?{ok:false,error:'草稿暂时无法保存，请再试一次'}:{ok:true,project:req.project||project}},
    $:s=>document.querySelector(s)
  });
  window.edit=(key,value)=>{
    const el=$('[data-design="'+key+'"]');
    el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));
  };
  window.measure=()=>{
    const rect=s=>{const r=$(s).getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(Math.round);};
    const overflow=Array.from(document.querySelectorAll('#creativeStudio,#creativeStudio :is(header,footer,[role=tabpanel],button,summary,select,[role=tablist])'))
      .filter(el=>el.clientWidth && el.scrollWidth-el.clientWidth>1).map(el=>[el.id||el.className||el.tagName,el.scrollWidth-el.clientWidth]);
    const thumb=$('.creative-templates canvas');
    const covered=['#creativeClose','#creativeGalleryToggle','#creativeImport','#creativeExport','#creativeDraftRetry',
      '#creativePreview',...Array.from(document.querySelectorAll('[role=tab]'),el=>'#'+el.id)].filter(s=>{
      const el=$(s);if(el.hidden)return false;
      const r=el.getBoundingClientRect();
      return !el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    });
    return {viewport:[innerWidth,innerHeight],dialog:rect('#creativeStudio'),preview:rect('#creativePreview'),body:rect('.creative-body'),
      panel:rect('[role=tabpanel]:not([hidden])'),thumbnail:[thumb.width,thumb.height],display:rect('.creative-templates canvas'),
      retry:rect('#creativeDraftRetry'),footer:rect('#creativeStudio footer'),covered,overflow};
  };
}
