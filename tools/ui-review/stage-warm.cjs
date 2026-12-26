'use strict';
module.exports=async({test,theme,go,e,snap,runJS,wait,report})=>{
  await theme('light','liquid');
  await runJS(()=>{
    // Observe real workers and bitmap use without replacing the painter.
    const logs=window.__stages={requests:[],ready:[],used:0,created:0,errors:[],plates:{}};
    const Base=window.Worker,draw=CanvasRenderingContext2D.prototype.drawImage;
    window.Worker=class extends Base{
      constructor(url,...other){
        super(url,...other);
        if(!url.toString().endsWith('stage-environments.js'))return;
        const post=this.postMessage.bind(this);
        this.postMessage=(j,...args)=>{logs.requests.push({...j,at:performance.now()});post(j,...args)};
        this.addEventListener('message',e=>logs.ready.push({names:Object.keys(e.data),at:performance.now()}));
        this.addEventListener('error',e=>logs.errors.push(e.message));
      }
    };
    CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
      const host=this.canvas.closest?.('#performanceStage > .feature-stage');
      if(host&&image instanceof ImageBitmap)logs.used++;
      if(host&&image.width>400)logs.plates[host.dataset.feature]={width:image.width,height:image.height,worker:image instanceof ImageBitmap};
      return draw.call(this,image,...args);
    };
    const create=document.createElement;
    document.createElement=function(tag,...args){
      if(tag==='canvas'&&new Error().stack.includes("stage-environments.js"))logs.created++;
      return create.call(this,tag,...args);
    };
    setQuality('ultra',false);state.autoHide=false;
    ListeningStudio.set('stageStyle','piano_action');
  });
  await go('stage');await wait(850);
  const compare=()=>runJS(()=>{
    const c=document.createElement('canvas');c.width=160;c.height=92;
    const ctx=c.getContext('2d'),el=document.querySelector('#performanceStage > .feature-stage canvas');
    ctx.drawImage(el,0,0,c.width,c.height);return [...ctx.getImageData(0,0,c.width,c.height).data];
  });
  const safe=()=>e("({warnings:__stages.errors,ready:__stages.ready,workers:__stages.requests,used:__stages.used,created:__stages.created})");
  for(const [n,id] of ['tide_reef','signal_valley'].entries()){
    for(let j=0;j<24&&(await safe()).ready.length<=n;j++)await wait(100);
    const before=await safe();console.log('before',id,JSON.stringify(before));
    test(id+' prepares only static plates',before.ready[n]?.names.length===3&&!before.warnings.length);
    const at=await runJS(scene=>{const t=performance.now();ListeningStudio.set('stageStyle',scene);return performance.now()-t},id);
    await wait(560);
    const after=await safe();
    test(id+' visible canvas consumes prepared plates',after.used>=before.used+3);
    console.log(id,at,JSON.stringify(after));
    const key=await compare();
    const lit=key.filter((value,i)=>i%4!==3&&value>=12).length;
    console.log(id,lit,'lit channels');
    test(id+' warm image has visible colour',lit>key.length*.28&&new Set(key).size>=70);
    await runJS(()=>{
      for(const q of [0,1,0,2]){
        state.qualityLevel=q;ListeningStudio.stageFrame();
      }
    });
    const stable=await safe(),again=await compare();
    test(id+' quality change reuses textures',stable.created===after.created);
    const mae=again.reduce((s,a,i)=>s+Math.abs(a-key[i]),0)/key.length;
    test(id+' same time and type remain stable',mae<2);
    report[id]={before,after,stable,ms:at,mae};await snap(id,70);
  }
  await runJS(()=>{
    setQuality('eco',false);
    ListeningStudio.set('stageStyle','piano_action');
  });
  await wait(660);
  const low=await e("(__stages.plates.piano_action)");
  await runJS(()=>{setQuality('ultra',false);ListeningStudio.stageFrame()});
  let high;
  for(let j=0;j<36;j++){
    await wait(85);
    high=await e("(__stages.plates.piano_action)");
    if(high?.width>low?.width)break;
  }
  const final=await safe();
  report.plateChange={low,high,workers:final.workers};
  test('manual high resolution upgrades a paused set',high?.width>low?.width&&high?.worker);
  test('one worker for the active upgrade',final.workers.filter(w=>w.id==='grand').length===1);
  await go('standard');await wait(240);
  test('no worker errors on exit',!(await safe()).warnings.length);
};
