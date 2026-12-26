'use strict';
const assert=require('node:assert/strict');
const P=require('../../../pv-stage'),FX=require('../../../stage-entrance');
const r={left:0,top:0,right:1600,bottom:900,width:1600,height:900};
const obstacles={sidebar:{right:204},panel:{left:1020},transport:{top:785,height:92},actions:{bottom:122,height:50},caption:{top:731,height:44}};
const area=P.readingRect(r,r,obstacles);
assert.deepEqual(area,{x:220,y:138,width:784,height:577});
assert.deepEqual(P.readingRect(r,{...r,left:204,right:1020},obstacles),area,'A panel already reserved through CSS must not be deducted twice');
const variants=['script','floating','scatter','flow','stanzas'];
for(const [option] of FX.options){
  const kind=FX.match(option,'longtake');
  assert.ok(kind && kind!=='stageAuto');
  assert.equal(FX.motion(kind,.01,3,0,12,0),null);
  assert.equal(FX.motion(kind,.12,.21,0,12),null);
  assert.equal(FX.motion(kind,1,3,0,12),null);
  const initial=FX.motion(kind,.19,3,0,12);
  assert.ok(initial.alpha>0 && initial.alpha<=1);
  assert.deepEqual(initial,FX.motion(kind,.19,3,0,12));
}
const text='星光穿过云隙，落在远处的潮水之上。'.repeat(12)+'A long caption follows the tide · على ضوء القمر';
for(const variant of variants)for(const slot of [area,{x:12,y:32,width:268,height:124}]){
  const composition=P.compose({t:0,text},{t:6},3,variant,'stageAuto',{width:slot.width,height:slot.height});
  assert.equal(composition.glyphs.map(g=>g.text).join(''),text);
  for(const angle of [-13,0,11])for(const x of [-1850,4250]){
    const shot=P.constrainCamera({scale:1.25,angle,x,y:880},composition,slot,1.4*1.18);
    assert.ok(shot.x-shot.width/2>=slot.x-.001&&shot.x+shot.width/2<=slot.x+slot.width+.001);
    assert.ok(shot.y-shot.height/2>=slot.y-.001&&shot.y+shot.height/2<=slot.y+slot.height+.001);
  }
}
console.log('[PASS] PV safe area, 140% free-camera bounds, full lyric preservation, cue-clock entrances and motion suppression');

// Optional browser integration. The fixture loads just the pure renderer
// scripts into a blank, sandboxed document with no player or media services.
if(process.versions.electron){
  const {app,BrowserWindow}=require('electron'),fs=require('node:fs'),path=require('node:path');
  app.disableHardwareAcceleration();
  app.whenReady().then(async()=>{
    const win=new BrowserWindow({width:1280,height:780,show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
    await win.loadURL('about:blank');
    const load=name=>fs.readFileSync(path.resolve(__dirname,'../../..',name+'.js'),'utf8');
    const scripts=['listening-engine','lyric-presentation','pv-focus','resonance-field','stage-entrance','pv-stage','lyric-choreography','feature-stage','stage-cinema','stage-exposure','stage-press'].map(load);
    const checks=await win.webContents.executeJavaScript('(()=>{try{'+scripts.join('\n;\n')+';return ('+fixture.toString()+')()}catch(error){return error.stack}})()');
    assert.equal(checks,140);
    console.log('[PASS] 140 isolated canvas frames including sidebar, CSS reservations, collapsed controls and small window');
    win.destroy();app.exit();
  }).catch(e=>{console.error(e);app.exit(1);});
}
function fixture(){
  document.body.innerHTML=`<style>
  #pvStageField,#pvStageBridge,#performanceStage,.sidebar,#effectPanel,.transport,.performance-footer,#pvStageCaption {position:absolute}
  #pvStageField,#pvStageBridge{inset:0;width:100%;height:100%}
  .sidebar{left:0;width:144px;top:0;height:620px}
  #performanceStage{left:0;top:0;width:1200px;height:680px}
  #effectPanel{width:440px;height:680px;left:760px;top:0}
  #effectPanel:not(.open){display:none}
  .transport{left:180px;top:588px;height:64px;width:440px}
  .performance-footer{top:42px;left:340px;width:220px;height:36px}
  #pvStageCaption{left:240px;top:531px;width:460px;height:36px}
  </style>
  <aside class="sidebar"></aside><aside id="effectPanel" data-settings-layout="side"></aside>
  <div class="transport"></div><section id="performanceStage"><div id="pvStageCaption"></div><div class="performance-footer"></div></section>`;
  window.scheduleRenderTick=()=>{};
  const panel=document.querySelector('#effectPanel'),stage=document.querySelector('#performanceStage');
  PVStage.mount(document.body);PVStage.sync(true,true);
  const lines=[{t:0,text:'等远方的灯亮起，沿着弯曲的河岸，所有未曾说出口的话都写在海面。'},{t:4,text:'另一句'}];
  let frames=0;
  for(const mode of ['open','closed','reserved','small']){
    panel.classList.toggle('open',mode==='open'||mode==='reserved');
    document.body.classList.toggle('focus-hide',mode==='small');
    stage.style.width=mode==='small'?'354px':mode==='reserved'?'760px':'1200px';
    stage.style.height=mode==='small'?'206px':'680px';
    window.dispatchEvent(new Event('ripple-settings-layout'));
    for(const fitLyrics of [true,false])for(const [appearance] of StageEntrance.options){
      PVStage.render({lines,time:.38,impact:1.4,fontScale:1.4,appearance,fitLyrics,track:'isolated',interactive:true,
        variant:'script',section:'singing',strength:1.3,pace:.65,level:1,glow:.7,reduced:false});
      const state=PVStage.inspect(),shot=state.freeShot||state.shots[0],a=state.area;
      if(!state.visible||!shot||shot.x-shot.width/2<a.x-.01||shot.x+shot.width/2>a.x+a.width+.01||
        shot.y-shot.height/2<a.y-.01||shot.y+shot.height/2>a.y+a.height+.01)throw Error('PV shot failed '+mode+' '+appearance);
      if(mode==='open'&&(a.x<144||a.x+a.width>760))throw Error('drawer occlusion');
      if(mode==='reserved'&&a.width<570)throw Error('double deduction');
      if(mode==='small'&&a.width<330)throw Error('collapsed controls '+JSON.stringify([a,stage.getBoundingClientRect(),document.getElementById('pvStageField').getBoundingClientRect()]));
      frames++;
    }
  }
  PVStage.destroy();
  const renderer=FeatureStage.create();
  const style=document.createElement('style');
  style.textContent='.feature-stage {position:absolute;inset:0}';document.head.append(style);
  for(const id of ['longtake','arena_live','facade','darkroom','glass_type','movable_type']){
    for(const [entrance] of StageEntrance.options)for(const reduced of [false,true]){
      renderer.render(stage,id,{time:.31,index:0,lines,section:'singing',seek:0,generation:1},
        {entrance,reduced,scale:1.4,quality:0,score:{crest:.47,story:{encore:.55},groove:{}}});
      if(!renderer.surface?.getAttribute('aria-label')?.includes(lines[0].text))throw Error('lost lyric '+id);
      frames++;
    }
  }
  renderer.destroy();return frames;
}
