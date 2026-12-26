/* RP-02 viewer. One lazy WebGL context; the existing player owns sound and scheduling. */
(function(root){
  'use strict';
  const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:a));
  const smooth=v=>{v=clamp(v);return v*v*(3-2*v);};
  // Zero velocity at both ends: a dolly that starts and stops without a jolt.
  const smoother=v=>{v=clamp(v);return v*v*v*(v*(v*6-15)+10);};
  const guide=typeof module==='object'&&module.exports?require('./record-geometry'):root.RecordGeometry;
  const views=Object.freeze({hero:[.055,.343,.668],top:[0,.864,.106],front:[.027,.205,.766],needle:[.192,.140,.227]});
  const homeTarget=[0,.044,0];
  // #turntable draws the deck in a 640x480 box with the platter at (270,240) r=186.
  // The flat camera reproduces that exact projection, so swapping 2D and 3D never
  // moves the record: the two layers coincide for the whole dissolve.
  const LAYOUT=Object.freeze({width:640,height:480,discX:270,discY:240,discR:186});
  const MORPH=Object.freeze({in:560,out:480,dissolve:.26});
  const DECK_VIEW_KEY='ripple-deck-view';
  const DECK_CAMERA_KEY='ripple-deck-camera';
  const {exchangePose}=guide;
  function presetName(name){return typeof name==='string'&&Object.hasOwn(views,name)?name:'hero';}
  function viewPosition(name){return [...views[presetName(name)]];}
  // Where the drawing puts the platter, in CSS pixels inside the surface box.
  function discRect(width,height){
    const w=Math.max(1,Number(width)||1),h=Math.max(1,Number(height)||1);
    const scale=Math.min(w/LAYOUT.width,h/LAYOUT.height);
    return {x:(w-LAYOUT.width*scale)/2+LAYOUT.discX*scale,y:(h-LAYOUT.height*scale)/2+LAYOUT.discY*scale,r:LAYOUT.discR*scale,scale};
  }
  // Top-down camera whose projection of the platter equals that drawing box.
  function flatPose(options){
    const o=options||{},w=Math.max(1,Number(o.width)||1),h=Math.max(1,Number(o.height)||1);
    const fov=Number.isFinite(o.fov)&&o.fov>1?o.fov:38,tan=Math.max(.0001,Math.tan(fov*Math.PI/360));
    const box=discRect(w,h),radius=Number.isFinite(o.radius)?Math.max(.001,o.radius):.139;
    const plane=Number.isFinite(o.plane)?o.plane:.0845,x=Number.isFinite(o.x)?o.x:-.045,z=Number.isFinite(o.z)?o.z:-.015;
    const distance=radius*(h/2)/(box.r*tan),perUnit=(h/2)/(distance*tan);
    const cameraX=x-(box.x-w/2)/perUnit,cameraZ=z-(box.y-h/2)/perUnit;
    return {position:[cameraX,plane+distance,cameraZ],target:[cameraX,plane,cameraZ],up:[0,0,-1],distance,box,perUnit};
  }
  // One continuous take: the camera holds on the drawing's exact framing while the
  // two layers cross-fade, then a single dolly does the rest. Nothing is cut.
  function morphLayers(progress,to3d){
    const p=clamp(progress),edge=clamp(MORPH.dissolve,.05,.45);
    const mix=to3d?smooth(p/edge):smooth((p-(1-edge))/edge);
    const scene=to3d?mix:1-mix;
    return {scene,drawing:1-scene,progress:p};
  }
  // Camera time is offset so the dolly is stationary during the dissolve: a locked
  // camera means the projected platter and the drawn platter are pixel identical.
  function morphCamera(progress,to3d){
    const p=clamp(progress),edge=clamp(MORPH.dissolve,.05,.45);
    return to3d?clamp((p-edge)/(1-edge)):clamp(p/(1-edge));
  }
  function morphDuration(to3d,reduced){return reduced?0:(to3d?MORPH.in:MORPH.out);}
  function savedMode(){try{return localStorage.getItem(DECK_VIEW_KEY)==='2d'?'2d':'3d';}catch{return '3d';}}
  // Profiles predating camera presets have only the separate 2D/3D key.
  // Manual orbit and zoom are temporary, so never save their coordinates.
  function savedCamera(){try{return presetName(localStorage.getItem(DECK_CAMERA_KEY));}catch{return 'hero';}}
  // Meter and lamps subscribe to the shared analyser. A paused deck never owns a timer.
  function measureDeck(input,scale=1){
    const amount=clamp(scale,0,1.5),level=k=>clamp(input?.[k])*amount;
    const bass=level('bass'),voice=level('voice'),air=level('air');
    const swell=level('swell'),phrase=level('phrase'),energy=level('energy');
    const bands=Array.from({length:12},(_,i)=>{
      const channel=i<4?bass:i<8?voice:air;
      return clamp(.88*amount*clamp(input?.bands?.[i])+.34*channel+.13*swell);
    });
    return {warm:clamp(bass*.65+swell*.37+energy*.26),cool:clamp(.65*air+.48*voice+.28*phrase),bands};
  }
  // One mechanical phase for the sleeve, WebGL pressing and aluminium rim.
  // Speed is relative to 33 1/3 rpm. Integrate the two parts of a ramp
  // analytically so the same gesture travels the same arc at 30 or 120 Hz.
  const turn=2*Math.PI,spinRate=turn/1.8;
  function advanceRotor(rotor,seconds,requested,brake=false){
    const goal=clamp(requested,0,4),v=rotor.speed;
    const dt=Math.max(0,Number.isFinite(seconds)?seconds:0);
    if(!dt||!v&&!goal)return;
    if(goal>=v&&goal>0)rotor.nominal=goal;
    const acceleration=(rotor.nominal||1)/(goal>v?.238:brake?.186:.346);
    const diff=goal-v, ramp=Math.abs(diff)/acceleration;
    const next=ramp<=dt?goal:v+Math.sign(diff)*acceleration*dt;
    const arc=spinRate*((v+next)*.5*Math.min(ramp,dt)+goal*Math.max(0,dt-ramp));
    rotor.speed=next;
    rotor.angle-=arc;
  }
  const core={measureDeck,advanceRotor,exchangePose,presetName,viewPosition,discRect,flatPose,morphLayers,morphCamera,morphDuration,LAYOUT,MORPH};
  if(typeof module==='object'&&module.exports){module.exports=core;return;}
  let host,canvas,toolbar,modeBar,note,svgEl,veil,THREE,renderer,scene,camera,controls,model,environment,floor,observer;
  let fillLight,keyLight,rimLight;
  let artworkInTransit=false;
  const rotor={angle:0,speed:0};
  let rotorTime=null,drawingClock=null;
  let loading=null,active=false,initialized=false,failed='',lost=false,dirty=true,disposed=false;
  let viewport={width:1,height:1},lastFrame=0,settleUntil=0,orbiting=false,needleDragging=false,pointer=null,flight=null;
  let phase='',lastStamp='',theme='',coverKey='',coverSource='',coverTicket=0,currentTexture=null,pendingTexture=null,pendingTrack=null,pendingCoverUrl;
  let renderedFrames=0,lastRenderMs=0,dpr=1,dprScale=1,dprAverage=0,dprFrames=0,recordBase=null,target3d=null,scratch=null,roomEl=null,kicking=false;
  let preset=savedCamera();
  let preferredMode=savedMode(),mode=preferredMode,sceneOpacity=0,drawingOpacity=1,fallbackNote='';
  const $=selector=>document.querySelector(selector);
  const roomNode=()=>roomEl&&roomEl.isConnected?roomEl:(roomEl=document.getElementById('vinylRoom'));
  const quiet=()=>!motionAllowed()||document.hidden;
  function visible(){if(!host||disposed||document.hidden||document.body.dataset.view!=='player'||document.body.dataset.singleMode!=='vinyl'||document.body.dataset.playbackView!=='single')return false;return state.activeView==='player';}
  function invalidate(ms=180){dirty=true;settleUntil=Math.max(settleUntil,performance.now()+(quiet()?0:ms));if(typeof startRenderLoop==='function')startRenderLoop();}
  // A user switch must land on the very next frame, not on the idle pump's next slot.
  // 只推进唱机自己的那一帧（画布小、代价低），再让整页渲染循环立刻排下一帧；
  // 之前直接 force 整页 draw 会在点击回调里同步渲染两次场景，反而把响应推后 ~100ms。
  function kick(){
    if(kicking)return;kicking=true;
    try{
      if(typeof state!=='undefined'&&state){
        if(state.renderWakeTimer){clearTimeout(state.renderWakeTimer);state.renderWakeTimer=0;}
        if(state.renderFrame){cancelAnimationFrame(state.renderFrame);state.renderFrame=0;}
        state.nextRenderAt=0;
      }
    }catch{}
    if(typeof startRenderLoop==='function')startRenderLoop();
    try{frame(performance.now());}catch{}
    if(typeof scheduleRenderTick==='function'){try{scheduleRenderTick(0);}catch{}}
    kicking=false;
  }
  function setNote(text){if(note&&note.textContent!==text)note.textContent=text;}
  let lamps,readout,leds,glint,signal=measureDeck(),meterTime=-Infinity,resting=false;
  function installLamps(heading){
    if(!heading)return;
    const lights=document.createElement('div');
    lights.className='deck-ambient';lights.setAttribute('aria-hidden','true');
    lights.innerHTML='<i></i><i></i>';
    const stage=heading.closest('.turntable-stage');
    heading.append(lights);
    lamps=lights.children;
    const rails=document.createElement('div');
    rails.className='deck-rails';rails.setAttribute('aria-hidden','true');
    for(const side of ['low','high']){
      const meter=document.createElement('div');
      meter.className='deck-scale '+side;
      for(let i=0;i<6;i++){
        const slot=document.createElement('span');slot.append(document.createElement('i'));
        meter.append(slot);
      }
      rails.append(meter);
    }
    heading.append(rails);
    readout=rails.querySelectorAll('i');
    leds=host.querySelectorAll('#deckLeds rect[transform]');
    glint=host.querySelector('#vinylInlay');
    stage.addEventListener('pointermove',e=>{
      if(!active||quiet()||e.pointerType==='touch')return;
      const box=stage.getBoundingClientRect(),x=clamp((e.clientX-box.left)/box.width);
      lights.style.setProperty('--deck-follow',((x-.5)*16).toFixed(2)+'%');
    },{passive:true});
    stage.addEventListener('pointerleave',()=>{lights.style.removeProperty('--deck-follow');});
  }
  function illuminate(now){
    if(!lamps)return;
    const scale=clamp(state.intensity/100)*clamp((state.musicGlow??100)/100,0,1.5);
    const parked=quiet()||audio.paused||!scale||!state.tracks[state.current]||!root.ScenePulse?.value;
    if(parked&&resting||!parked&&now-meterTime<32)return;
    const dt=Math.min(160,Math.max(0,now-meterTime));meterTime=now;
    const input=measureDeck(parked?null:root.ScenePulse.value,scale);
    const ease=(x,y)=>parked?0:x+(y-x)*(1-Math.exp(-dt/(y>x?36:160)));
    signal.warm=ease(signal.warm,input.warm);
    signal.cool=ease(signal.cool,input.cool);
    lamps[0].style.opacity=(.18+.78*signal.warm).toFixed(2);
    lamps[1].style.opacity=(.20+.78*signal.cool).toFixed(2);
    if(glint)glint.style.opacity=(.24+.64*signal.cool).toFixed(2);
    for(let i=0;i<12;i++){
      const v=signal.bands[i]=ease(signal.bands[i],input.bands[i]);
      readout[i].style.transform='scaleX('+(v*.96+.04).toFixed(2)+')';
      readout[i].style.opacity=(.5+v*.5).toFixed(2);
      leds[i]?.setAttribute('transform','translate(0 19) scale(1 '+(.07+.93*v).toFixed(2)+')');
    }
    resting=parked;
    if(initialized&&mode==='3d')dirty=true;
  }
  function mount(target){
    if(host||!target)return;host=target;host.classList.add('turntable-surface');svgEl=target.querySelector('#turntable');
    canvas=document.createElement('canvas');canvas.id='turntable3dCanvas';canvas.setAttribute('role','img');canvas.setAttribute('aria-label','3D 唱片播放器，拖动空白处旋转，滚轮缩放');canvas.hidden=true;host.prepend(canvas);
    // 交叉淡化那一下的柔光罩：两层画面同构图时亮起，把"换层"藏进一次呼吸里。
    veil=document.createElement('div');veil.className='deck3d-veil';veil.setAttribute('aria-hidden','true');host.append(veil);
    modeBar=document.createElement('div');modeBar.className='deck3d-mode';modeBar.setAttribute('role','group');modeBar.setAttribute('aria-label','唱机视图');
    for(const[id,label,value,title]of [['deckView2d','2D','2d','平面唱机'],['deckView3d','3D','3d','立体唱机']]){
      const b=document.createElement('button');b.id=id;b.type='button';b.textContent=label;b.dataset.deckMode=value;b.title=title;b.setAttribute('aria-pressed',String(value===mode));b.onclick=()=>setMode(value);modeBar.append(b);
    }
    const presentation=document.createElement('div');presentation.className='deck-presentation-tools';const heading=host.closest('.turntable-stage')?.querySelector('.now-record');
    if(heading){heading.append(presentation);installLamps(heading);}else host.before(presentation);
    presentation.append(modeBar);
    toolbar=document.createElement('div');toolbar.className='deck3d-views';toolbar.setAttribute('role','group');toolbar.setAttribute('aria-label','唱机视角');
    for(const [id,label,name] of [['deck3dHero','整机','hero'],['deck3dTop','俯瞰','top'],['deck3dFront','低角度','front'],['deck3dNeedle','看唱针','needle']]){
      const b=document.createElement('button');
      b.id=id;b.type='button';b.textContent=label;b.title='切换到'+label+'视角';
      b.dataset.cameraPreset=name;
      b.setAttribute('aria-pressed',String(name===preset));
      b.onclick=()=>{
        if(!active||!initialized||mode!=='3d'||failed||lost)return;
        resetView(name);
        try{localStorage.setItem(DECK_CAMERA_KEY,name);}catch{}
      };
      toolbar.append(b);
    }
    toolbar.hidden=true;presentation.append(toolbar);
    // Reuse the room's help line, outside the platter and its front console.
    note=host.closest('.turntable-stage')?.querySelector('.needle-help');
    if(!note){note=document.createElement('small');note.className='deck3d-hint';host.append(note);}
    note.setAttribute('aria-live','polite');
    observer=new ResizeObserver(entries=>{const r=entries[0].contentRect;if(r.width<=1||r.height<=1)return;viewport={width:r.width,height:r.height};refitViewport();
      // The reveal waits for a measured surface: the flat pose is derived from it.
      if(initialized&&active&&mode==='3d'&&!flight&&sceneOpacity<=0)arrive();else invalidate(60);});observer.observe(host);
    canvas.addEventListener('webglcontextlost',e=>{
      e.preventDefault();
      if(disposed)return;
      if(mode==='3d'){remember();alignDrawing(drawingSpin());}
      lost=true;failed='3D 视图暂不可用';
      flight=null;pointer=null;orbiting=false;needleDragging=false;
      host.classList.remove('three-ready','deck3d-morphing');toolbar.hidden=true;
      releaseScene();
      setMode('2d',{persist:false,force:true,animate:false,reason:'3D 视图暂不可用，已切回平面唱机'});
    });
    canvas.addEventListener('webglcontextrestored',()=>{
      if(disposed)return;
      lost=false;failed='';
      // A GPU fallback is temporary. An explicit 2D choice made during
      // recovery still wins, and a hidden deck waits until the next visit.
      setMode(preferredMode,{persist:false,force:true});
    });
    new MutationObserver(()=>{if(initialized&&theme!==Appearance.resolved)invalidate();}).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
    document.addEventListener('visibilitychange',()=>{if(document.hidden){pointer=null;orbiting=false;}else{sync();invalidate();}});
    window.addEventListener('unload',()=>{disposed=true;observer?.disconnect();release();},{once:true});
    sync();applyModeChrome();
  }
  function sync(){
    if(!host)return;const next=visible();
    if(active===next){if(next&&mode==='3d'&&!initialized&&!loading&&!failed&&!lost)void ensure();return;}
    if(active&&!next)remember();
    rotorTime=null;rotor.speed=0;
    active=next;dirty=true;meterTime=-Infinity;resting=false;pointer=null;needleDragging=false;orbiting=false;
    if(flight)finishFlight();
    if(controls)controls.enabled=active&&mode==='3d';
    if(!active){signal=measureDeck();if(renderer&&!lost){renderer.setSize(1,1,false);renderer.clear();}return;}
    if(mode!=='3d')return;
    if(initialized&&!lost&&!failed){
      host.classList.add('three-ready');toolbar.hidden=false;
      if(sceneOpacity<=0){if(viewport.width>1)arrive();}else{canvas.hidden=false;refitViewport();}
      invalidate();
    }else if(!failed&&!lost)void ensure();
  }
  // This CubeUV map is the exact half-float result of filtering the static
  // room. Local loading avoids compiling the PMREM filter on the first turn.
  // Rebuild it with tools/bake-turntable-light.cjs after changing Three.
  async function roomLight(){
    try{
      const res=await fetch(new URL('./assets/turntable-room.pmrem.gz',document.baseURI));
      if(!res.ok)throw Error('Unavailable local probe');
      const raw=await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      const header=new DataView(raw);
      const w=header.getUint32(8,true),h=header.getUint32(12,true);
      if(header.getUint32(0)!==0x52504c31||header.getUint32(4,true)!==Number(THREE.REVISION)||
        w!==768||h!==1024||raw.byteLength!==16+w*h*8)throw Error('Incompatible reflection map');
      const texture=new THREE.DataTexture(new Uint16Array(raw,16),w,h,THREE.RGBAFormat,THREE.HalfFloatType);
      texture.mapping=THREE.CubeUVReflectionMapping;
      texture.name='Ripple · RoomEnvironment';
      texture.colorSpace=THREE.LinearSRGBColorSpace;
      texture.minFilter=texture.magFilter=THREE.LinearFilter;
      texture.needsUpdate=true;
      return {texture,baked:true,dispose:()=>texture.dispose()};
    }catch{
      // A missing map (e.g. partial local update) keeps the original path.
      const {RoomEnvironment}=await import('./vendor/RoomEnvironment.js');
      return {create(target){
        const filter=new THREE.PMREMGenerator(target),room=new RoomEnvironment();
        try{return filter.fromScene(room,.04);}
        finally{room.dispose();filter.dispose();}
      }};
    }
  }
  async function ensure(){
    if(loading||initialized||disposed)return loading;
    setNote('正在准备唱机…');
    loading=(async()=>{
      // The drawing remains interactive while the first cover lands. A cold
      // graphics context and room lighting must not starve that transition.
      await Promise.resolve();
      await window.UiMotion?.settling?.(document.getElementById('deckModel'));
      if(disposed||mode!=='3d'||!visible())return;
      const [three,orbit]=await Promise.all([import('./vendor/three.module.js'),import('./vendor/OrbitControls.js')]);
      if(disposed||mode!=='3d'||!visible())return;
      THREE=three;
      const light=await roomLight();
      if(disposed||lost||mode!=='3d'||!visible()){light.dispose?.();return;}
      renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'default'});
      renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;
      renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;
      scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(28,1,.01,5);camera.position.fromArray(views.hero);scratch=new THREE.Vector3();
      model=Turntable3DModel.build(THREE,{theme:Appearance.resolved});recordBase=model.record.position.clone();scene.add(model.group);
      const rig=SceneMaterials.stageRig('vinyl');
      fillLight=new THREE.HemisphereLight(0xeaf1f5,0x4d525a);
      keyLight=new THREE.DirectionalLight(rig.key);keyLight.position.set(-.36,.86,.19);keyLight.castShadow=true;
      keyLight.shadow.mapSize.set(1024,1024);keyLight.shadow.radius=5;
      Object.assign(keyLight.shadow.camera,{left:-.38,right:.38,top:.38,bottom:-.38,near:.05,far:2});
      keyLight.shadow.camera.updateProjectionMatrix();keyLight.shadow.bias=-.00018;keyLight.shadow.normalBias=.0008;
      rimLight=new THREE.DirectionalLight(rig.bounce);rimLight.position.set(.42,.24,-.51);
      scene.add(fillLight,keyLight,rimLight);
      environment=light.create?light.create(renderer):light;
      scene.environment=environment.texture;
      scene.environmentIntensity=.7;
      const bounds=new THREE.Box3().setFromObject(model.group);floor=new THREE.Mesh(new THREE.PlaneGeometry(1.4,1.4),new THREE.ShadowMaterial({opacity:.2,depthWrite:false}));floor.rotation.x=-Math.PI/2;floor.position.y=bounds.min.y-.001;floor.receiveShadow=true;scene.add(floor);
      const warmth={value:0};
      floor.userData.warmth=warmth;
      floor.material.onBeforeCompile=shader=>{
        shader.uniforms.warmth=warmth;
        shader.vertexShader='varying vec2 tableXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\n tableXZ=position.xy;');
        shader.fragmentShader='varying vec2 tableXZ; uniform float warmth;\n'+shader.fragmentShader.replace('#include <tonemapping_fragment>',`
          vec2 q=abs(tableXZ)-vec2(.201,.151);
          float edge=length(max(q,vec2(0.)))+min(max(q.x,q.y),0.)-.008;
          float shade=1.-smoothstep(-.045,.055,edge);
          float feet=length(abs(tableXZ)-vec2(.175,.143));
          float close=1.-smoothstep(.020,.046,feet);
          float bounce=exp(-abs(edge)*53.)*warmth;
          gl_FragColor.rgb+=vec3(1.,.56,.25)*bounce*.11;
          gl_FragColor.a=max(gl_FragColor.a,.56*shade+.34*close+.06*bounce);
          gl_FragColor.a*=1.-smoothstep(.032,.085,edge);
          #include <tonemapping_fragment>`);
      };
      controls=new orbit.OrbitControls(camera,canvas);controls.target.fromArray(homeTarget);controls.enableDamping=true;controls.dampingFactor=.13;controls.enablePan=false;controls.minDistance=.16;controls.maxDistance=1.9;controls.minPolarAngle=.12;controls.maxPolarAngle=Math.PI*.48;controls.update();
      controls.addEventListener('start',()=>{orbiting=true;preset=null;if(flight)interrupt();toolbar.querySelectorAll('[aria-pressed]').forEach(n=>n.setAttribute('aria-pressed','false'));invalidate(100);});
      controls.addEventListener('change',()=>invalidate(160));controls.addEventListener('end',()=>{orbiting=false;remember();invalidate(350);});
      bindCanvas();failed='';lost=false;theme='';lastStamp='';phase='';coverKey='';
      placeFlat();setLayers(0,1);if(canvas)canvas.hidden=true;toolbar.hidden=true;renderer.setSize(1,1,false);
      // 先把着色器编译完再显示：否则第一次揭示的那一帧会卡一下，看起来像"跳出来"。
      try{
        if(renderer.compileAsync)await renderer.compileAsync(scene,camera);
        else renderer.compile(scene,camera);
      }catch{}
      if(disposed||lost||!renderer)return;
      initialized=true;
      applyModeChrome();
      // The reveal starts only once the surface has been measured, so the first
      // projected frame already sits exactly on the drawing.
      const shown=visible();active=shown;
      if(shown&&mode==='3d'){if(viewport.width>1)arrive();else invalidate(120);}
    })().catch(error=>{failed=String(error?.message||error);host.classList.remove('three-ready');toolbar.hidden=true;release();setMode('2d',{persist:false,force:true,animate:false,reason:'立体视图暂不可用，拖动唱针仍可定位'});}).finally(()=>{loading=null;});
    return loading;
  }
  function bindCanvas(){
    // Capture before OrbitControls: physical controls retain their existing playback actions.
    canvas.addEventListener('pointerdown',physicalDown,true);canvas.addEventListener('pointermove',physicalMove,true);canvas.addEventListener('pointerup',physicalUp,true);canvas.addEventListener('pointercancel',physicalCancel,true);
  }
  function physicalDown(e){
    if(!ready()||e.button!==0||pointer)return;
    if(flight)interrupt();
    const hit=hitAt(e.clientX,e.clientY);
    if(!hit)return;
    const action=hit.object.userData.action;
    if(!['play','power','previous','next','volume','tonearm'].includes(action))return;
    if(action==='tonearm'){
      const button=$('#stylus');
      if(button.getAttribute('aria-disabled')==='true'||root.RecordRoom.cueActive)return;
      e.stopImmediatePropagation();e.preventDefault();
      button.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:e.pointerId,pointerType:e.pointerType,button:0,buttons:1,clientX:e.clientX,clientY:e.clientY}));
      return;
    }
    e.stopImmediatePropagation();e.preventDefault();
    document.getElementById(action==='power'?'play':action)?.focus({preventScroll:true});
    pointer={id:e.pointerId,action,x:e.clientX,y:e.clientY,moved:false};
    if(action==='volume'){
      const z=onPlane(e.clientX,e.clientY,.072)?.z??hit.point.z;
      const offset=z-guide.volumeZ(state.volume);
      pointer.cap=Math.abs(offset)<.009;
      pointer.offset=pointer.cap?offset:0;
    }
    canvas.setPointerCapture(e.pointerId);invalidate();
  }
  function moveFader(e,drag){
    const point=onPlane(e.clientX,e.clientY,.072);
    if(!point)return;
    const value=guide.faderVolume(point.z-drag.offset);
    if(value!==state.volume){setVolume(value,false);invalidate();}
  }
  function physicalMove(e){
    if(!pointer||e.pointerId!==pointer.id)return;
    e.stopImmediatePropagation();
    if(Math.hypot(e.clientX-pointer.x,e.clientY-pointer.y)>3)pointer.moved=true;
    if(pointer.action==='volume'&&pointer.moved)moveFader(e,pointer);
  }
  function physicalUp(e){
    if(!pointer||e.pointerId!==pointer.id)return;
    e.stopImmediatePropagation();
    const p=pointer;pointer=null;
    if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
    if(p.action==='volume'){
      if(!p.moved&&p.cap)toggleMute();
      else moveFader(e,p);
    }else if(!p.moved)document.getElementById(p.action==='power'?'play':p.action)?.click();
    invalidate();
  }
  function physicalCancel(){pointer=null;invalidate();}
  function cameraRay(x,y){
    if(!ready())return null;
    const rect=canvas.getBoundingClientRect();
    if(rect.width<=0||rect.height<=0)return null;
    const ray=new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x-rect.x)/rect.width*2-1,-(y-rect.y)/rect.height*2+1),camera);
    return ray;
  }
  function hitAt(x,y){return cameraRay(x,y)?.intersectObjects(model.controls,false)[0]||null;}
  function onPlane(x,y,height){
    const ray=cameraRay(x,y);
    return ray?.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),-height),new THREE.Vector3())||null;
  }
  function volumePoint(level){return ready()?project(new THREE.Vector3(guide.deck.faderX,.072,guide.volumeZ(level))):null;}
  // Frame the cabinet, the feet and the counterweight at the current panel
  // aspect. A user orbit is left untouched. The extreme close-up stays tight.
  function presetGoal(name=preset||'hero'){
    const close=name==='needle';
    const target=close?model.needlePosition(.5).toArray():homeTarget;
    const pose=poseFor({position:viewPosition(name),target});
    if(close)return pose;
    const inv=pose.quaternion.clone().invert();
    const dist=pose.position.distanceTo(pose.target);
    const direction=pose.position.clone().sub(pose.target).normalize();
    const edge=new THREE.Vector3(),tanV=Math.tan(camera.fov*Math.PI/360);
    const tanH=tanV*Math.max(.45,viewport.width/Math.max(1,viewport.height));
    let fit=dist;
    function include(x,y,z){
      edge.set(x,y,z).sub(pose.target).applyQuaternion(inv);
      fit=Math.max(fit,edge.z+Math.abs(edge.x)/(.904*tanH),edge.z+Math.abs(edge.y)/(.908*tanV));
    }
    for(const x of [-.22,.22])for(const z of [-.17,.17]){
      include(x,.018,z);include(x,.063,z);include(x*.8,0,z*.85);
    }
    include(.148,.13,-.17);include(.185,.126,-.133);
    pose.position.copy(pose.target).addScaledVector(direction,Math.min(controls.maxDistance,fit));
    return pose;
  }
  function refitViewport(){
    if(!initialized||!active||mode!=='3d'||orbiting||!preset)return;
    target3d=presetGoal(preset);
    if(flight?.to==='3d')flight.goal=target3d;
    else if(sceneOpacity>=1&&!flight){
      camera.position.copy(target3d.position);camera.quaternion.copy(target3d.quaternion);
      controls.target.copy(target3d.target);
      controls.update(0);
    }
  }
  function resetView(name='hero'){
    if(!initialized||mode!=='3d')return;
    if(flight)interrupt();
    if(controls){controls.enableDamping=false;controls.update(0);controls.enableDamping=true;}
    // Aim at the full playable groove arc. The tip moves against a stable
    // frame as the track advances, including during a drag or a seek.
    preset=presetName(name);target3d=presetGoal(preset);
    flyTo('3d',target3d);
    toolbar.querySelectorAll('button').forEach(n=>n.setAttribute('aria-pressed',String(n.dataset.cameraPreset===preset)));
  }
  /* ---------------------------------------------------------------- deck mode */
  function setMode(next,options){
    options=options||{};const target=next==='3d'?'3d':'2d';
    if(options.persist!==false&&target!==preferredMode){
      preferredMode=target;
      try{localStorage.setItem(DECK_VIEW_KEY,target);}catch{}
    }
    if(target===mode&&!options.force){applyModeChrome();return;}
    if(target==='2d'&&mode==='3d'&&!flight)remember();
    mode=target;
    fallbackNote=options.reason||'';
    applyModeChrome();
    if(target==='2d'){
      if(!initialized||lost||failed){setLayers(0,1);if(canvas)canvas.hidden=true;return;}
      remember();
      if(!active||options.animate===false||quiet()){settle2d();return;}
      flyTo('2d',flatGoal());
      return;
    }
    // 3D: the projection is placed exactly over the drawing before it is revealed.
    if(initialized&&!lost&&!failed){if(active)arrive();return;}
    if(failed||lost)return;
    if(active)void ensure();
  }
  function applyModeChrome(){
    if(!modeBar)return;
    modeBar.querySelectorAll('button').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.deckMode===mode));b.disabled=b.dataset.deckMode==='3d'&&Boolean(failed||lost);});
    document.body.dataset.deckView=mode;
    if(!initialized||mode!=='3d')toolbar.hidden=true;
    else toolbar.hidden=!active;
    if(!initialized)setNote(mode==='2d'?(fallbackNote||'平面唱机 · 拖动唱针定位 · 可切到立体'):'正在准备唱机…');
    else setNote(mode==='3d'?'拖动旋转 · 滚轮缩放 · 拖针定位':(fallbackNote||'平面唱机 · 拖动唱针定位 · 可切到立体'));
    if(svgEl)svgEl.setAttribute('aria-hidden',String(mode==='3d'&&sceneOpacity>=1));
  }
  function flatGoal(){
    if(!camera||!THREE)return null;
    const pose=flatPose({width:viewport.width,height:viewport.height,fov:camera.fov,radius:model.recordRadius,plane:model.recordSurfaceY,x:model.recordCenter.x,z:model.recordCenter.z});
    return poseFor(pose);
  }
  function poseFor(pose){
    const position=new THREE.Vector3().fromArray(pose.position),target=new THREE.Vector3().fromArray(pose.target);
    return {position,target,up:pose.up||[0,1,0],quaternion:aimQuaternion(position,target,pose.up)};
  }
  function aimQuaternion(position,target,up){
    const matrix=new THREE.Matrix4().lookAt(position,target,new THREE.Vector3().fromArray(up||[0,1,0]));
    return new THREE.Quaternion().setFromRotationMatrix(matrix);
  }
  function placeFlat(){
    if(!camera||!model)return;const goal=flatGoal();
    camera.position.copy(goal.position);camera.quaternion.copy(goal.quaternion);camera.updateMatrixWorld(true);
    if(controls)controls.target.copy(goal.target);
  }
  function drawingSpin(){
    return svgEl?.querySelector('#spinningRecord')?.getAnimations().find(a=>a.animationName==='recordSpin');
  }
  function alignDrawing(spin){
    if(!spin)return;
    const turns=-rotor.angle/turn;
    spin.currentTime=(turns-Math.floor(turns))*spin.effect.getTiming().duration;
  }
  function rotateRecord(now){
    const room=roomNode(),nextPhase=room?.dataset.phase||'idle';
    const exchange=room?.classList.contains('record-exchanging');
    const drawing=drawingOpacity>0||Boolean(flight);
    const dt=rotorTime===null?0:Math.max(0,(now-rotorTime)/1000);
    rotorTime=now;
    const start=rotor.angle;
    if(nextPhase!==phase){
      phase=nextPhase;
      // The new pressing only changes orientation while off the spindle.
      if(phase==='inserting')rotor.angle=0;
      invalidate(160);
    }
    if(quiet()||!state.tracks[state.current]){
      rotor.angle=rotor.speed=0;
    }else if(artworkInTransit||phase==='removing'||phase==='inserting'){
      rotor.speed=0;
    }else{
      // A seek changes only the arm radius. Same-album cues can continue
      // spinning, but a physical exchange brakes before the disc lifts off.
      const brake=exchange&&phase==='lifting';
      const rate=audio.paused||brake?0:(audio.playbackRate||1);
      advanceRotor(rotor,dt,rate,brake);
    }
    if(!drawing||start===rotor.angle&&!flight)return;
    if(!drawingClock||drawingClock.playState==='idle')drawingClock=drawingSpin();
    alignDrawing(drawingClock);
    if(exchange&&phase==='lifting'){
      const label=room.querySelector('#outgoingRecord>g');
      if(label)label.style.transform='rotate('+(-rotor.angle)+'rad)';
    }
  }
  // Pick up from whatever is on screen, so an interrupted switch never jumps.
  function flyTo(to,goal){
    if(!camera)return;
    const startLayers=morphLayers(0,to==='3d');
    if(to==='3d'&&drawingOpacity>0&&!quiet()){
      const progress=drawingSpin()?.effect.getComputedTiming().progress;
      if(progress!=null)rotor.angle=-progress*turn;
    }
    flight={to,goal:goal||null,began:performance.now(),duration:morphDuration(to==='3d',quiet()),from:{position:camera.position.clone(),quaternion:camera.quaternion.clone()},layers:{scene:sceneOpacity,drawing:drawingOpacity},
      // 当前透明度偏离这条时间线的起点时（例如淡入到一半又切回去），才需要基线混合。
      blend:Math.abs(sceneOpacity-startLayers.scene)>.01||Math.abs(drawingOpacity-startLayers.drawing)>.01};
    if(flight.blend)flight.duration*=.65;
    host.classList.add('deck3d-morphing');
    if(to==='3d'&&canvas)canvas.hidden=false;
    if(controls)controls.enabled=false;
    dirty=true;
    // 形态切换：唱盘外缘散出一圈光尘 + 一道细光环，注意力落在"它变了"，不是"画面换了"。
    root.ParticleMotes?.sweepAt(host,'deck');
    root.ParticleMotes?.ringAt(host,{life:Math.max(420,flight.duration*.5)});
    if(flight.duration<=0){finishFlight();return;}
    kick();invalidate(flight.duration+120);
  }
  function flightGoal(){
    if(!flight)return null;
    if(flight.to==='2d')return flatGoal()||presetGoal();
    return flight.goal||target3d||presetGoal();
  }
  function endFlight(){if(!flight)return;const to=flight.to;flight=null;host?.classList.remove('deck3d-morphing');if(to==='2d')settle2d();else settle3d();}
  function finishFlight(){const to=flight?.to;endFlight();if(to==='3d')remember();}
  // A pointer that lands during the take takes over from the current frame.
  function interrupt(){
    if(!flight)return;const goal=flightGoal(),to=flight.to;
    flight=null;host?.classList.remove('deck3d-morphing');
    if(to==='2d'){settle2d();return;}
    setLayers(1,0);if(canvas)canvas.hidden=false;
    if(controls&&goal){controls.target.copy(goal.target);controls.enabled=active&&!needleDragging;controls.update();}
    applyModeChrome();invalidate(240);remember();
  }
  function settle2d(){
    if(active)alignDrawing(drawingSpin());
    flight=null;host?.classList.remove('deck3d-morphing');
    setLayers(0,1);if(canvas){canvas.hidden=true;canvas.style.opacity='';}
    if(renderer&&!lost)renderer.setSize(1,1,false);
    if(controls)controls.enabled=false;
    applyModeChrome();
    // The handle and the arm switch to the drawing's own geometry on the very next frame.
    root.MusicSpace?.positionNeedle?.();root.MusicSpace?.frame?.();
    invalidate(0);
  }
  function settle3d(){
    flight=null;host?.classList.remove('deck3d-morphing');
    const goal=target3d||presetGoal();
    if(camera){
      camera.position.copy(goal.position);
      camera.quaternion.copy(goal.quaternion||aimQuaternion(goal.position,goal.target,goal.up||[0,1,0]));
      camera.updateMatrixWorld(true);
    }
    if(controls){controls.target.copy(goal.target);controls.enabled=active&&!needleDragging;controls.update();}
    setLayers(1,0);if(canvas)canvas.hidden=false;
    applyModeChrome();invalidate(320);
  }
  function remember(){
    if(!THREE||!camera||!initialized||lost||failed||!active||mode!=='3d'||flight||sceneOpacity<=0)return;
    const target=controls?controls.target.clone():new THREE.Vector3(...homeTarget);
    target3d={position:camera.position.clone(),target,up:[0,1,0],quaternion:camera.quaternion.clone()};
  }
  function arrive(){
    if(!initialized||!active||mode!=='3d'||lost||failed)return;
    // On cold entry the cover lands on the flat drawing first. The existing
    // 3D take then starts from that same projection.
    if(artworkInTransit&&sceneOpacity<=0)return;
    // Frame the chosen lens for this viewport, even after a resize in 2D.
    // A freely orbited camera has no preset and keeps its in-memory pose.
    if(preset)target3d=presetGoal(preset);
    if(flight){flyTo('3d',target3d||null);renderOnce();return;}
    placeFlat();setLayers(0,1);
    if(canvas)canvas.hidden=false;
    host.classList.add('three-ready');toolbar.hidden=false;
    if(quiet()){settle3d();renderOnce();return;}
    flyTo('3d',target3d||null);
    renderOnce();
  }
  function setLayers(sceneMix,drawingMix){
    sceneOpacity=clamp(sceneMix);drawingOpacity=clamp(drawingMix);
    if(canvas){canvas.hidden=sceneOpacity<=0;canvas.style.opacity=sceneOpacity>=1?'':sceneOpacity.toFixed(3);}
    if(svgEl)svgEl.style.opacity=drawingOpacity>=1?'':drawingOpacity.toFixed(3);
    // 柔光罩只在两层同构图的交叉期亮起，两端自然归零。
    if(veil){const glow=Math.sin(Math.PI*sceneOpacity);veil.style.opacity=glow<.01?'':glow.toFixed(3);}
    host?.classList.toggle('deck3d-3d',sceneOpacity>=1);
    host?.classList.toggle('deck3d-2d',sceneOpacity<=0);
  }
  async function loadCover(track){
    const key=(track?.id||'')+'|'+(track?.coverUrl||'');if(coverKey===key)return;coverKey=key;const ticket=++coverTicket;
    pendingTexture?.dispose();pendingTexture=null;
    let url=RecordArt.artwork(track||{});if(url.startsWith('file:')){try{url=await ripple.mediaArtwork(url)||url;}catch{}}
    if(ticket!==coverTicket||disposed)return;
    const image=new Image();if(/^https?:/i.test(url))image.crossOrigin='anonymous';
    image.onload=()=>{
      if(ticket!==coverTicket||disposed||!initialized)return;
      try{const size=Math.min(1024,Math.max(image.naturalWidth,image.naturalHeight)),surface=document.createElement('canvas');surface.width=surface.height=size;const ctx=surface.getContext('2d'),crop=Math.min(image.naturalWidth,image.naturalHeight);ctx.drawImage(image,(image.naturalWidth-crop)/2,(image.naturalHeight-crop)/2,crop,crop,0,0,size,size);ctx.getImageData(0,0,1,1);const texture=new THREE.CanvasTexture(surface);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());pendingTexture?.dispose();pendingTexture=texture;coverSource=url;invalidate(500);}
      catch{fallback();}
    };
    const fallback=()=>{if(ticket!==coverTicket||disposed||!initialized)return;const next=RecordArt.artwork({...track,coverUrl:''});if(url===next)return;url=next;image.removeAttribute('crossorigin');image.src=url;};image.onerror=fallback;image.src=url;
  }
  function applyPendingCover(){if(!pendingTexture)return;const old=currentTexture;currentTexture=pendingTexture;pendingTexture=null;model.materials.recordArt.map=currentTexture;model.materials.recordArt.needsUpdate=true;old?.dispose();}
  function renderAllowed(){return initialized&&active&&!lost&&!failed&&!disposed;}
  function resize(){
    const manual=state.quality==='ultra',eco=state.quality==='eco'||(!manual&&state.qualityLevel===0);
    const pixels=manual?3300000:eco?740000:1750000;
    const level=manual?2:eco?1.1:1.5;
    const cap=(manual?1:dprScale)*Math.sqrt(pixels/Math.max(1,viewport.width*viewport.height));
    const oversample=manual?1.4:!eco&&viewport.width<1040?1.15:1;
    dpr=Math.max(.5,Math.min(Math.max(devicePixelRatio||1,oversample),level,cap));
    const width=Math.max(1,Math.floor(viewport.width*dpr)),height=Math.max(1,Math.floor(viewport.height*dpr));
    if(canvas.width===width&&canvas.height===height)return false;
    renderer.setPixelRatio(dpr);renderer.setSize(viewport.width,viewport.height,false);
    camera.aspect=viewport.width/Math.max(1,viewport.height);camera.updateProjectionMatrix();return true;
  }
  // Sustained frame cost trims resolution instead of dropping frames.
  function adapt(ms){
    if(state.quality==='ultra'||!Number.isFinite(ms)||ms<=0)return;
    dprAverage=dprAverage*.9+ms*.1;
    if(++dprFrames<20)return;dprFrames=0;
    if(dprAverage>21&&dprScale>.7)dprScale=Math.max(.7,+(dprScale-.1).toFixed(2));
    else if(dprAverage<11&&dprScale<1)dprScale=Math.min(1,+(dprScale+.05).toFixed(2));
    else return;
    dirty=true;
  }
  function renderOnce(){if(!renderAllowed()||!renderer)return;resize();renderer.render(scene,camera);renderedFrames++;dirty=false;}
  function frame(now=performance.now()){
    if(!host)return;
    sync();
    if(active){
      if(root.RecordRoom.cueActive){
        root.RecordRoom.advance(now);
        if(audio.paused)root.MusicSpace?.frame();
      }
      rotateRecord(now);
      illuminate(now);
    }
    if(!renderAllowed())return;
    // In 2D the drawing owns the surface and the GPU stays idle.
    if(mode==='2d'&&!flight)return;
    const started=performance.now(),dt=Math.min(.1,Math.max(0,(now-(lastFrame||now))/1000));lastFrame=now;
    const track=state.tracks[state.current];
    if(track!==pendingTrack||track?.coverUrl!==pendingCoverUrl){
      pendingTrack=track;pendingCoverUrl=track?.coverUrl;void loadCover(track);
    }
    const snapshot=MusicSpace.inspect(),duration=state.playbackEngine?.buffer?.duration||(Number.isFinite(audio.duration)?audio.duration:0);
    const p=clamp(snapshot.preview??(duration?MusicSpace.clock()/duration:0));
    const room=roomNode();
    const pose=root.RecordRoom.pose(p,now),still=quiet();
    if(still){pose.x=pose.y=pose.lift=0;pose.yaw=track?guide.yaw(p):guide.deck.park;}
    if(!['lifting','removing'].includes(phase))applyPendingCover();
    model.setPictureDisc(room?.hasAttribute('data-picture-disc'));
    model.setProgress(p);model.setArmAngle(pose.yaw);model.setArmLift(needleDragging?.45:pose.lift);
    scratch.set(recordBase.x+pose.x,recordBase.y+pose.y,recordBase.z);
    model.record.position.copy(scratch);model.record.visible=Boolean(track)&&!artworkInTransit;
    model.spin(rotor.angle);
    const light=Appearance.resolved;
    if(theme!==light){
      theme=light;
      const dark=theme==='dark';
      model.setTheme(theme);
      renderer.toneMappingExposure=dark?.95:.93;
      fillLight.intensity=dark?.68:.76;
      floor.material.opacity=dark?.092:.083;
      dirty=true;
    }
    floor.userData.warmth.value=signal.warm;
    model.setMeters(signal,state.volume,!audio.paused);
    rimLight.intensity=(theme==='dark'?1.45:1.26)+signal.cool*.84;
    keyLight.intensity=(theme==='dark'?2.36:2.53)+signal.warm*.45;
    if(flight){
      const goal=flightGoal(),t=flight.duration>0?clamp((now-flight.began)/flight.duration):1;
      const blend=smoother(t),travel=flight.to==='3d'&&flight.layers.scene>=1?blend:smoother(morphCamera(t,flight.to==='3d'));
      camera.position.lerpVectors(flight.from.position,goal.position,travel);
      camera.quaternion.copy(flight.from.quaternion).slerp(goal.quaternion,travel);
      const layers=morphLayers(t,flight.to==='3d');
      // 只有"被打断"的过场才需要从当前透明度过渡到新时间线；正常切换直接用时间线的值，
      // 否则 smoother(t) 会把淡入推迟到 ~150ms（2D→3D 的可见延迟就是这么来的）。
      if(flight.blend){const target=flight.to==='3d'?1:0;setLayers(flight.layers.scene+(target-flight.layers.scene)*blend,flight.layers.drawing+((1-target)-flight.layers.drawing)*blend);}
      else setLayers(layers.scene,layers.drawing);
      camera.updateMatrixWorld(true);
      dirty=true;
      if(t>=1)finishFlight();
      // The take ended on the drawing: nothing left to draw this frame.
      if(mode==='2d'&&!flight)return;
    }else if(controls&&mode==='3d'){
      if(controls.update(dt))dirty=true;
    }
    if(resize())dirty=true;
    camera.updateMatrixWorld();model.group.updateMatrixWorld(true);
    const stamp=[track?.id,theme,p,phase,pose.x,pose.y,pose.lift,pose.yaw,model.record.rotation.y,state.volume,audio.paused,sceneOpacity,dprScale].join('|');
    if(dirty||stamp!==lastStamp||orbiting||flight){
      renderer.render(scene,camera);renderedFrames++;lastRenderMs=performance.now()-started;adapt(lastRenderMs);dirty=false;lastStamp=stamp;
    }
  }
  function project(position){const rect=canvas.getBoundingClientRect(),v=position.clone().project(camera);return{x:rect.x+(v.x+1)*rect.width/2,y:rect.y+(1-v.y)*rect.height/2};}
  function projectDisc(){
    if(!ready())return null;
    const center=new THREE.Vector3(model.recordCenter.x,model.recordSurfaceY,model.recordCenter.z);
    const rim=a=>project(center.clone().add(new THREE.Vector3(
      Math.cos(a)*model.recordRadius,0,Math.sin(a)*model.recordRadius
    )));
    const points=Array.from({length:24},(_,i)=>rim(i*Math.PI/12));
    const c=project(center),xs=points.map(p=>p.x),ys=points.map(p=>p.y);
    const x=Math.min(...xs),y=Math.min(...ys),width=Math.max(...xs)-x,height=Math.max(...ys)-y;
    if(width<=1||height<=1)return null;
    // The camera can orbit. Measure the label's right edge in the projected
    // ellipse, correcting for the aspect ratio of the travelling cover.
    const edge=rim(-model.record.rotation.y);
    const angle=Math.atan2((edge.y-c.y)/height,(edge.x-c.x)/width);
    return {...c,radius:width/2,box:{x,y,width,height},angle,labelScale:model.labelRadius/model.recordRadius};
  }
  function needlePoint(p){return ready()?project(model.needlePosition(p)):null;}
  function progressAtScreen(x,y){
    if(!ready())return null;
    const point=onPlane(x,y,model.recordSurfaceY);
    return point?model.progressForPoint(point.x,point.z):null;
  }
  function ready(){return initialized&&active&&!lost&&!failed&&!disposed&&sceneOpacity>0;}
  function setArtworkInTransit(value){
    if(artworkInTransit===value)return;
    artworkInTransit=value;
    if(model)model.record.visible=Boolean(state.tracks[state.current])&&!value;
    if(value&&renderAllowed()&&sceneOpacity>0)renderOnce();
    if(!value)queueMicrotask(()=>{
      if(artworkInTransit||!visible()||!renderAllowed()||mode!=='3d')return;
      if(sceneOpacity<=0&&viewport.width>1)arrive();
      else if(sceneOpacity>0)renderOnce();
    });
    invalidate(160);
  }
  function dragState(value){needleDragging=Boolean(value);if(controls)controls.enabled=!needleDragging&&active&&mode==='3d';invalidate(300);}
  function animating(){return visible()&&(root.RecordRoom?.cueActive||!quiet()&&(rotor.speed>0||!audio.paused)||initialized&&!failed&&!lost&&(mode==='3d'||Boolean(flight))&&(orbiting||needleDragging||Boolean(flight)||dirty||performance.now()<settleUntil));}
  function releaseScene(){
    pendingTrack=null;
    ++coverTicket;controls?.dispose();model?.dispose();currentTexture?.dispose();pendingTexture?.dispose();currentTexture=pendingTexture=null;environment?.dispose();scene?.traverse(node=>node.shadow?.dispose?.());floor?.geometry.dispose();floor?.material.dispose();renderer?.dispose();
    renderer=null;model=null;controls=null;scene=null;camera=null;environment=null;fillLight=keyLight=rimLight=null;initialized=false;lastStamp='';lastFrame=0;sceneOpacity=0;drawingOpacity=1;
  }
  function release(){
    releaseScene();target3d=null;pendingTrack=null;
    if(canvas){canvas.removeEventListener('pointerdown',physicalDown,true);canvas.removeEventListener('pointermove',physicalMove,true);canvas.removeEventListener('pointerup',physicalUp,true);canvas.removeEventListener('pointercancel',physicalCancel,true);}
  }
  function controlPoint(action){if(!ready())return null;const item=model.controls.find(n=>n.userData.action===action);return item?project(item.getWorldPosition(new THREE.Vector3())):null;}
  root.RecordPlayer3D={mount,sync,frame,requestFinish:()=>invalidate(120),animating,projectDisc,needlePoint,volumePoint,progressAtScreen,dragState,resetView,controlPoint,setMode,setArtworkInTransit,
    get ready(){return ready();},get mode(){return mode;},
    inspect:()=>({meters:{warm:signal.warm,cool:signal.cool,bands:[...signal.bands]},ready:ready(),active,loading:!!loading,bakedRoom:!!environment?.baked,error:failed,theme,mode,camera:camera?.position.toArray()||null,renderedFrames,lastRenderMs,model:model?.inspect()||null,recordAngle:rotor.angle,rpm:rotor.speed*100/3,coverKey,coverSource,coverReady:!!currentTexture,artworkInTransit,interacting:orbiting||needleDragging,dpr,dprScale,pixels:canvas?canvas.width*canvas.height:0,canvasCount:canvas?1:0,phase,viewport:{...viewport},morphing:Boolean(flight),sceneOpacity,drawingOpacity,remembered:Boolean(target3d),flight:flight?{to:flight.to,duration:flight.duration,elapsed:performance.now()-flight.began}:null})};
})(typeof window==='undefined'?globalThis:window);
