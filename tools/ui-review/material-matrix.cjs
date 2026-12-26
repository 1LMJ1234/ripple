'use strict';
// Reopen the real lyric picker under both complete designs and each
// light/material combination. Tests use the isolated application profile.
module.exports=async({go,theme,snap,wait,test,runJS,escape,click,press,report,call})=>{
  await call('Network.enable');
  await call('Network.setBlockedURLs',{urls:['http://*','https://*']});
  await go('immersive');
  await wait(430);
  const sel='#playerTuning select[data-tool=font]';
  await runJS(()=>PlayerTuning.open('lyrics',document.querySelector('#duetTuneLyrics')));
  await wait(600);
  const summary=report.choices=[];
  for(const design of ['glass','album']){
    await runJS(d=>document.querySelector('[data-design-choice="'+d+'"]').click(),design);
    for(const tint of ['light','dark']){
      const seen=new Set();
      for(const material of ['default','frosted','liquid']){
        const name=[design,tint,material].join('-');
        await theme(tint,material);
        await click(sel);
        await wait(235);
        const status=await runJS(s=>{
          const el=document.querySelector(s),op=el.querySelector('option:checked'),r=op.getBoundingClientRect();
          const panel=document.querySelector('#playerTuning'),css=getComputedStyle(panel),menu=getComputedStyle(el,'::picker(select)');
          const appearance=[getComputedStyle(el).appearance,menu.appearance];
          return {visible:el.matches(':open'),appearance,scope:document.body.dataset.design,tint:document.documentElement.dataset.theme,mat:state.material,
            surface:[css.backgroundColor,css.backdropFilter],picker:[menu.backgroundColor,menu.backdropFilter],
            safe:r.top>=0&&r.left>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1&&r.width>70&&r.height>=34,
            el:el.value,lyric:ListeningStudio.quickRead().style,mode:document.body.dataset.singleMode,line:state.lyricFont};
        },sel);
        console.log(name,JSON.stringify(status));summary.push(status);
        test(name+' shows the requested design',status.scope===design&&status.tint===tint&&status.mat===material);
        test(name+' uses B picker inside the viewport',status.visible&&status.safe&&status.appearance.every(v=>v==='base-select'));
        seen.add(JSON.stringify(status.surface));
        await snap(name,105);
        await press('End','End',35);await wait(70);await escape();await wait(130);
        test(name+' restores focus without saving',await runJS((s,v,font)=>{
          const el=document.querySelector(s);
          return el===document.activeElement&&!el.matches(':open')&&el.value===v&&state.lyricFont===font&&document.body.dataset.singleMode==='immersive';
        },sel,status.el,status.line));
      }
      test(design+' '+tint+' uses three different material recipes',seen.size===3);
    }
  }
};
