'use strict';
// Measure the interval between paint opportunities, including shader preparation.
// Do not capture, decode screenshots or request pixels inside these windows.
module.exports=async({ev,assert,report})=>{
  const times=report.fieldSwitches=await ev(`(async()=>{
    const tick=()=>new Promise(r=>requestAnimationFrame(()=>r(performance.now())));
    showSceneOnly(true);
    const all=[];
    const scenes=['nebula','galaxy','shockwave','aurora','silk','lightsea','lunar','orrery','singularity','argent','magnetar'];
    for(const route of [scenes,[...scenes].reverse().slice(1)]){
      for(const id of route){
        const t=await tick(),marks=[t];setScene(id,false,false);
        const sync=performance.now()-t;
        let ready=null;
        while(marks.at(-1)-t<745){
          const now=await tick();
          if(ready===null&&SceneCinema.inspect().active===id)ready=now-t;
          marks.push(now);
        }
        const gaps=marks.slice(1).map((x,i)=>x-marks[i]).sort((a,b)=>a-b);
        const ms=x=>Math.round(x*10)/10;
        all.push({id,sync:ms(sync),ready:ready===null?null:ms(ready),p95:ms(gaps[Math.ceil(gaps.length*.95)-1]),max:ms(gaps.at(-1)),over50:gaps.filter(x=>x>50).length});
      }
    }
    // Keep the original 21 switches byte-for-byte comparable, then sample
    // the independent exhibit renderer. Longer activations have a separate log.
    const exhibits=[],settled=[];
    const slow=[],watch=performance.now(),draw=ExhibitScenes.render;
    const observer=new PerformanceObserver(list=>{for(const e of list.getEntries())slow.push({t:e.startTime-watch,ms:e.duration,type:e.entryType,source:e.scripts?.map(s=>[s.sourceURL?.split('/').at(-1),s.sourceFunctionName,s.duration])})});
    observer.observe({entryTypes:['longtask','long-animation-frame']});
    ExhibitScenes.render=function(c,id,f){const start=performance.now(),result=draw(c,id,f),dt=performance.now()-start;
      if(dt>14)slow.push({t:start-watch,ms:dt,type:id});return result;};
    const ids=['sleeve_exhibit','metal_tide','sand_garden'];
    const active=id=>ids.includes(id)?ExhibitScenes.inspect().id===id&&ExhibitScenes.inspect().frames>0:SceneCinema.inspect().active===id;
    for(const id of [...ids,'nebula',...ids.slice().reverse()]){
      const t=await tick(),marks=[t];setScene(id,false,false);
      const sync=performance.now()-t;
      let ready=null;
      while(marks.at(-1)-t<745){
        const now=await tick();
        if(ready===null&&active(id))ready=now-t;
        marks.push(now);
      }
      const gaps=marks.slice(1).map((v,i)=>v-marks[i]).sort((a,b)=>a-b);
      const ms=n=>Math.round(n*10)/10;
      if(id!=='nebula')exhibits.push({id,at:ms(t-watch),stall:ms(marks.find((b,i)=>i&&b-marks[i-1]>50)-watch),sync:ms(sync),ready:ready===null?null:ms(ready),
        p95:ms(gaps[Math.ceil(.95*gaps.length)-1]),max:ms(gaps.at(-1)),over50:gaps.filter(x=>x>50).length});
    }
    for(const id of new Set([...all,...exhibits].filter(r=>r.ready===null).map(r=>r.id))){
      const t=await tick();setScene(id,false,false);
      let ready=null;
      while(performance.now()-t<5000){
        const time=await tick();if(active(id)){ready=Math.round((time-t)*10)/10;break;}
      }
      settled.push({id,ready});
    }
    observer.disconnect();ExhibitScenes.render=draw;
    return {all,exhibits,settled,slow,playing:!audio.paused,error:SceneCinema.inspect().error};
  })()`);
  console.table(times.all);
  console.table(times.exhibits);
  assert(times.exhibits.length===6&&times.settled.every(s=>s.ready!==null),'exhibits in both directions, unresolved switches checked separately');
  assert(times.playing&&!times.error&&times.all.length===21,'complete field switch route while playing');
};
