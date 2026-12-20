'use strict';
// Use the same temporary profile on three launches. No restart or write to
// the user's profile is needed. Validate the actual Chromium process state.
module.exports=async({evaluate:ev,assert,click,key,capture,wait,report,mode,call})=>{
  const shared=mode==='render-shared',restored=mode==='render-restored';
  const check=async(test,label)=>{
    const until=Date.now()+5200;
    while(Date.now()<until&&!await ev(test))await wait(70);
    assert(await ev(test),label);
  };
  await ev("Appearance.set('"+(shared?'light':'dark')+"');openPanel('tools');UiLayout.reveal('.performance-card');true");
  await wait(720);
  await click('#advancedPerformance > summary');
  await check("$('#advancedPerformance').open&&!$('#cpuPainting').disabled&&!$('#cpuPainting').hasAttribute('aria-busy')",'the advanced panel reads the local preference');
  report.initial=await ev("ripple.interfaceRendering()");
  const info=report.initial;
  assert(!info.external&&info.startup===shared&&info.cpuPainting===shared,'startup uses only this profile and no command-line override');
  assert(shared?info.rasterization==='disabled_software':info.rasterization.startsWith('enabled'),'actual Chromium rasterization matches the startup choice');
  assert([info.compositing,info.webgl,info.webgl2].every(n=>n.startsWith('enabled')),'hardware compositing and both WebGL paths remain enabled');
  assert(await ev("ripple.interfaceRenderingSave('false')")===null,'the bridge refuses anything other than a boolean preference');
  await ev("UiLayout.reveal('.raster-preference');true");
  await wait(720);
  report.view=await ev(`(()=>{
    const b=$('#cpuPainting'),box=b.getBoundingClientRect(),s=$('#cpuPaintingStatus'),p=b.parentElement;
    return {label:b.textContent.trim(),checked:b.getAttribute('aria-checked'),status:s.textContent,top:box.y,
      width:box.width,height:box.height,overflow:p.scrollWidth-p.clientWidth,bottom:s.getBoundingClientRect().bottom,available:innerHeight};
  })()`);
  const v=report.view;
  assert(v.checked===String(shared)&&v.status.includes(shared?'当前由 CPU':'当前由 GPU'),'the setting distinguishes the current renderer from next launch');
  assert(v.top>=0&&v.height>=34&&v.width>150&&v.overflow<2&&v.bottom<=v.available,'switch and rendering status fit together');
  await capture('current');
  if(!restored){
    await click('#cpuPainting');
    const done="!$('#cpuPainting').hasAttribute('aria-busy')&&$('#cpuPainting').getAttribute('aria-checked')===";
    await check(done+JSON.stringify(String(!shared)),'the button reflects the saved value');
    assert(await ev("$('#cpuPaintingStatus').textContent.includes('完全退出')&&document.activeElement===$('#cpuPainting')"),'changing the preference does not restart or steal focus');
    await capture('pending');
    if(!shared){
      await key(' ','Space',32);
      await check(done+"'false'",'space can undo a pending graphics change');
      assert(await ev("!$('#cpuPaintingStatus').textContent.includes('完全退出')"),'undo removes the pending restart notice');
      // A native button activates on the Enter keypress. CDP needs its
      // carriage return to generate a keypress as well as keydown.
      const enter={key:'Enter',code:'Enter',windowsVirtualKeyCode:13};
      await call('Input.dispatchKeyEvent',{type:'keyDown',...enter,text:'\r'});
      await call('Input.dispatchKeyEvent',{type:'keyUp',...enter});
      await check(done+"'true'",'enter can opt back in');
    }
    report.next=await ev('ripple.interfaceRendering()');
    assert(report.next.cpuPainting===!shared&&report.next.startup===shared&&report.next.rasterization===info.rasterization,'only the saved choice changes before restart');
  }
  await ev(`(async()=>{
    closePanel();await EntryMotion.finished;
    await SourceBrowser.original();await ListeningDesign.go('immersive');
    applyAmbientPreset('dusk_beacon',{announce:false,persist:false});setQuality('ultra',false);
  })()`);
  await check("BeaconScene.inspect().mode==='webgl'&&!BeaconScene.inspect().error&&!audio.paused",'the coastal scene renders on WebGL during playback');
  await capture('coast');
  report.boundaries.push('Shared temporary profile for three launches. Native clicks and keyboard input, no forced restart or settings import.');
};
