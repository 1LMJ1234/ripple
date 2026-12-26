'use strict';
// Reach the creative studio through the visible navigation, even when a
// compact window starts with the listening tools group folded.
module.exports=async function openCreative({click,evaluate,wait}){
  if(await evaluate("document.body.dataset.view==='player'&&!ListeningShell.hasNav()")){
    await click('#duetNav');await wait(420);
  }
  if(await evaluate("!document.getElementById('listeningToolsDock').open")){
    await click('#listeningToolsDock summary');await wait(365);
  }
  await click('#creativeOpen');
  for(let i=0;i<125;i++){
    if(await evaluate("document.querySelector('#creativeStudio[open]:not([data-preparing])')!==null&&!CreativeStudio.inspect().busy")){
      await wait(360);
      return;
    }
    await wait(88);
  }
  throw Error('Creative editor did not open');
};
