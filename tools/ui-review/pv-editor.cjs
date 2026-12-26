'use strict';
module.exports=async({theme,go,runJS,e,test,wait,home,close,snap,layout,report})=>{
  const skin=process.env.RIPPLE_REVIEW_THEME||'light';
  await theme(skin,'liquid');
  await runJS(()=>{
    state.autoHide=false;state.comfortMotion=false;syncComfortMotion();
    ListeningStudio.set('stageStyle','pv');ListeningStudio.set('pvImpact',1.4);
    setLyrics([{t:0,text:'微光落在唱片边缘'},{t:6,text:'水面上的回声缓缓散开'}]);
    MusicSpace.seek(1.1);
  });
  await go('stage');
  await wait(690);
  const inspect=async key=>{
    const stats=await runJS(()=>{
      const canvas=document.querySelector('#pvStageField'),data=PVStage.inspect();
      const small=document.createElement('canvas');
      small.width=196;small.height=116;
      const c=small.getContext('2d');
      c.drawImage(canvas,0,0,small.width,small.height);
      const pix=c.getImageData(0,0,small.width,small.height).data;
      let lo=255,hi=0,ink=0;
      for(let k=0;k<pix.length;k+=4){
        const y=pix[k]*.2126+pix[k+1]*.7152+pix[k+2]*.0722;
        lo=Math.min(y,lo);hi=Math.max(y,hi);
        if(data.light?y<120:y>148)ink++;
      }
      return {layout:document.body.classList.contains('panel-open')?document.body.dataset.settingsLayout:'player',
        id:document.body.dataset.studioStage,active:data.active,lo,hi,ink,light:data.light,visible:data.visible,
        bridge:data.transitioning,keyAlpha:data.keyAlpha,playing:!audio.paused,time:audio.currentTime};
    });
    (report.pv??={})[key]=stats;
    console.log(key,JSON.stringify(stats));
    await snap(key,50);
    return stats;
  };
  const before=await inspect('pv');
  await home();await layout('page');await wait(280);
  const page=await inspect('desk');
  await layout('float');await wait(270);
  const floating=await inspect('float');
  await layout('side');await wait(320);
  const side=await inspect('side');
  await layout('page');await wait(330);
  await close();await wait(420);
  const after=await inspect('return');
  const paper=a=>a.visible===0&&a.ink<6&&a.hi-a.lo>1&&!a.bridge;
  test('PV running from a real frame',before.active&&before.visible>0&&before.ink>6);
  test('full editor only has ambient light underneath',paper(page));
  test('floating editor keeps music lighting without double type',paper(floating));
  test('side view retains the current cue when the player is visible',
      side.layout==='side'?side.ink>0&&side.visible>0:paper(side));
  test('paused time, mode and lyric survive the editor',after.time===before.time&&!after.playing&&after.visible>0&&after.ink>6&&after.id==='pv');
  await runJS(()=>{audio.loop=true;setPlaybackIntent(true);return playAudio()});
  await wait(370);
  await home();await wait(560);
  const live=await inspect('live');
  await close();await wait(520);
  const resumed=await inspect('resumed');
  test('opening the editor keeps the music and lamps running',paper(live)&&live.playing&&live.time>after.time&&live.keyAlpha>0);
  test('exit redraws actual current time',resumed.playing&&resumed.time>live.time&&resumed.visible>0&&resumed.ink>4);
};