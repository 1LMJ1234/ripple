'use strict';
module.exports=async({evaluate:ev,call,assert,capture,wait,report})=>{
  const audit=report.optics={frames:{},surfaces:{}};
  const geometry=()=>ev(`(()=>{
    const b=$('.transport'),s=$('.sidebar'),a=$('#sceneView'),r=b.getBoundingClientRect();
    const css=getComputedStyle(b);
    const keys=['#roomBack','#spaceMenu','#sceneView','#openPanel','#play','#next','#likeButton'];
    const hits=keys.map(k=>{const n=$(k),r=n.getBoundingClientRect();
      return [k,n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),r.x,r.y,r.width,r.height]});
    return {lens:GlassLens.inspect(),w:innerWidth,h:innerHeight,dpr:devicePixelRatio,
      overflow:[s.scrollWidth-s.clientWidth,b.scrollWidth-b.clientWidth],labelFits:a.scrollWidth<=a.clientWidth+1&&a.scrollHeight<=a.clientHeight+1,
      bar:[r.x,r.y,r.width,r.height],color:css.color,fill:css.backgroundImage.slice(0,150),filter:css.backdropFilter,hits};
  })()`);
  await ev(`(async()=>{await EntryMotion.finished;await ListeningDesign.go('immersive');setQuality('ultra',false);applyAmbientPreset('dusk_beacon',{announce:false,persist:false});
    state.intensity=100;Appearance.set('dark');setLyrics([{t:0,text:'暮色落在海上',trans:'Evening settles over the sea.'},{t:4,text:'你看得见那盏灯吗'}],'');})()`);
  await wait(960);
  for(const mode of ['default','liquid','frosted']){
    await ev(`applyMaterial('${mode}');true`);await wait(390);
    const sample=audit.surfaces[mode]=await geometry();
    assert(sample.hits.every(a=>a[1])&&sample.overflow.every(x=>x<=1)&&sample.labelFits,mode+' has no horizontal overflow or obstructed controls');
    assert(Math.abs(sample.hits[0][3]+sample.hits[0][5]*.5-sample.hits[2][3]-sample.hits[2][5]*.5)<=3,mode+' toolbar groups align');
    assert(sample.bar.every((x,i)=>Math.abs(x-audit.surfaces.default.bar[i])<.5),mode+' preserves transport bounds');
    audit.frames[mode]=await ev(`(async()=>{const start=performance.now(),n=BeaconScene.inspect().frames;let last=start;
      const intervals=[];
      for(let i=0;i<244;i++){
        const now=await new Promise(requestAnimationFrame);
        if(i>0)intervals.push(now-last);
        last=now;
      }
      intervals.sort((a,b)=>a-b);
      return {median:intervals[121],p95:intervals[230],sceneFrames:BeaconScene.inspect().frames-n,elapsed:performance.now()-start};})()`);
    await capture('01-'+mode);
  }
  const liquid=audit.surfaces.liquid,frosted=audit.surfaces.frosted;
  assert(liquid.filter.includes('rippleGlass')&&liquid.lens.scale>0&&liquid.lens.pixels<=98304,'the live bar owns one bounded refraction field');
  assert(!frosted.filter.includes('url')&&parseFloat(frosted.filter.split('blur(')[1])>=13,'frosted mode scatters without the lens');
  const [left,top,width,height]=liquid.bar;
  const move=(x,y)=>call('Input.dispatchMouseEvent',{type:'mouseMoved',x,y,button:'none'});
  audit.pointer={};
  for(const mode of ['frosted','liquid']){
    await ev(`applyMaterial('${mode}');Appearance.set('light');true`);await wait(325);
    await ev(`(()=>{
      window.opticsEvents=[];
      window.trackOptics=e=>opticsEvents.push({t:performance.now(),x:e.clientX,y:e.clientY,hit:!!e.target.closest('.transport'),type:e.pointerType});
      document.addEventListener('pointermove',trackOptics,true);
    })()`);
    await move(left+width*.22,top+7);await wait(168);
    await move(left+width*.68,top+7);await wait(187);
    const pointer=audit.pointer[mode]=await ev(`(()=>{
      document.removeEventListener('pointermove',trackOptics,true);
      const bar=$('.transport'),r=bar.getBoundingClientRect(),events=opticsEvents.slice(-6);
      delete window.trackOptics;delete window.opticsEvents;
      return {events,bar:[r.x,r.y,r.width,r.height],x:parseFloat(bar.style.getPropertyValue('--glass-light-x')),
        y:parseFloat(bar.style.getPropertyValue('--glass-light-y')),active:bar.classList.contains('liquid-engaged')};
    })()`);
    assert(pointer.active&&Math.abs(pointer.x-width*.68)<2&&Math.abs(pointer.y-7)<2&&
      pointer.bar.every((v,k)=>Math.abs(v-liquid.bar[k])<.5),mode+' follows the pointer without resizing the player');
    await capture('02-day-'+mode);
    await move(14,9);await wait(325);
  }
  await ev(`Appearance.set('dark');setTuneOpticalProbe();
    function setTuneOpticalProbe(){
      const node=document.createElement('div'),bar=$('.transport'),r=bar.getBoundingClientRect();
      node.id='qaGrid';
      Object.assign(node.style,{position:'fixed',pointerEvents:'none',zIndex:'15',left:(r.x-20)+'px',top:(r.y-20)+'px',width:(r.width+40)+'px',height:(r.height+40)+'px',
        background:'repeating-linear-gradient(38deg,#191a22 0px 8px,#fff7d0 8px 16px)'});
      bar.before(node);
    }`);
  await wait(550);
  const pic=async()=>{
    const img=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false,clip:{x:left,y:top,width,height,scale:1}});
    return img.data;
  };
  const bend=await pic();
  await ev(`$('#rippleGlass feDisplacementMap').setAttribute('scale','0')`);await wait(120);
  const flat=await pic();
  audit.distortion=await ev(`(async()=>{
    const bar=$('.transport');
    $('#rippleGlass feDisplacementMap').setAttribute('scale','${liquid.lens.scale}');
    $('#qaGrid').remove();
    const canvas=document.createElement('canvas'),g=canvas.getContext('2d',{willReadFrequently:true});
    const read=async(url)=>{
      const img=new Image();img.src='data:image/png;base64,'+url;await img.decode();
      canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
      g.drawImage(img,0,0);return g.getImageData(0,0,canvas.width,canvas.height).data;
    };
    const a=await read('${bend}'),b=await read('${flat}');
    const w=canvas.width,h=canvas.height;
    let border=0,inside=0,nb=0,ni=0;
    for(let y=0;y<h;y++)for(let x=Math.round(.1*w);x<.9*w;x++){
      const i=4*(y*w+x),diff=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);
      if(y>.03*h&&y<.14*h||y>.86*h&&y<.96*h){border+=diff;nb++;}
      if(y>.37*h&&y<.65*h){inside+=diff;ni++;}
    }
    return {w,h,rim:border/nb/3,center:inside/ni/3};
  })()`);
  assert(audit.distortion.rim>1&&audit.distortion.center<.5,'refraction bends the actual backdrop at the rim and leaves label backgrounds stable');
  await ev("setQuality('eco',false);true");await wait(210);
  assert((await geometry()).filter==='none','energy saving releases the live filter');
  await ev("setQuality('ultra',false);true");
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await wait(220);
  assert((await geometry()).filter==='none','reduced motion removes the lens');
  await call('Emulation.setEmulatedMedia',{features:[]});
  audit.docking={};
  for(const view of ['immersive','standard']){
    if(view==='standard'){
      await ev(`ListeningDesign.go('standard')`);
      await wait(740);
    }
    let previous;
    for(const dock of ['left','center','right']){
      const info=await ev(`(async()=>{
        const menu=$('select[name=menuDock]');
        menu.value='${dock}';menu.dispatchEvent(new Event('change'));
        await new Promise(r=>setTimeout(r,235));
        const controls=['#roomBack','#spaceMenu','#lyricToggle','#openPanel'];
        if('${view}'==='immersive')controls.push('#sceneView','#immersiveChoose');
        const boxes=controls.map(selector=>{
          const el=$(selector),b=el.getBoundingClientRect(),x=b.x+.5*b.width,y=b.y+.5*b.height;
          return {selector,x,y,hit:el.contains(document.elementFromPoint(x,y))};
        });
        const last=$('${view}'==='immersive'?'#immersiveChoose':'#spaceMenu');
        const gap=$('.header-actions').getBoundingClientRect().left-last.getBoundingClientRect().right;
        return {dock:document.body.dataset.menuDock,boxes,gap};
      })()`);
      audit.docking[view+'-'+dock]=info;
      assert(info.dock===dock&&info.boxes.every(b=>b.hit&&Math.abs(b.y-info.boxes[0].y)<1.6)&&info.gap>=7,view+' aligns controls and leaves hit targets clear at '+dock);
      if(previous)assert(info.boxes[0].x>previous+2,view+' respects menu placement at '+dock);
      previous=info.boxes[0].x;
      if(dock==='right'||dock==='left'&&view==='standard')await capture('03-'+view+'-'+dock);
    }
  }
  await ev(`document.querySelector('select[name=menuDock]').value='left';$('select[name=menuDock]').dispatchEvent(new Event('change'))`);
};
