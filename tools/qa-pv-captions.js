'use strict';

module.exports=async ({evaluate,call,assert,capture,wait,report,seek,click})=>{
  async function until(expression,limit=3900){
    for(const start=Date.now();Date.now()-start<limit;){
      const value=await evaluate(expression);
      if(value)return value;
      await wait(16);
    }
    return null;
  }
  const a={t:.9,text:'光をたどる',trans:'沿着光前行',romanization:'hikari o tadoru',words:[
    {text:'光を',startTime:.9,endTime:1.5},{text:'たどる',startTime:1.6,endTime:3.45}
  ]};
  const b={t:2.12,text:'回声拥抱夜色',trans:'The echo embraces the night.',romanization:'huí shēng yōng bào yè sè',words:[
    {text:'回声',startTime:2.15,endTime:2.7},{text:'拥抱夜色',startTime:2.72,endTime:3.85}
  ]};
  const short={t:4.45,text:'戻ろう',trans:'回来吧'};
  const lyrics=[a,b,short,{t:4.60,text:'Quiet lanterns'},{t:6.5,text:'在这里停留'}];
  const band="document.querySelector('#pvStageCaption .pv-companions')";
  const role=name=>`(${band}?.querySelector('[data-role=${JSON.stringify(name)}]'))`;
  const childTexts=name=>`Array.from(${role(name)}?.querySelectorAll('[data-voice]')||[]).map(n=>n.textContent).join(String.fromCharCode(10))`;
  const selection=()=>evaluate('JSON.stringify([state.tracks[state.current]?.id,state.trackSelectionGeneration,audio.currentSrc,state.playQueue])');
  const option=label=>`#studioMenu [data-menu-key=${JSON.stringify('option-'+label)}]`;
  const openArrange=async()=>{
    await click('#stageDesign');
    await click('[data-menu-key="category-歌词排布"]');
    await click(option('副歌词组合'));
  };
  const geometry=()=>evaluate(`(()=>{
    const caption=$('#pvStageCaption').getBoundingClientRect(),transport=$('#playerView .transport').getBoundingClientRect();
    const panel=$('#effectPanel'),p=PVStage.inspect(), canvas=$('#pvStageField').getBoundingClientRect();
    const slots=Array.from(${band}.querySelectorAll('small')).map(row=>({role:row.dataset.role,
      cells:[...row.children].map(cell=>{const r=cell.getBoundingClientRect();return [r.x,r.y,r.width,r.height]})}));
    return {left:caption.left,right:caption.right,top:caption.top,bottom:caption.bottom,transport:transport.top,
      panel:panel.classList.contains('open')?panel.getBoundingClientRect().left:null,canvasTop:canvas.top,size:caption.height,slots,area:p.area,shots:p.shots};
  })()`);
  await evaluate(`(async()=>{await EntryMotion.finished;await ListeningDesign.go('stage');Appearance.set('dark');
    ListeningStudio.set('stageStyle','pv');ListeningStudio.set('pvFitLyrics',true);ListeningStudio.set('globalAppearance','words');
    ListeningStudio.set('appearanceScope','all');setLyrics(${JSON.stringify(lyrics)},'');})()`);
  const original=await selection();
  await seek(.3);
  assert(await until(`$('#pvStageCaption p').textContent==='前奏'&&${band}?.childElementCount===0`),'the prelude stays clear of future companions');
  await seek(1.42);
  assert(await until(`${childTexts('translation')}===${JSON.stringify(a.trans)}&&!${role('romanization')}`),'existing preferences still show translation by default');
  await openArrange();
  await click(option('原文＋译文＋罗马音'));
  assert(await until(`${childTexts('romanization')}===${JSON.stringify(a.romanization)}&&${childTexts('translation')}===${JSON.stringify(a.trans)}`),
    'the native menu changes the subtitle composition while paused');
  const audit=report.captions={};
  audit.withPanel=await geometry();
  assert(audit.withPanel.panel-audit.withPanel.right>=12&&audit.withPanel.shots[0].x+audit.withPanel.shots[0].width/2<audit.withPanel.panel-10,
    'lyrics and companions remain clear of the live design panel');
  await evaluate('closePanel()');
  await wait(240);
  audit.before=await geometry();
  await seek(2.45);
  const twoRoleText=(name,left,right)=>`${childTexts(name)}===${JSON.stringify(left+'\n'+right)}`;
  assert(await until(`${twoRoleText('translation',a.trans,b.trans)}&&${twoRoleText('romanization',a.romanization,b.romanization)}&&PVStage.inspect().shots.length===2`),
    'overlapping originals keep their own translation and romanization');
  audit.duet=await geometry();
  const narrow=report.conditions.actual[0]<900;
  assert(audit.duet.slots.every(({cells:[first,second]})=>narrow?second[1]>=first[1]+first[3]-.6:second[0]>first[0]+first[2]),
    'companion columns follow the width and stack safely in compact windows');
  assert(Math.abs(audit.duet.size-audit.before.size)<1.5&&Math.abs(audit.duet.area.height-audit.before.area.height)<1.5,
    'the reserved caption band keeps the reading area stable as a partner arrives');
  assert(audit.duet.bottom+10<audit.duet.transport&&audit.duet.shots.every(s=>audit.duet.canvasTop+s.y+s.height/2<audit.duet.top-4),
    'captions sit between the complete original lyrics and transport');
  await capture('01-PV-translation-and-reading');
  await seek(4.7);
  assert(await until(`${band}.childElementCount===0&&$('#pvStageCaption p').textContent==='Quiet lanterns'`),'a line without lyrics companions keeps the original visible');
  await openArrange();
  await click(option('仅原文'));
  await seek(1.48);
  assert(await until(`${band}.childElementCount===0&&${band}.getBoundingClientRect().height===0`),'original-only releases the caption space');
  await click(option('原文＋罗马音'));
  assert(await until(`${childTexts('romanization')}===${JSON.stringify(a.romanization)}&&!${role('translation')}`),'romanization can be read by itself');
  await click(option('原文＋译文＋下一句'));
  await evaluate('closePanel()');
  await seek(2.46);
  assert(await until(`${childTexts('next')}===${JSON.stringify(short.text)}&&${twoRoleText('translation',a.trans,b.trans)}`),'the next line is a single separate preview below the translations');
  await capture('02-PV-next-line');
  await seek(4.48);
  assert(await until(`!${role('next')}&&${childTexts('translation')}===${JSON.stringify(short.trans)}`),'a fast cue keeps its current reading without an extra preview');

  await seek(1.92);
  await evaluate('setPlaybackIntent(true);playAudio()');
  assert(await until(`(()=>{const alpha=Number(${band}.style.opacity||1);return audio.currentTime>2.12&&alpha>.77&&alpha<.99&&${childTexts('next')}===${JSON.stringify(short.text)};})()`),
    'ordinary playback gives the replacement captions a short media-time entrance');
  await evaluate('setPlaybackIntent(false);audio.pause()');
  await wait(90);
  const frame=`JSON.stringify([audio.currentTime,${band}.style.opacity,${band}.style.translate])`;
  const resting=await evaluate(frame);
  await wait(170);
  assert(await evaluate(frame)===resting,'pause holds the caption entrance at the settled audio position');
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await seek(2.17);
  assert(await until(`${band}.style.opacity===''&&${band}.style.translate===''&&${childTexts('next')}===${JSON.stringify(short.text)}`),
    'seeking with reduced motion paints only the destination captions at full opacity');
  const c={t:2.9,text:'Follow the night',trans:'追随夜色',words:[{text:'Follow the night',startTime:2.9,endTime:4.3}]};
  await evaluate(`setLyrics(${JSON.stringify([a,b,c,short])},'')`);
  await seek(3.1);
  assert(await until(`PVStage.inspect().voices?.join()==='1,2'&&${twoRoleText('translation',b.trans,c.trans)}`),
    'a third entrance preserves the two currently selected voices');
  const chained=await geometry(),axis=narrow?1:0,coordinate=narrow?'y':'x';
  assert(chained.shots[0][coordinate]>chained.shots[1][coordinate]&&chained.slots[0].cells[0][axis]>chained.slots[0].cells[1][axis],
    'captions stay with their original lanes even when the sustained voice is on the far side');

  const phrases=[
    {t:0,text:'Paper holds the dusk',trans:'纸面留住暮色',
      words:[{text:'Paper holds the dusk',startTime:0,endTime:1.94}]},
    {t:2,text:'Light returns',trans:'光回来了',
      words:[{text:'Light ',startTime:2,endTime:2.72},{text:'returns',startTime:2.84,endTime:4.66}]},
    {t:5,text:'The room is still',trans:'房间静了下来'}
  ];
  const chooseHandoff=async label=>{
    await click('#stageDesign');
    await click('[data-menu-key="category-歌词出现"]');
    await click(option('相邻歌词切换'));
    await click(option(label));
    await evaluate('closePanel()');
    await wait(240);
  };
  const startHandoff=async()=>{
    await evaluate('setPlaybackIntent(false);audio.pause()');
    await seek(1.66);
    await evaluate('setPlaybackIntent(true);playAudio()');
  };
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  await evaluate('ListeningStudio.set("cameraPace",.88);ListeningStudio.set("cameraStrength",.9);setLyrics('+JSON.stringify(phrases)+',"")');
  await chooseHandoff('交叠淡入');
  await startHandoff();
  const sampleHandoff=condition=>until('(()=>{const p=PVStage.inspect(),shot=p.shots?.find(s=>s.index===1);if(!shot)return null;'+
    'const dx=shot.x-p.area.x-p.area.width/2,dy=shot.y-p.area.y-p.area.height/2;return ('+condition+')?{dx,dy,light:p.focusLight,shots:p.shots,time:audio.currentTime}:null;})()');
  audit.overlap=await sampleHandoff("p.handoff==='overlap'&&dy>3&&p.shots.some(s=>s.index===0&&s.alpha<shot.alpha)");
  assert(audit.overlap,'the PV menu applies a vertical overlap to the main text');
  audit.afterglow=await sampleHandoff("p.handoff==='overlap'&&Math.abs(dy)<.5&&shot.alpha===1&&p.focusLight>.006");
  assert(audit.afterglow&&audit.afterglow.time>audit.overlap.time,'the local light continues briefly after the main line settles');
  await evaluate('setPlaybackIntent(false);audio.pause()');
  const freeze='JSON.stringify([audio.currentTime,PVStage.inspect().shots,PVStage.inspect().focusLight])';
  await wait(70);
  const held=await evaluate(freeze);
  await wait(140);
  assert(await evaluate(freeze)===held,'pausing holds the focus light and layout at the same media time');
  await capture('03-PV-lyric-focus-light');

  await chooseHandoff('沿读向掠入');
  await startHandoff();
  audit.glide=await sampleHandoff("p.handoff==='glide'&&dx>4&&Math.abs(dy)<.5&&p.shots.some(s=>s.index===0&&s.x<shot.x)");
  assert(audit.glide,'the same lyric cue slides horizontally when the reading-direction handoff is selected');
  await chooseHandoff('立即切句');
  await startHandoff();
  audit.cut=await sampleHandoff("p.handoff==='cut'&&p.shots.length===1&&shot.alpha===1&&Math.abs(dy)<.5&&p.focusLight===0&&p.wordProgress?.progress>0");
  assert(audit.cut&&await evaluate(band+".style.opacity===''"),'cut mode resolves the full caption and lyric immediately while the timed word sweep continues');
  await evaluate('setPlaybackIntent(false);audio.pause()');

  assert(await selection()===original,'caption settings and seeking preserve the selected media and queue slots');
};
