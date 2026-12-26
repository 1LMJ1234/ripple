'use strict';
module.exports=async({theme,go,runJS,click,wait,report,test})=>{
  await theme('dark','liquid');await go('stage');await wait(480);
  await runJS(()=>{
    setQuality('ultra',false);state.autoHide=false;state.lyricTrans=false;state.comfortMotion=false;syncComfortMotion();
    ListeningStudio.set('stageStyle','piano_action');
  });
  await wait(575);await click('#play');await runJS(()=>{setFocusHidden(true)});
  await wait(420);
  const ids=(process.env.RIPPLE_REVIEW_STAGE_LIST||'tide_reef,signal_valley,silk_veil,piano_action,tide_reef').split(',');
  report.switches=[];
  for(const next of ids){
    const result=await runJS(async (id,diagnose)=>{
      const rows=[],blocks=[];
      const mark=(kind,start)=>rows.push([kind,+(performance.now()-start).toFixed(1)]);
      const obs=new PerformanceObserver((list)=>{
        for(const l of list.getEntries()){
          blocks.push({duration:l.duration,offset:Math.round(l.startTime-t),exec:l.scripts?.map(a=>[a.sourceURL?.split('/').pop(),a.sourceFunctionName,a.duration,a.forcedStyleAndLayoutDuration])});
        }
      });
      obs.observe({type:'long-animation-frame'});
      const wrap=(obj,key,label=key)=>{
        const orig=obj?.[key];
        if(typeof orig!=='function'||Object.isFrozen(obj))return ()=>{};
        obj[key]=function(...args){const start=performance.now();try{return orig.apply(this,args)}finally{mark(label,start)}};
        return ()=>obj[key]=orig;
      };
      const restore=[];
      // Attribute reflow to specific geometry reads, excluding the test's
      // screenshot and keyboard machinery. Only the isolated review window.
      for(const name of ['clientWidth','offsetWidth','clientHeight','offsetHeight','offsetLeft','offsetTop']){
        const proto=name.startsWith('offset')?HTMLElement.prototype:Element.prototype;
        const getter=Object.getOwnPropertyDescriptor(proto,name);
        if(!getter?.get||!getter.configurable)continue;
        Object.defineProperty(proto,name,{...getter,get(){
          const start=performance.now(),value=getter.get.call(this);
          if(performance.now()-start>=2)mark(name+' '+(this.id||this.className)+' '+(new Error()).stack.split('\n')[2].split('/').at(-1),start);
          return value;
        }});
        restore.push(()=>Object.defineProperty(proto,name,getter));
      }
      if(diagnose) {
        for(const [type,method] of [[CanvasRenderingContext2D,'font'],[CanvasRenderingContext2D,'measureText'],[CanvasRenderingContext2D,'direction'],[CanvasRenderingContext2D,'drawImage'],[CanvasRenderingContext2D,'fillText'],[HTMLCanvasElement,'getContext']]){
          const proto=type.prototype,desc=Object.getOwnPropertyDescriptor(proto,method),kind=desc.set?'set':'value';
          Object.defineProperty(proto,method,{...desc,[kind](...args){
            const start=performance.now(),answer=Reflect.apply(desc[kind],this,args);
            if(performance.now()-start>=1.3)mark(method+' '+new Error().stack.split('\n')[2].split('/').at(-1),start);
            return answer;
          }});
          restore.push(()=>Object.defineProperty(proto,method,desc));
        }
      }
      const create=FeatureStage.create;
      FeatureStage.create=function(){
        const stage=create();
        restore.push(wrap(stage,'render','paint'));
        return stage;
      };
      restore.push(()=>FeatureStage.create=create);
      restore.push(wrap(SceneTransitions,'cancelStage'),wrap(SceneTransitions,'prepareStage'),wrap(SceneTransitions,'startStage'),wrap(SceneTransitions,'updateStageCue','outgoing'),wrap(SceneBrowser,'sync'));
      const t=performance.now(),raf=()=>new Promise(r=>requestAnimationFrame(()=>r(performance.now())));
      const t1=await raf();
      ListeningStudio.set('stageStyle',id);mark('commit',t1);
      setFocusHidden(true);mark('hidden',t1);
      const frames=[t1];for(let j=0;j<95;j++){const dt=await raf();frames.push(dt);if(dt-t1>820)break}
      restore.forEach(clear=>clear());obs.disconnect();
      const shifts=frames.slice(1).map((f,j)=>Math.round(f-frames[j]));
      return {id,actual:document.body.dataset.studioStage,rows:rows.slice(0,16),blocks,first:shifts.slice(0,5),worst:Math.max(...shifts)};
    },next,process.env.RIPPLE_REVIEW_DIAGNOSE==='yes');
    console.log(JSON.stringify(result).slice(0,650));report.switches.push(result);
    test(next+' reaches requested stage',result.id===result.actual);
  }
};
