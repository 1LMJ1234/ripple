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
    return {all,playing:!audio.paused,error:SceneCinema.inspect().error};
  })()`);
  console.table(times.all);
  assert(times.playing&&!times.error&&times.all.length===21,'complete field switch route while playing');
};
