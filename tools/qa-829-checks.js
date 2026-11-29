'use strict';
module.exports=async({evaluate,call,click,capture,assert,wait,report})=>{
  await evaluate('ListeningStudio.closeMenu();closePanel();audio.pause();setPlaybackIntent(false);state.autoHide=false;state.comfortMotion=false;document.body.classList.remove("reduced-motion");setFocusHidden(false);await ListeningDesign.go("collage");');
  const sizes=[[820,720,1],[1024,768,1],[1180,780,1.5],[1279,800,1],[1280,800,1],[1440,900,1],[2560,1368,1]],results=[];
  for(const [width,height,scale]of sizes){
    await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:scale,mobile:false});
    for(const theme of ['dark','light'])for(const material of ['default','frosted','liquid']){
      await evaluate(`Appearance.set('${theme}');applyMaterial('${material}');setMaterialLevel('balanced',false);`);await wait(220);
      const layout=await evaluate(`(()=>{
        const right=['#collageStage','#collageImmersive','#lyricToggle','#openPanel'];
        const left=[...document.querySelectorAll('.room-toolbar > button,.room-toolbar > .room-views button,.room-toolbar > details > summary')].filter(e=>e.getClientRects().length&&!e.hidden);
        const elements=[...right.map(s=>document.querySelector(s)),...left],boxes=elements.map(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e),points=[[.5,.5],[.2,.2],[.8,.8]];return{id:e.id||e.textContent.trim(),x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom,visible:s.visibility==='visible'&&s.display!=='none'&&+s.opacity>0,hit:points.every(([x,y])=>{const h=document.elementFromPoint(r.x+r.width*x,r.y+r.height*y);return h===e||e.contains(h);})};});
        const overlaps=[];for(let i=0;i<4;i++)for(let j=i+1;j<boxes.length;j++){const a=boxes[i],b=boxes[j];if(Math.min(a.right,b.right)-Math.max(a.x,b.x)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y)>1)overlaps.push([a.id,b.id]);}
        return{width:innerWidth,height:innerHeight,scale:devicePixelRatio,boxes,overlaps};
      })()`);
      const right=layout.boxes.slice(0,4);
      assert(!layout.overlaps.length&&right.every(b=>b.visible&&b.hit&&b.width>=38&&b.height>=38&&b.x>=0&&b.y>=52&&b.right<=width&&b.bottom<=height),'Collage actions remain separate and clickable '+[width,scale,theme,material].join('/'),layout);
      results.push({width,height,scale,theme,material,boxes:right});
      if(material==='default'&&[820,1180,1440].includes(width))await capture('829-'+width+'-'+theme,0);
    }
    // Native pointer events exercise each real action after responsive reflow.
    await click('#collageStage');await wait(800);
    assert(await evaluate('MusicSpace.inspect().mode==="stage"&&MusicSpace.inspect().view==="single"'),'Lyrics stage shortcut opens stage at '+width);
    await evaluate('await ListeningDesign.go("collage")');await click('#collageImmersive');await wait(800);
    assert(await evaluate('MusicSpace.inspect().mode==="immersive"&&MusicSpace.inspect().view==="single"'),'Immersive shortcut opens listening at '+width);
    await evaluate('await ListeningDesign.go("collage")');await click('#openPanel');await wait(420);
    assert(await evaluate('!document.querySelector("#effectPanel").hidden&&document.querySelector("#effectPanel").getAttribute("aria-hidden")!=="true"'),'Settings shortcut opens panel at '+width);
    await evaluate('closePanel()');await wait(420);await click('#lyricToggle');await wait(800);
    assert(await evaluate('MusicSpace.inspect().mode==="stage"'),'Compact lyrics shortcut opens stage at '+width);
    await evaluate('await ListeningDesign.go("collage");setFocusHidden(true);');await wait(320);
    assert(await evaluate('(()=>{const e=document.querySelector("#collageStage"),r=e.getBoundingClientRect(),h=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return h===e||e.contains(h);})()'),'Collage shortcut stays reachable with playback controls idle at '+width);
    await evaluate('setFocusHidden(false)');
  }
  await call('Emulation.clearDeviceMetricsOverride');
  await evaluate('Appearance.set("dark");applyMaterial("default");ListeningStudio.set("fontSize",120);await ListeningDesign.go("immersive");');await wait(320);
  assert(await evaluate('document.querySelector("#collageJourney").getClientRects().length===0'),'Collage shortcuts leave no empty dock in single-track mode');
  report.collageActions829={layouts:results,nativeActions:sizes.length*4,emulation:'Native Electron window with CDP viewport and device scale overrides; 1180x780 at 150% matches the supplied 1770x1170 screenshot.'};
};
