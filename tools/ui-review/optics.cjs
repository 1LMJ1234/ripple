'use strict';
module.exports=async function glass({theme,go,e,wait,click,runJS,test,snap,home,close,call,report}){
 await call('Network.enable');await call('Network.setBlockedURLs',{urls:['http://*','https://*']});
 await theme(process.env.RIPPLE_REVIEW_THEME||'light','liquid');await go('immersive');await wait(600);
 const perf=async(name,sel)=>{
   await wait(550);
   const m=await runJS(async s=>{
    const p=document.querySelector(s),cs=getComputedStyle(p),r=p.getBoundingClientRect();
    const filters=[...document.querySelectorAll('#playerView .transport,#playerTuning,#effectPanel,#panelBackdrop')].filter(n=>n.getClientRects().length&&getComputedStyle(n).visibility==='visible').map(n=>[n.id||'transport',getComputedStyle(n).backdropFilter]);
    const start=performance.now(),list=[];let prev;
    await new Promise(resolve=>{function t(at){if(prev!=null)list.push(at-prev);prev=at;if(at-start<2300)requestAnimationFrame(t);else resolve()}requestAnimationFrame(t)});
    list.sort((a,b)=>a-b);
    return {filter:cs.backdropFilter,backdrop:cs.backgroundColor,budget:document.body.dataset.glassBudget,filters,width:r.width,height:r.height,frames:list.length,p50:list[Math.floor(list.length*.5)]||0,p95:list[Math.floor(list.length*.95)]||0,late:list.filter(x=>x>34).length};
   },sel);
   (report.optics??={})[name]=m;console.log(name,JSON.stringify(m));
   test('visible '+name,m.height>32&&m.frames>1);
   await snap(name,140)
 };
 await perf('player','.transport');
 await e("PlayerTuning.open('lyrics',document.querySelector('#duetTuneLyrics'))");
 await perf('tuned','#playerTuning');
   const hold=async()=>{
    const pos=await runJS(()=>{
      const input=document.querySelector('#playerTuning input[type=range][data-tool=size]');
      const {x,y,width,height}=input.getBoundingClientRect();
      return {x:x+width*.47,y:y+height/2,optical:input.closest('#playerTuning').hasAttribute('data-optic')};
    });
    await call('Input.dispatchMouseEvent',{type:'mousePressed',x:pos.x,y:pos.y,button:'left',buttons:1,clickCount:1});
    try{
      await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:pos.x+14,y:pos.y,buttons:1,button:'left'});
      // A material update during pointer capture used to reinstall the filter.
      await e("window.dispatchEvent(new Event('ripple:material'))");await wait(270);
      const during=await e("GlassLens.inspect()");
      test('active drag keeps sheet refraction suspended',during.dragging===1&&!during.sheet);
    }finally{
      await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:pos.x+14,y:pos.y,button:'left',buttons:0,clickCount:1});
    }
    await wait(480);
    const end=await e("GlassLens.inspect()");
    test('release restores eligible sheet refraction',end.dragging===0&&(!pos.optical||end.sheet==='playerTuning'));
  };
  await hold();
 await e("PlayerTuning.close()");await wait(370);
 await home();await perf('desk','#effectPanel');await close();
};
