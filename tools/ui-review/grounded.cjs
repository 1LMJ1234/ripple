'use strict';
module.exports=async({e,snap,theme,go,test,runJS,wait,out,call})=>{
  const fs=require('node:fs'),path=require('node:path');
  const names=process.env.RIPPLE_REVIEW_SCENES?.split(',')||['rain_court','night_radio','glass_chimes','sun_gate','paper_hill','ferro_tide','forest_glow'];
  const data=[],long=process.env.RIPPLE_REVIEW_LARGE==='yes';
  const verse=long?'我沿石阶一直走到远方的渡口，才听见落下的雨还在轻轻敲窗':'落雨轻敲窗前的月光';
  const reveal=process.env.RIPPLE_REVIEW_FX;
  await theme('dark','liquid');await go('immersive');
  await runJS((verse,long,reveal)=>{
    state.autoHide=false;state.comfortMotion=false;syncComfortMotion();
    setQuality('ultra',false);state.qualityLevel=2;
    const words=Array.from(verse,(text,i)=>({text,startTime:i*4/verse.length,endTime:(i+1)*4/verse.length}));
    setLyrics([{text:verse,t:0,words,trans:long?'The rain taps softly on the window':''},{t:5.2,text:'山谷深处亮起远灯'},{t:10.7,text:'风从屋檐经过'}]);
    MusicSpace.seek(2.47);
    if(reveal)ListeningStudio.quickWrite('appearance',reveal);
    if(long)ListeningStudio.quickWrite('size',140);
    if(!long)ListeningPersonalization.set('showNext',false);
  },verse,long,!!reveal?reveal:null);
  await wait(400);
  for(const id of names){
    await runJS(k=>{applySceneFromBrowser(k);setFocusHidden(true);},id);
    await wait(810);
    const row=await runJS(async(k)=>{
      const until=performance.now()+3600;
      while((!SceneVerse.cue(k)||SceneTransitions.status().snapshot)&&performance.now()<until)await new Promise(r=>setTimeout(r,70));
      const n=document.querySelector('#focusLyricMain'),css=getComputedStyle(n);
      const cue=SceneVerse.cue(k);
      const nodes=Array.from(n.querySelectorAll('.lyric-unit'));
      const ink=nodes.find(s=>s.textContent==='前')||nodes[0];
      const q=getComputedStyle(ink);
      const dx=n.getBoundingClientRect(),box=document.getElementById('focusLyric').getBoundingClientRect();
      const distances=nodes.map(x=>{
        const u=x.getBoundingClientRect();return Math.hypot(u.x+u.width/2-cue?.x*innerWidth,u.y+u.height/2-cue?.y*innerHeight);
      });
      return {id:k,matched:SceneRegistry.currentId()===k,cue,scene:SceneVerse.inspect(),opacity:q.opacity,
        word:ink.textContent,mode:document.body.dataset.captionInk,viewport:[innerWidth,innerHeight],
        reveal:n.dataset.reveal,relief:n.dataset.relief,direction:q.backgroundImage.slice(0,225),fill:q.webkitTextFillColor,
        color:q.color,filter:css.filter,mask:window.VerseSurface?.inspect?.(),actual:Math.min(...distances),
        text:n.textContent,size:css.fontSize,width:dx.width,height:dx.height,fits:box.top>=0&&box.bottom<=innerHeight+1};
    },id);
    data.push(row);fs.writeFileSync(path.join(out,'contact.json'),JSON.stringify(data,null,2));await snap(id,65);
    console.log(id,row.relief,row.reveal,row.cue?.progress,row.actual,row.mask?.mode);
    test(id+' live cue and caption geometry',row.matched&&row.fits&&row.text===verse&&row.scene?.timed&&row.cue&&row.actual<parseFloat(row.size)*.72);
  }
  fs.writeFileSync(path.join(out,'contact.json'),JSON.stringify(data,null,2));
  await runJS(()=>{state.comfortMotion=true;syncComfortMotion()});await wait(340);
  test('reduced motion drops projected layers',await e('!SceneVerse.inspect()&&!document.querySelector(".verse-surface:not([hidden])")'));
  await go('standard');
  test('switching view clears current cue',await e('!SceneVerse.inspect()&&!document.querySelector(".verse-surface:not([hidden])")'));
};
