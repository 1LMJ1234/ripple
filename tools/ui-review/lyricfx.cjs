'use strict';
module.exports=async({theme,go,runJS,e,click,snap,wait,change,test,press,escape,drag,close})=>{
  await theme(process.env.RIPPLE_REVIEW_THEME||'dark',process.env.RIPPLE_REVIEW_MAT||'liquid');
  const t='听见晚风经过屋檐';
  const reveal=async sel=>{await runJS(s=>document.querySelector(s).scrollIntoView({block:'center',behavior:'instant'}),sel);await wait(150)};
  const fresh=()=>e('ListeningStudio.quickRead().lyricDust');
  const top='#playerTuning ',key=top+'[data-tool="particles-kind"]';
  await go('immersive');
  await runJS(t=>{
    state.autoHide=false;state.comfortMotion=false;syncComfortMotion();
    const words=Array.from(t,(text,i)=>({text,startTime:i*.27,endTime:(i+1)*.27}));
    setLyrics([{text:t,t:0,words},{t:3.6,text:'街角的灯正等你回家',trans:'Under a quiet light'},{t:7.2,text:'指尖画过一弯月'}]);
    MusicSpace.seek(.52);window.wordsBaseline=JSON.stringify(state.lyrics);
    PlayerTuning.open('lyrics',document.querySelector('#duetTuneLyrics'));
  },t);
  await wait(465);
  const counts=await e('({options:ListeningStudio.quickRead().entrances.length,all:StageEntrance.catalog.length,custom:LyricParticles.kinds.length,fields:document.querySelectorAll("#playerTuning .lyric-grains select").length})');
  console.log('catalog',counts);test('separate entrance and particle controls',counts.options>=12&&counts.custom===8&&counts.fields===2);
  await reveal(key);await click(key);await wait(145);await press('End','End',35);await wait(170);
  test('candidate is transient', (await fresh()).kind==='auto'&&await e("document.querySelector('.qt-proof small').textContent.includes('短光丝')"));
  await snap('preview',75);await escape();await wait(170);
  test('choice cancels to original', (await fresh()).kind==='auto');
  await click(key);await wait(140);await press('End','End',35);await press('Enter','Enter',13);await wait(275);
  test('Enter selects named lyric effect', (await fresh()).kind==='silk');
  await snap('particle-quick',50);
  await change(top+'[data-tool=particles-direction]','up');
  await change(top+'[data-tool=particles-density]','125');
  await change(top+'[data-tool=particles-size]','135');
  await change(top+'[data-tool=particles-life]','1050');
  let spec=await fresh();console.log('set',spec);
  test('four independent fields',spec.direction==='up'&&spec.density===125&&spec.size===135&&spec.life===1050);
  await reveal(top+'[data-tool=particles-size]');await snap('particle-settings',185);
  await click(top+'[data-tool=undo]');await wait(150);
  test('undo only last slider',(await fresh()).life===800&&(await fresh()).size===135);
  await reveal(top+'[data-tool=scope-entrance]');await click(top+'[data-tool=scope-entrance]');await wait(125);
  await change(key,'gold');test('separate scope active',await e('ListeningStudio.quickRead().local.entrance && ListeningStudio.particlesFor("standard").kind==="silk" && ListeningStudio.particlesFor("immersive").kind==="gold"'));
  await click(top+'[data-tool=close]');await wait(450);
  await runJS(()=>{
    ListeningStudio.openMenu('歌词出现',true);
  });await wait(530);
  const desk='#studioMenu [data-tool=particles-kind]';
  await reveal(desk);test('full settings sees same local value',await e('document.querySelector("#studioMenu [data-tool=particles-kind]").value==="gold"'));
  await change(desk,'glow');await wait(280);await snap('particle-desk',50);
  await close();await wait(350);
  await runJS(()=>{
    state.autoHide=false;setFocusHidden(true);MusicSpace.seek(.65);
  });await wait(350);
  const grab=()=>runJS(()=>{
    const main=document.getElementById('focusLyricMain');
    const markers=[...main.querySelectorAll('canvas.lyric-sparks')];
    const filled=markers.some(l=>{
      const data=l.getContext('2d').getImageData(0,0,l.width,l.height).data;
      return data.some((v,i)=>i%4===3&&v>36);
    });
    const tag=main.querySelector('.lyric-unit');
    return {text:main.textContent,count:markers.length,filled,word:getComputedStyle(tag).display,time:MusicSpace.clock(),
      width:main.getBoundingClientRect().width,kind:ListeningStudio.particlesFor().kind,quality:state.qualityLevel};
  });
  for(const [i,kind] of ['dew','sand','paper','gold','glow','silk'].entries()){
    await runJS((kind,i)=>{
      const k=StageEntrance.shared[i][0];ListeningStudio.quickWrite('appearance',k);
      ListeningStudio.setParticles('direction','natural');ListeningStudio.setParticles('kind',kind);
      ListeningStudio.setParticles('life',1100);
      ListeningStudio.frame();setFocusHidden(true);
    },kind,i);
    await wait(170);
    const info=await grab();console.log(kind,info);
    test('visible '+kind+' follows live cue with no duplicated text',info.filled&&info.count<=11&&info.text===t);
    await snap('motion-'+kind,80);
  }
  await runJS(()=>{MusicSpace.seek(3.44);ListeningStudio.frame()});await wait(190);
  test('media clock retires final particles', (await grab()).count===0);
  await runJS(()=>{MusicSpace.seek(.65);ListeningStudio.setParticles('kind','off');ListeningStudio.frame()});await wait(250);
  test('off removes old layers', (await grab()).count===0);
  await runJS(()=>{state.comfortMotion=true;syncComfortMotion();ListeningStudio.setParticles('kind','gold');ListeningStudio.frame()});await wait(180);
  test('reduced motion stops custom particles',(await grab()).count===0);
  await runJS(()=>{state.comfortMotion=false;syncComfortMotion()});
  await go('stage');
  const ids=['piano_action','hanabi','lyric_paper','folio_voice','pv'];
  for(const style of ids){
    await runJS(style=>{
      ListeningStudio.set('stageStyle',style);
      ListeningStudio.setParticles('kind','glow');
      const snapshot=ListeningStudio.stageSnapshot();
      window.lastDust=snapshot?.prefs?.modeLyrics?.stage?.lyricDust;
      MusicSpace.seek(.66);setFocusHidden(true);
    },style);await wait(750);await snap(style,80);
    test('second screen receives settings for '+style,await e('window.lastDust?.kind==="glow"'));
  }
  test('no edits to cue clock',await e('window.wordsBaseline===JSON.stringify(state.lyrics)'));
};