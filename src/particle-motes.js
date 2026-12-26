/* 操作与窗口共用的粒子画布。精灵预渲染，轨迹按实际时间推进，画完即停。 */
(function(root){
  'use strict';
  const MAX_MOTES = 1920, WINDOW_MOTES = 2800, CONTROL_MOTES = 240, BUTTON_MOTES = 48;
  const QUALITY_PIXELS = [650000, 1250000, 2000000];
  let qualityLevel = 2;
  let lastContact = new WeakMap(),lastReveal = new WeakMap();
  const CONTROL_EFFECTS=new Set(['playback','skip','favorite','selection']);
  // A control may be only 26 px wide. Scale the texture of its response,
  // not its reach, so it never appears to activate an adjacent control.
  const CONTROL_MATERIALS={
    default:{density:.46,light:.64,arc:.85,curl:.32,speed:.78},
    frosted:{density:.62,light:.71,arc:1,curl:.44,speed:.96},
    liquid:{density:.77,light:.81,arc:1.12,curl:.68,speed:1.04}
  };
  const DETAIL_SCALE={light:2.2,rich:3.65,full:4.8};
  const WINDOW_DETAIL={light:.68,rich:1,full:1.15};
  const CHAMPAGNE='255,222,159', ICE='116,211,252', VIOLET='202,154,254', CORAL='246,124,164';
  const MOTION_COLORS={warm:CHAMPAGNE,opal:ICE,rose:CORAL,pearl:'237,248,255'};
  const LIGHT_MOTION_COLORS={[CHAMPAGNE]:'165,106,39',[ICE]:'34,125,167',[VIOLET]:'131,78,175',[CORAL]:'181,57,103','237,248,255':'86,124,153'};
  const TYPES={contact:[.45,.76],navigation:[.4,.96],menu:[.6,.94],track:[.35,.9],theme:[.75,.95],deck:[.28,.93],scrub:[.15,1],bridge:[.4,.97],exit:[.67,.94],minimize:[.72,.96],materialize:[.66,.94]};
  let detail="full";try{const saved=localStorage.getItem("ripple-optical-detail");if(DETAIL_SCALE[saved])detail=saved;}catch{}
  const density=()=>DETAIL_SCALE[detail];
  // 每个场景一套参数：切换用"从元素散开"，拖动用"短促拖尾"，进度用"单颗呼吸"。
  const PRESETS = Object.freeze({
    view:  { count: 26, speed: .070, life: [500, 900], size: [1.6, 3.4], spread: Math.PI * 2, drift: -.013, alpha: .68 },
    mode:  { count: 36, speed: .085, life: [580, 1080], size: [1.8, 4.0], spread: Math.PI * 2, drift: -.017, alpha: .70 },
    track: { count: 34, speed: .095, life: [520, 980], size: [1.7, 3.8], spread: Math.PI * 2, drift: -.018, alpha: .70 },
    theme: { count: 46, speed: .115, life: [680, 1240], size: [1.9, 4.4], spread: Math.PI * 2, drift: -.023, alpha: .60 },
    deck:  { count: 48, speed: .065, life: [720, 1280], size: [1.6, 3.8], spread: Math.PI * 2, drift: -.010, alpha: .70 },
    scrub: { count: 6, speed: .040, life: [280, 460], size: [1.4, 3.0], spread: Math.PI * .55, drift: -.026, alpha: .62 },
    pulse: { count: 2, speed: .028, life: [520, 780], size: [1.3, 2.4], spread: Math.PI * .5, drift: -.020, alpha: .48 }
  });
  let layer = null, ctx = null, layerHost = null, dpr = 1, width = 0, height = 0, frame = 0, last = 0;
  let motes = [], rings = [], filaments = [], windowLight=null, sprites = null, palette = { accent: '129,101,51', ink: '41,49,45', paper: '244,241,233' }, additive = false;
  let artworkTrail=null,rangeLight=null;
  let paintedMotes=0,culledMotes=0;
  const opticalColor=color=>additive?color:LIGHT_MOTION_COLORS[color]||color;
  const opticalInk=color=>'rgb('+opticalColor(color)+')';
  const now = () => performance.now();
  function enabled(){
    if (document.hidden || root.matchMedia?.('(forced-colors: active)').matches) return false;
    if (document.body?.matches?.('.comfort-motion,.reduced-motion,[data-motion-style=calm]')) return false;
    // Companion windows receive the motion preference through their own DOM.
    if (document.body?.matches?.('[data-companion]:is(.reduced-motion,[data-quiet])')) return false;
    if (root.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
    if (typeof state !== 'undefined' && (state.comfortMotion === true||state.intensity===0)) return false;
    return true;
  }
  function readPalette(){
    const style = getComputedStyle(document.documentElement);
    const get = (name, fallback) => {
      const value = style.getPropertyValue(name).trim();
      return /^[\d.,\s]+$/.test(value) ? value.replace(/\s+/g, '') : fallback;
    };
    const next = {
      accent: get('--accent-rgb', palette.accent),
      ink: get('--ink-rgb', palette.ink),
      paper: get('--paper-rgb', palette.paper)
    };
    const night=document.documentElement.dataset.theme==='dark';
    if(sprites&&next.accent===palette.accent&&next.ink===palette.ink&&next.paper===palette.paper&&additive===night)return;
    palette=next;
    additive = night;
    sprites = null;
  }
  function sprite(rgb, sharp = false){
    const size = 64, canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const c = canvas.getContext('2d');
    const gradient = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, `rgba(${rgb},1)`);
    gradient.addColorStop(sharp?.08:.24, `rgba(${rgb},${sharp?.95:.44})`);
    gradient.addColorStop(sharp?.22:.62, `rgba(${rgb},${sharp?.18:.08})`);
    gradient.addColorStop(1, `rgba(${rgb},0)`);
    c.fillStyle = gradient; c.fillRect(0, 0, size, size);
    return canvas;
  }
  function shardSprite(rgb,tilt){
    const canvas=sprite(rgb);
    const c=canvas.getContext('2d');
    // Two differently lit facets, cached in three orientations.
    const dx=Math.sin(tilt)*23,dy=Math.cos(tilt)*23;
    for (const side of [-1,1]){
      c.beginPath();c.moveTo(32-dx,32-dy);
      c.lineTo(32+side*dy*.36,32-side*dx*.36);c.lineTo(32+dx,32+dy);
      c.fillStyle=side<0?'rgba('+rgb+',.84)':additive?'rgba(255,251,236,.94)':'rgba('+rgb+',.48)';
      c.fill();
    }
    return canvas;
  }
  function spritesFor(){
    if (sprites) return sprites;
    if (!palette) readPalette();
    sprites = additive
      ? { warm: sprite(palette.accent), light: sprite(palette.ink), ink: sprite(palette.accent) }
      : { warm: sprite(palette.accent), light: sprite(palette.paper), ink: sprite(palette.accent) };
    sprites.core=sprite(additive?palette.ink:palette.accent,true);
    sprites.opal=sprite(additive?'127,193,208':'88,133,147');
    sprites.rose=sprite(additive?'232,168,203':'164,106,141');
    sprites.pearl=sprite(additive?'236,247,255':'185,205,219',true);
    sprites.shards=Object.fromEntries(Object.entries(MOTION_COLORS).map(([key,color])=>[key,[-.83,.16,.88].map(angle=>shardSprite(opticalColor(color),angle))]));
    return sprites;
  }
  function addMote(data){
    const type=Math.random(),family=data.family||'view';
    const split=TYPES[family]||[.64,.93];
    const kind=data.kind||(type<split[0]?(type<split[0]*.22?'pearl':'dust'):type<split[1]?'thread':'glint');
    // All callers pass newly allocated records. Avoid a second allocation
    // per grain on the close path and cache the fixed optical properties.
    data.family=family;data.kind=kind;
    data.depth=.42+Math.pow(Math.random(),1.5)*1.25;
    data.phase=Math.random()*Math.PI*2;
    data.curlRate=.0014+Math.random()*.0022;data.curlStrength=.55+Math.random()*1.1;
    data.facet=Math.floor(Math.random()*3);
    data.focus=.24+Math.random()*.37;
    data.diameter=data.size*data.depth*(kind==='dust'?.68:kind==='glint'?.91:1.17);
    if(CONTROL_EFFECTS.has(family))data.diameter=Math.min(data.diameter,kind==='glint'?2.2:2.9);
    motes.push(data);
  }
  function layerFor(element){
    if(!layer?.isConnected){
      layer=document.createElement('canvas');
      layer.id='moteLayer';
      layer.setAttribute('aria-hidden','true');
      Object.assign(layer.style,{position:'fixed',inset:'0',width:'100%',height:'100%',margin:'0',
        border:'0',padding:'0',background:'transparent',pointerEvents:'none',zIndex:'2147483000'});
      document.body.append(layer);
      ctx=layer.getContext('2d');
      resize();
    }
    const host=element?.closest?.(':popover-open,dialog:modal');
    if(layerHost&&host!==layerHost)lowerLayer();
    if(host&&host!==layerHost){
      layer.setAttribute('popover','manual');
      layer.showPopover();
      layerHost=host;
    }
    const overlay=element?.closest?.('#effectPanel,#queueDrawer,#commandCenter,#shortcutOverlay,#trackDetailOverlay,#lyricEditorOverlay,#streamLoading');
    const plane=overlay?parseInt(getComputedStyle(overlay).zIndex,10):0;
    if(plane>0)layer.style.setProperty('--mote-plane',String(plane+1));
    else layer.style.removeProperty?.('--mote-plane');
    return layer;
  }
  function lowerLayer(){
    layerHost=null;
    layer?.style.removeProperty?.('--mote-plane');
    if(!layer?.hasAttribute?.('popover'))return;
    layer.hidePopover();
    layer.removeAttribute('popover');
  }
  function resize(){
    if (!layer) return;
    dpr = Math.min(1.6, root.devicePixelRatio || 1, Math.sqrt(QUALITY_PIXELS[qualityLevel]/Math.max(1,root.innerWidth*root.innerHeight)));
    width = root.innerWidth; height = root.innerHeight;
    const w=Math.max(1,Math.round(width*dpr)),h=Math.max(1,Math.round(height*dpr));
    if(layer.width!==w)layer.width=w;
    if(layer.height!==h)layer.height=h;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    queueGrain();
  }
  function setQuality(level) {
    if (!Number.isInteger(level) || !QUALITY_PIXELS[level] || level === qualityLevel) return;
    qualityLevel = level;
    resize();
  }
  function schedule(continuing = false){
    if (frame) return;
    if (!continuing) last = now();
    frame = requestAnimationFrame(tick);
  }
  function lightStroke(color,opacity,weight,gradient){
    ctx.strokeStyle=gradient||opticalInk(color);
    ctx.globalAlpha=opacity*.11;ctx.lineWidth=weight*6;ctx.stroke();
    ctx.globalAlpha=opacity*.32;ctx.lineWidth=weight*2.8;ctx.stroke();
    ctx.globalAlpha=opacity;ctx.lineWidth=weight;ctx.stroke();
  }
  function paintWindowLight(elapsed){
    const light=windowLight;
    if(!light)return;
    light.age+=elapsed;
    const k=light.age/light.duration;
    if(k>=1){windowLight=null;return;}
    const {x,y,w,h}=light.bounds;
    if(light.kind==='close'){
      if(light.mask){
        ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;
        ctx.drawImage(light.mask.paint(k),x,y,w,h);
        ctx.globalCompositeOperation=additive?'lighter':'source-over';
      }
      return;
    }
    const colors=[CHAMPAGNE,ICE,CHAMPAGNE];
    for(let i=0;i<3;i++){
      const p=Math.max(0,Math.min(1,(k-i*.065)/(1-i*.065)));
      const glow=Math.sin(Math.PI*p)**1.2;
      if(glow<=0)continue;
      ctx.beginPath();
      if(light.kind==='minimize'){
        const fold=(1-p)**1.3;
        ctx.ellipse(light.anchor.x,light.anchor.y,Math.max(6,w*(.07+fold*.60)),Math.max(2,h*fold*(.67+i*.1)),0,Math.PI,Math.PI*2);
      }else{
        const angle=i*2.09+p*2.7,base=Math.min(w,h)*(.15+i*.014);
        const rx=base+w*p*p*.42,ry=base+h*p*p*.35;
        ctx.ellipse(x+w*.5,y+h*.48,rx,ry,(i-1)*.09,angle,angle+Math.PI*(.38+i*.11));
      }
      lightStroke(colors[i],glow*(i===0?.60:.32),i===0?1.2:.8);
    }
  }
  function tick(stamp){
    frame = 0;
    if (!ctx) return;
    if (!enabled()) { clear(); return; }
    const elapsed = Math.max(0, (stamp ?? now()) - last);
    const dt = Math.min(48, elapsed);
    last = stamp || now();
    ctx.clearRect(0, 0, width, height);
    ctx.globalCompositeOperation = additive ? 'lighter' : 'source-over';
    paintWindowLight(elapsed);
    const atlas = spritesFor();
    if(artworkTrail)sampleArtworkTrail(atlas);
    const damp=Math.exp(-.0015*dt),accentStroke='rgb('+palette.accent+')';
    ctx.strokeStyle=accentStroke;
    ctx.lineCap='round';
    paintedMotes=0;culledMotes=0;
    let live=0;
    for (const mote of motes) {
      // Wall time owns the lifetime; only motion integration is capped.
      // A delayed frame must not turn a brief response into persistent debris.
      mote.age += elapsed;
      if (mote.age >= mote.life) continue;
      motes[live++]=mote;
      if(mote.age<0)continue;
      const k = mote.age / mote.life;
      const oldX=mote.x,oldY=mote.y;
      let curl;
      if(mote.travel){
        const t=mote.travel,p=t.fast?1-(1-k)**1.7:k*k*(3-2*k),q=1-p;
        const curlEnvelope=t.flow?Math.sin(Math.PI*p)*t.flow:0;
        mote.x=q*q*t.from.x+2*q*p*t.control.x+p*p*t.to.x+curlEnvelope*Math.sin(mote.phase+p*8.3);
        mote.y=q*q*t.from.y+2*q*p*t.control.y+p*p*t.to.y+curlEnvelope*Math.cos(mote.phase+p*5.1)*.54;
        // The tangent of the actual path drives the streak. A missed frame
        // or staggered release cannot leave a long chord across the panel.
        if(mote.kind==='thread'||mote.kind==='glint'){
          const slope=(t.fast?1.7*(1-k)**.7:6*k*(1-k))*2/mote.life;
          mote.vx=slope*(q*(t.control.x-t.from.x)+p*(t.to.x-t.control.x));
          mote.vy=slope*(q*(t.control.y-t.from.y)+p*(t.to.y-t.control.y));
        }
      }else{
        curl=(Math.sin(oldX*.009+mote.age*mote.curlRate+mote.phase)+.6*Math.cos(oldY*.011-mote.age*.0018+mote.phase))*mote.curlStrength;
        const step=Math.min(mote.age,dt);
        const friction=step===dt?damp:Math.exp(-.0015*step);
        const vx=mote.vx,vy=mote.vy;
        mote.vx=(vx+(curl*.00024*mote.depth+(mote.windX||0))*step)*friction;
        const eddy=Math.cos(mote.x*.007-mote.age*.0011+mote.phase)*.55+Math.sin(mote.y*.009+mote.age*mote.curlRate*.7)*.45;
        mote.vy=(vy+(mote.drift*.003+eddy*.0003*mote.depth+(mote.windY||0))*step)*friction;
        mote.x+=(vx+mote.vx)*.5*step;mote.y+=(vy+mote.vy)*.5*step;
      }
      const size=mote.diameter*(1.04-.35*k*k);
      const margin=size+24;
      // Keep integrating out-of-view particles so trajectories can re-enter.
      if(mote.x < -margin||mote.x > width+margin||mote.y < -margin||mote.y > height+margin){
        culledMotes++;
        continue;
      }
      paintedMotes++;
      const fadeStart=mote.travel?.lateFade?.86:.48;
      const fade=Math.max(0,Math.min(1,(k-fadeStart)/(1-fadeStart)));
      // Each facet crosses the light once. Do not blink repeatedly, even
      // when a long handoff is playing on a lower refresh-rate display.
      const glancing=mote.kind==='glint'||mote.kind==='shard';
      const highlight=glancing?Math.max(0,1-14*(k-mote.focus)*(k-mote.focus)):0;
      const sheen=glancing?.66+.34*highlight*highlight:.95;
      const onset=Math.min(1,mote.age/Math.min(54,mote.life*.2));
      mote.alpha=onset*onset*(3-2*onset)*(1-fade*fade*(3-2*fade))*mote.opacity*sheen;
      if(mote.alpha<.006)continue;
      ctx.globalAlpha=Math.max(0,mote.alpha*(mote.kind==='dust'?1:.86));
      const image=mote.kind==='shard'?atlas.shards[mote.tint][mote.facet]:mote.kind==='dust'?atlas.core:mote.kind==='pearl'?atlas.pearl:atlas[mote.tint];
      ctx.drawImage(image,mote.x-size,mote.y-size,size*2,size*2);
      if(highlight>.06&&qualityLevel>0&&(mote.kind==='glint'||(mote.kind==='shard'&&CONTROL_EFFECTS.has(mote.family)))){
        const flare=highlight*highlight*size*(CONTROL_EFFECTS.has(mote.family)?.54:1);
        ctx.globalAlpha=mote.alpha*.76;
        ctx.drawImage(atlas[mote.tint],mote.x-flare*3,mote.y-1.3,flare*6,2.6);
        ctx.globalAlpha=mote.alpha*.54;
        ctx.drawImage(atlas.pearl,mote.x-size*.34,mote.y-size*.34,size*.68,size*.68);
      }
      if(mote.kind==='thread'||mote.kind==='glint'){
        curl??=(Math.sin(oldX*.009+mote.age*mote.curlRate+mote.phase)+.6*Math.cos(oldY*.011-mote.age*.0018+mote.phase))*mote.curlStrength;
        const envelope=Math.sin(Math.PI*k),speed=Math.hypot(mote.vx,mote.vy),length=Math.min(mote.streak||12,speed*(mote.streak?39:22))*envelope;
        if(length<.58&&(mote.kind!=='glint'||highlight<.15))continue;
        const invSpeed=1/Math.max(.001,speed),dx=mote.vx*invSpeed,dy=mote.vy*invSpeed;
        const bend=curl*Math.min(2.4,length*.14);
        ctx.strokeStyle=CONTROL_EFFECTS.has(mote.family)?opticalInk(MOTION_COLORS[mote.tint]):accentStroke;
        ctx.globalAlpha=mote.alpha*.75;
        ctx.lineWidth=mote.kind==='glint'?.93:Math.max(.72,size*.21);
        ctx.beginPath();ctx.moveTo(mote.x-dx*length,mote.y-dy*length);
        ctx.quadraticCurveTo(mote.x-dx*length*.45-dy*bend,mote.y-dy*length*.45+dx*bend,mote.x,mote.y);
        if(mote.kind==='glint'&&qualityLevel>0&&highlight>.12){const ray=highlight*(1.65+envelope*2.48),a=mote.phase+k*.9,rx=Math.cos(a)*ray,ry=Math.sin(a)*ray;ctx.moveTo(mote.x-rx,mote.y-ry);ctx.lineTo(mote.x+rx,mote.y+ry);ctx.moveTo(mote.x+ry*.65,mote.y-rx*.65);ctx.lineTo(mote.x-ry*.65,mote.y+rx*.65);}
        ctx.stroke();
      }
    }
    motes.length=live;
    live=0;
    for (const ring of rings) {
      ring.age += elapsed;
      if (ring.age >= ring.life) continue;
      rings[live++]=ring;
      if(ring.age<0)continue;
      const k = ring.age / ring.life, radius = ring.from + (ring.to - ring.from) * (1 - Math.pow(1 - k, 2.2));
      ctx.globalAlpha = Math.min(1,k*7.6)*(1-k)*(1-k)*ring.opacity;
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = ring.width * (1 - .45 * k);
      const start=(ring.start||0)+(ring.spin||0)*k;
      ctx.beginPath();
      if(ring.shape==='pause'){
        // The two reflections settle either side of the pause glyph.
        const length=ring.from*(.47-.26*k);
        for(const side of [-1,1]){
          const x=ring.x+side*radius;
          ctx.moveTo(x,ring.y-length);ctx.lineTo(x,ring.y+length);
        }
      }else if(ring.shape==='heart'){
        const {x,y}=ring,s=radius;
        ctx.moveTo(x,y+s*.82);
        ctx.bezierCurveTo(x-s*1.73,y-s*.24,x-s*.57,y-s*1.14,x,y-s*.41);
        ctx.bezierCurveTo(x+s*.57,y-s*1.14,x+s*1.73,y-s*.24,x,y+s*.82);
      }else ctx.ellipse(ring.x,ring.y,radius,radius*(ring.aspect||1),ring.rotation||0,start,start+(ring.sweep||Math.PI*2));
      ctx.stroke();
    }
    rings.length=live;
    live=0;
    for(const line of filaments){
      line.age+=elapsed;
      const p=line.age/line.life;
      if(p>=1)continue;
      filaments[live++]=line;
      if(p<0)continue;
      const t=line.reveal?1-(1-p)**3:1;
      const cx=(line.from.x+line.to.x)/2,cy=(line.from.y+line.to.y)/2+line.arc;
      const x=line.from.x+(line.to.x-line.from.x)*t,y=line.from.y+(line.to.y-line.from.y)*t+2*line.arc*(1-t)*t;
      ctx.beginPath();ctx.moveTo(line.from.x,line.from.y);
      ctx.quadraticCurveTo(line.from.x+(cx-line.from.x)*t,line.from.y+(cy-line.from.y)*t,x,y);
      const strength=(1-p)**2*line.alpha*Math.min(1,p*10);
      if(qualityLevel>0){ctx.strokeStyle=line.color;ctx.globalAlpha=strength;ctx.lineWidth=5.4;ctx.stroke();}
      ctx.strokeStyle=accentStroke;ctx.globalAlpha=Math.min(1,strength*2.8);ctx.lineWidth=1.15;ctx.stroke();
    }
    filaments.length=live;
    paintRangeLight(stamp??now());
    ctx.globalAlpha = 1;
    if (motes.length || rings.length || filaments.length || windowLight || artworkTrail || rangeLight) schedule(true);
    else lowerLayer();
  }
  function seed(preset, origin, options){
    const config = PRESETS[preset] || PRESETS.view;
    const atlas = spritesFor();
    const family=options?.family||preset;
    const count = Math.min(MAX_MOTES - motes.length, (options?.count ?? config.count) * density());
    if (count <= 0) return;
    const windAngle=Math.random()*Math.PI*2,wind=.00002+Math.random()*.000035;
    const direction=options?.direction?{x:Math.max(-1.5,Math.min(1.5,options.direction.x)),y:Math.max(-1.5,Math.min(1.5,options.direction.y))}:null;
    const directionAngle=direction?Math.atan2(direction.y,direction.x):0;
    const w=options?.width??options?.radius??18,h=options?.height??options?.radius??18;
    const windX=Math.cos(windAngle)*wind,windY=Math.sin(windAngle)*wind;
    for (let i = 0; i < count; i += 1) {
      const angle = direction?directionAngle+(Math.random()-.5)*1.4:config.spread === Math.PI * 2 ? Math.random() * Math.PI * 2 : -Math.PI / 2 + (Math.random() - .5) * config.spread;
      const speed = config.speed * (.45 + Math.random() * .85);
      let x=origin.x+(Math.random()-.5)*w,y=origin.y+(Math.random()-.5)*h,vx=Math.cos(angle)*speed+(direction?.x||0)*.18,vy=Math.sin(angle)*speed+(direction?.y||0)*.18;
      if(family==='navigation'){x=origin.x-w*.4+Math.random()*w*.18;vx=.11+Math.random()*.14;vy=(Math.random()-.5)*.04;}
      if(family==='menu'){y=origin.y-h*.45+(Math.random()-.5)*5;vy=.03+Math.random()*.055;}
      if(family==='mode'){x=origin.x+Math.cos(angle)*w*.45;y=origin.y+Math.sin(angle)*h*.6;vx=-Math.sin(angle)*speed;vy=Math.cos(angle)*speed*.5;}
      if(family==='track'){vx=.09+Math.random()*.12;vy=-.06-Math.random()*.1;}
      addMote({family,x,y,vx,vy,windX,windY,
        drift: config.drift * (.6 + Math.random() * .8),
        age: -Math.random()*70, life: config.life[0] + Math.random() * (config.life[1] - config.life[0]),
        size: config.size[0] + Math.random() * (config.size[1] - config.size[0]),
        opacity: config.alpha * (.6 + Math.random() * .5),
        alpha: 0, tint: Math.random() < .68 ? 'warm' : Math.random()<.5?'light':Math.random()<.7?'opal':'rose'
      });
    }
    if (!atlas) return;
    schedule();
  }
  function centerOf(element){
    const rect = element?.getBoundingClientRect?.();
    if (!rect || (!rect.width && !rect.height)) return null;
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, rect };
  }
  function burstAt(element, preset, options){
    if (!enabled()) return false;
    const origin = centerOf(element);
    if (!origin) return false;
    layerFor(); readPalette();
    seed(preset, origin, { family:element.matches?.('.nav-item')?'navigation':element.tagName==='SUMMARY'?'menu':preset, width:Math.min(origin.rect.width*.8,preset==='theme'?620:220),height:Math.min(origin.rect.height*.75,preset==='theme'?300:90), count:options?.count, radius: options?.radius ?? Math.min(origin.rect.width, origin.rect.height) * .35 });
    return true;
  }
  // 沿元素外缘扩散一圈光尘：用于"同一物件换了形态"（如唱盘 2D/3D）。
  function sweepAt(element, preset = 'deck', options){
    if (!enabled()) return false;
    const origin = centerOf(element);
    if (!origin) return false;
    layerFor(); readPalette();
    const config = PRESETS[preset] || PRESETS.deck;
    const edge = Math.min(origin.rect.width, origin.rect.height) * .42;
    const count = Math.min(MAX_MOTES - motes.length, (options?.count ?? config.count) * density());
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2 + Math.random() * .2;
      addMote({ family:'deck',
        x: origin.x + Math.cos(angle) * edge, y: origin.y + Math.sin(angle) * edge,
        vx: Math.cos(angle) * .012, vy: Math.sin(angle) * .012 - .004,
        drift: -.006, age: 0, life: config.life[0] + Math.random() * (config.life[1] - config.life[0]),
        size: config.size[0] + Math.random() * (config.size[1] - config.size[0]),
        opacity: config.alpha * (.7 + Math.random() * .4), alpha: 0, tint: Math.random() < .7 ? 'warm' : 'light'
      });
    }
    schedule();
    return true;
  }
  // 一圈细光环：唱盘形态切换时最"贵"的那一下，用它把注意力从切换点引开。
  function ringAt(element, options){
    if (!enabled()) return false;
    const origin = centerOf(element);
    if (!origin) return false;
    layerFor(); readPalette();
    const base = Math.min(origin.rect.width, origin.rect.height) / 2;
    if(rings.length>=8)rings.shift();
    rings.push({
      x: origin.x, y: origin.y, from: base * (options?.from ?? .78), to: base * (options?.to ?? 1.16),
      life: options?.life ?? 620, age: 0, width: options?.width ?? 1.2,
      color: `rgba(${palette.accent},${options?.opacity ?? .28})`, opacity: 1
    });
    schedule();
    return true;
  }
  function traceAt(element,kind='scene'){
    if(!enabled())return false;
    const origin=centerOf(element);
    if(!origin||!origin.rect.width||!origin.rect.height)return false;
    layerFor();readPalette();
    const {x,y,rect}=origin;
    const radius=Math.min(kind==='cover'?250:150,rect.width*.49);
    const aspect=Math.max(.18,Math.min(1,rect.height/rect.width));
    for(let i=0;i<2;i++){
      if(rings.length>=8)rings.shift();
      rings.push({x,y,from:radius*(.87+i*.08),to:radius*(1.14+i*.08),aspect,rotation:-.13,
        start:-2.7+i*Math.PI,spin:1.7,sweep:1.55,life:540+i*85,age:-i*34,width:i?1:1.6,
        color:i?'rgba(133,201,224,.68)':'rgba('+palette.accent+',.78)',opacity:.93});
    }
    seed(kind==='cover'?'track':'view',origin,{count:kind==='cover'?18:12,width:radius*1.55,height:rect.height*.48,direction:{x:.42,y:-.15}});
    return true;
  }
  function burst(x, y, preset, options){
    if (!enabled() || !Number.isFinite(x) || !Number.isFinite(y)) return false;
    layerFor(options?.element); readPalette();
    seed(preset, { x, y }, options);
    return true;
  }
  let trailAt = new WeakMap();
  const rangePalette={timeline:'rgba(150,211,228,.95)',level:'rgba(255,209,145,.88)',tune:'rgba(183,193,234,.88)'};
  function rangePoint(input){
    const r = input.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const min=Number(input.min)||0,max=input.max==null||input.max===''?100:Number(input.max),value=Number(input.value)||0;
    const t = Math.max(0, Math.min(1, (value - min) / Math.max(1e-6, max - min)));
    const style=getComputedStyle(input),writingVertical=/^(vertical|sideways)/.test(style.writingMode);
    let axisX=writingVertical?0:1,axisY=writingVertical?1:0;
    if(style.transform&&style.transform!=='none'){
      const matrix=new DOMMatrixReadOnly(style.transform);
      axisX=writingVertical?matrix.c:matrix.a;axisY=writingVertical?matrix.d:matrix.b;
    }
    const vertical=Math.abs(axisY)>Math.abs(axisX),forward=(vertical?axisY:axisX)>=0;
    const reversed=(style.direction==='rtl')!==!forward;
    const pad=Math.min((vertical?r.height:r.width)/2,(parseFloat(style.getPropertyValue('--range-thumb-size'))||11)/2);
    const progress=reversed?1-t:t;
    return vertical
      ? {x:r.x+r.width/2,y:r.y+pad+progress*(r.height-pad*2),r}
      : {x:r.x+pad+progress*(r.width-pad*2),y:r.y+r.height/2,r};
  }
  function rangeKind(input){
    if(/seek|stylus/i.test(input.id))return 'timeline';
    return /volume|gain/i.test(input.id)?'level':'tune';
  }
  // A single moving caustic rides the actual thumb. Input events between
  // particle samples update its position once, at the next animation frame.
  function moveRangeLight(input,point,at){
    const old=rangeLight;
    const age=old?at-old.at:Infinity;
    const linked=old?.input===input&&age<160;
    const dx=linked?point.x-old.x:0,dy=linked?point.y-old.y:0;
    const distance=Math.hypot(dx,dy);
    const ratio=Math.min(1,distance/(Math.max(8,age)*1.9));
    const kind=rangeKind(input);
    rangeLight={input,x:point.x,y:point.y,kind,at,pending:false,
      angle:distance>.25?Math.atan2(dy,dx):linked?old.angle:point.r.height>point.r.width?Math.PI/2:0,
      speed:linked?old.speed*.31+ratio*.69:0,
      extent:Math.min(distance,kind==='timeline'?76:38)};
    return rangeLight;
  }
  function paintRangeLight(at){
    let light=rangeLight;
    if(!light)return;
    if(light.input.isConnected===false||light.input.disabled||at-light.at>=205){rangeLight=null;return;}
    if(light.pending){
      const point=rangePoint(light.input);
      if(!point){rangeLight=null;return;}
      light=moveRangeLight(light.input,point,at);
    }
    const phase=Math.max(0,(at-light.at)/205);
    const {x,y,angle,kind,speed}=light;
    const force=(1-phase)**2,axis=Math.cos(angle),rise=Math.sin(angle);
    const length=Math.min(light.extent,11+67*speed)*force;
    const color=opticalColor(kind==='timeline'?ICE:kind==='level'?CHAMPAGNE:VIOLET);
    const opacity=force*(.45+speed*.31);
    if(length>3&&qualityLevel>0){
      const tx=x-axis*length,ty=y-rise*length;
      const sheen=ctx.createLinearGradient(tx,ty,x,y);
      sheen.addColorStop(0,'rgba('+color+',0)');
      sheen.addColorStop(.63,'rgba('+color+',.62)');
      sheen.addColorStop(1,'rgba('+color+',1)');
      const bow=Math.min(4.2,length*.18);
      ctx.beginPath();ctx.moveTo(tx,ty);
      ctx.quadraticCurveTo((tx+x)*.5-rise*bow,(ty+y)*.5+axis*bow,x,y);
      lightStroke(color,opacity,1.22,sheen);
    }
    ctx.beginPath();
    ctx.ellipse(x,y,6.8+force*(1+speed*3.4),6.6+force,angle,-1.36,1.23);
    lightStroke(color,opacity,.96);
  }
  function filament(from,to,color,life,arc,alpha,reveal=false,delay=0){
    if(filaments.length>=32)filaments.shift();
    filaments.push({from,to,color,life,arc,alpha,reveal,age:-delay});
  }
  function beginRange(input){
    if(!enabled())return;
    rangeLight=null;
    trailAt.set(input,{held:true});
  }
  function trail(input, preset = 'scrub'){
    if(!enabled()||!input||input.disabled)return false;
    const marks=trailAt.get(input)||{};
    const at=now();
    if(preset==='pulse'){
      if(at-(marks.pulse??-Infinity)<300)return false;
      const point=rangePoint(input);if(!point)return false;
      marks.pulse=at;trailAt.set(input,marks);
      layerFor(input);readPalette();seed('pulse',point);return true;
    }
    marks.changed=true;trailAt.set(input,marks);
    if(at-(marks.sample??-Infinity)<33){
      if(rangeLight?.input===input)rangeLight.pending=true;
      return false;
    }
    const point=rangePoint(input);if(!point)return false;
    const previous=at-(marks.sample??-Infinity)<160?marks.point:null;
    const dx=previous?point.x-previous.x:0,dy=previous?point.y-previous.y:0,distance=Math.hypot(dx,dy);
    const kind=rangeKind(input);
    // Coalesced thumb samples can coincide with a pointer event. Measure
    // particle velocity between actual emissions, independent of paint rate.
    const speed=previous?Math.min(1,distance/(Math.max(8,at-marks.sample)*1.9)):0;
    if(marks.held)moveRangeLight(input,point,at);
    const direction=distance>1?{x:dx/distance,y:dy/distance}:null;
    marks.point=point;marks.sample=at;if(direction)marks.direction=direction;
    layerFor(input);readPalette();
    if(direction){
      // Link only the recent part of the gesture, even after a large seek.
      const reach=Math.min(distance,kind==='timeline'?94:52);
      const start={x:point.x-direction.x*reach,y:point.y-direction.y*reach};
      filament(start,point,rangePalette[kind],kind==='timeline'?240:185,-Math.min(6,reach*.13),.18+.14*speed);
    }
    const count=Math.min(MAX_MOTES-motes.length,Math.round(density()*(kind==='timeline'?2.8:1.7)+Math.min(5,distance/13)));
    for(let i=0;i<count;i++){
      const along=Math.random()*Math.min(16+28*speed,distance),side=(Math.random()-.5)*(kind==='timeline'?7:4)*(1+speed*.72);
      const ux=direction?.x??1,uy=direction?.y??0,drift=.018+Math.random()*(.036+speed*.065);
      addMote({family:'range-'+kind,x:point.x-ux*along-uy*side,y:point.y-uy*along+ux*side,
        vx:-ux*drift-uy*side*.008,vy:-uy*drift+ux*side*.008-.026,
        drift:-.016,age:0,life:200+Math.random()*160,size:1.4+Math.random()**2*3.2,
        opacity:.54+Math.random()*.23,alpha:0,tint:i%5===0?'pearl':kind==='timeline'?'opal':kind==='level'?'warm':i%2?'opal':'warm'});
    }
    schedule();
    return true;
  }
  function endRange(input,commit=true){
    const marks=trailAt.get(input);
    if(rangeLight?.input===input)rangeLight=null;
    if(marks)marks.held=false;
    if(!commit){trailAt.delete(input);return false;}
    if(!marks?.changed)return false;
    marks.changed=false;
    const at=now();
    if(!enabled()||input.disabled||at-(marks.landing??-Infinity)<125)return false;
    const point=rangePoint(input);if(!point)return false;
    marks.landing=at;
    layerFor(input);readPalette();
    const kind=rangeKind(input);
    contactWave(point.x,point.y,kind==='timeline'?64:42,marks.direction);
    accentArc(point,kind==='timeline'?28:17,kind==='timeline'?ICE:CHAMPAGNE,
      {aspect:.42,life:285,rotation:Math.atan2(marks.direction?.y??0,marks.direction?.x??1),delay:20,opacity:.51});
    seed('scrub',point,{family:'range-land',count:7,width:15,height:8,direction:marks.direction});
    const heading=marks.direction||{x:1,y:0};
    const end={x:point.x+heading.x*30,y:point.y+heading.y*30-13};
    filament(point,end,rangePalette[kind],315,-7,.26,true);
    return true;
  }
  function lyricCue(element){
    if(!enabled()||!element)return false;
    const rect=element.getBoundingClientRect();
    if(rect.width<4||rect.height<4||rect.bottom<0||rect.top>root.innerHeight)return false;
    const rtl=getComputedStyle(element).direction==='rtl',width=Math.min(340,rect.width);
    const left=Math.max(0,rect.left),right=Math.min(root.innerWidth,rect.right),y=Math.min(root.innerHeight-4,rect.bottom+2);
    const from={x:rtl?right:left,y},to={x:rtl?Math.max(left,right-width):Math.min(right,left+width),y};
    if(Math.abs(from.x-to.x)<4)return false;
    layerFor(element);readPalette();
    filament(from,to,rangePalette.timeline,430,-3,.36,true);
    seed('scrub',{x:(from.x+to.x)/2,y},{family:'lyric-jump',count:5,width:Math.abs(to.x-from.x)*.8,height:5,direction:{x:rtl?-.4:.4,y:-.26}});
    return true;
  }
  function lyricHandoff(element, direction = 1, accent = 0) {
    if (root.LyricParticles?.custom?.() || !enabled() || qualityLevel === 0 || detail === 'light' || !element?.textContent
      || motes.length >= CONTROL_MOTES || motes.some(mote => mote.family === 'lyric-handoff')) return false;
    const rect = element.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(element);
    const text = range.getBoundingClientRect();
    const left = Math.max(6, rect.left, text.left);
    const right = Math.min(root.innerWidth - 6, rect.right, text.right);
    const y = Math.min(rect.bottom, text.bottom) + 3;
    const reach = Math.min(150, right - left);
    if (reach < 18 || y < 30 || y > root.innerHeight - 12) return false;
    layerFor(element);
    readPalette();
    const origin = { x: direction < 0 ? right : left, y };
    const strength = Math.max(0, Math.min(1, Number(accent) || 0));
    const count = Math.min(CONTROL_MOTES - motes.length, 4 + qualityLevel * 2 + Math.round(strength * 3));
    filament(origin, { x: origin.x + reach * direction, y }, opticalInk(CHAMPAGNE), 250, -3, .26 + .18 * strength, true);
    filaments.at(-1).family = 'lyric-handoff';
    for (let i = 0; i < count; i++) {
      const position = (i + .5) / count;
      // Emit at the travelling filament's leading edge, including on RTL lines.
      const arrival=250*(1-Math.cbrt(1-position));
      addMote({ family: 'lyric-handoff', kind: i % 3 === 0 ? 'glint' : 'dust',
        x: origin.x + position * reach * direction, y: y - 6*position*(1-position),
        vx: direction * (.018 + .025 * strength), vy: .008 + .013*position, drift: 0,
        age: -arrival, life: 182 + 53*strength, size: 1.15 + (i % 3) * .42,
        opacity: .44 + strength * .25, alpha: 0, tint: i % 3 === 0 ? 'opal' : 'warm' });
    }
    schedule();
    return true;
  }
  function clearLyricHandoff() {
    motes = motes.filter(mote => mote.family !== 'lyric-handoff');
    filaments = filaments.filter(line => line.family !== 'lyric-handoff');
  }
  function pulse(input){ return trail(input, 'pulse'); }
  /* 关闭某个面板/窗口：元素范围内散成一片，元素本身用 CSS 缩小淡出。
     鸿蒙式的"消失"是散开而不是缩小消失，所以粒子从面里向上飘、比爆发更密更慢。 */
  function dissolve(element, options){
    if (!enabled() || !element) return false;
    const rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    layerFor(); readPalette();
    const count = Math.min(MAX_MOTES - motes.length, (options?.count ?? 120) * density());
    for (let i = 0; i < count; i += 1) {
      const x = rect.x + Math.random() * rect.width;
      const y = rect.y + Math.random() * rect.height;
      addMote({
        family:'exit',x,y,
        vx:.04+Math.random()*.12,
        vy:-.04-Math.random()*.08,
        drift: -.003 - Math.random() * .002,
        age: -(1-(x-rect.x)/rect.width)*120-Math.random()*40, life: 360 + Math.random()*140,
        size: 1.8 + Math.random() * 3.1,
        opacity: .8 + Math.random() * .2,
        alpha: 0, tint: Math.random() < .8 ? 'warm' : 'light'
      });
    }
    schedule();
    return true;
  }
  function gather(element,options){
    if(!enabled()||!element)return false;
    const r=element.getBoundingClientRect();if(!r.width||!r.height)return false;
    const local=options?.local===true;
    layerFor(local?element:undefined);readPalette();
    const count=Math.min((local?MAX_MOTES:WINDOW_MOTES)-motes.length,
      Math.round((options?.count??200)*(local?1:WINDOW_DETAIL[detail])));
    const anchor=options?.anchor||{x:r.x+r.width*.5,y:Math.min(height-12,r.bottom+18)};
    const duration=options?.duration??470;
    if(count>0&&!local)windowLight={kind:'minimize',duration,age:0,anchor,bounds:{x:r.x,y:r.y,w:r.width,h:r.height}};
    for(let i=0;i<count;i++){
      const spread=local?30:0;
      const from={x:r.x-spread+Math.random()*(r.width+spread*2),y:r.y-spread+Math.random()*(r.height+spread*2)};
      const to={x:anchor.x+(Math.random()-.5)*(local?12:42),y:anchor.y-Math.random()*8};
      const fold=local?0:Math.sin(i*2.39996)*Math.min(110,r.width*.12);
      const control={x:to.x+(from.x-to.x)*(.3+Math.random()*.48)+fold,y:from.y+(to.y-from.y)*.7};
      const delay=Math.max(0,1-(from.y-r.y)/r.height)*duration*.16+Math.random()*24;
      addMote({family:'minimize',kind:!local&&i%17===0?'shard':undefined,streak:local?0:25,x:from.x,y:from.y,travel:{from,to,control,flow:2+Math.random()*8,lateFade:true},
        vx:0,vy:0,drift:0,age:-delay,life:duration-delay-12-Math.random()*56,size:1.5+Math.random()**2*4.8,
        opacity:.67+Math.random()*.33,alpha:0,tint:i%11===0?'rose':Math.random()<.35?'opal':'warm'});
    }
    if(count>0&&rings.length<8)rings.push({x:anchor.x,y:anchor.y,from:7,to:44,aspect:.23,
      life:118,age:118-duration,width:1.2,opacity:.62,color:'rgb('+palette.accent+')'});
    if(count>0&&!local){
      for(const [i,spread] of [-.47,-.37,-.25,-.13,.13,.25,.37,.47].entries()){
        const start={x:anchor.x+r.width*spread,y:r.y+r.height*(.48+(i%3)*.13)};
        filament(start,anchor,opticalInk(i%2?ICE:VIOLET),duration*.9,Math.sign(spread)*r.height*.11,.20,true,i*5);
      }
    }
    schedule();return true;
  }
  // Dissolve right to left from the close control. The matte and the grains
  // share a release time, so they peel off the live interface without a capture.
  function releaseAt(u,v){
    return Math.max(.006,Math.min(.72,(1-u)*.535+v*.142
      +.047*Math.sin(v*7.6+u*3.7)+.022*Math.sin(v*18-u*8)
      +.009*Math.cos(v*34+u*14)+.005*Math.cos(v*53-u*38)));
  }
  // At most one palette-independent grain field. Build it in small idle
  // slices after the first view, never retaining a screenshot or DOM handle.
  let exitGrain=null,grainTimer=0,grainIdle=0,canWarmGrain=false;
  function maskSize(w,h){
    const scale=Math.min(.7,Math.sqrt([58000,116000,195000][qualityLevel]/(w*h)));
    return [Math.max(1,Math.floor(w*scale)),Math.max(1,Math.floor(h*scale))];
  }
  function grainFor(cols,rows){
    if(exitGrain?.cols===cols&&exitGrain.rows===rows)return exitGrain;
    const count=cols*rows,blocks=Math.ceil(count/32);
    return exitGrain={cols,rows,next:0,times:new Int16Array(count),colors:new Uint16Array(count),
      first:new Int16Array(blocks).fill(32767),last:new Int16Array(blocks)};
  }
  function advanceGrain(grain,budget){
    const {times,colors,first,last,cols,rows}=grain;
    const until=Math.min(rows,grain.next+budget);
    // Sample the smooth travel curve about 80 times per row, then add
    // independent grain at full mask resolution. The seed is independent of
    // the canvas width, so the bright facets never form diagonal stripes.
    const stride=Math.max(1,Math.floor(cols/80));
    for(let y=grain.next,i=y*cols;y<until;y++){
      const v=y/rows;
      let start=releaseAt(0,v);
      for(let x=0;x<cols;){
        const end=Math.min(x+stride,cols),to=releaseAt(end/cols,v),slope=(to-start)/(end-x);
        for(let at=start;x<end;x++,i++,at+=slope){
          const seed=Math.random()*0x1000000|0,noise=(seed&1023)/1024-.5;
          const moment=Math.round(2048*(at+noise*(.032+.074*((seed>>10)&511)/512)))-46;
          const glow=(1-v)*.021+.04*x/cols+noise*.011;
          const block=i>>5;
          times[i]=moment;
          if(moment<first[block])first[block]=moment;
          if(moment+255>last[block])last[block]=moment+255;
          colors[i]=256*(Math.max(0,Math.min(15,Math.round(glow*216)))+
            ((seed>>19)&3?0:16)+(seed>>21===0?32:0));
        }
        start=to;
      }
    }
    grain.next=until;
  }
  function queueGrain(){
    if(!canWarmGrain||!root.requestIdleCallback||document.body.dataset?.companion)return;
    if(grainTimer)clearTimeout(grainTimer);
    if(grainIdle)root.cancelIdleCallback?.(grainIdle);
    grainIdle=0;
    grainTimer=setTimeout(()=>{
      grainTimer=0;
      if(!enabled()||width<=0||height<=0)return;
      const grain=grainFor(...maskSize(width,height));
      function advance(deadline){
        grainIdle=0;
        if(grain!==exitGrain||!enabled()||grain.next>=grain.rows)return;
        if(deadline.timeRemaining()>1||deadline.didTimeout)advanceGrain(grain,16);
        if(grain.next<grain.rows)grainIdle=root.requestIdleCallback(advance,{timeout:180});
      }
      if(grain.next<grain.rows)grainIdle=root.requestIdleCallback(advance,{timeout:180});
    },170);
  }
  function exitMask(w,h){
    const [cols,rows]=maskSize(w,h);
    const c=document.createElement('canvas');
    c.width=cols;c.height=rows;
    const g=c.getContext('2d');
    if(!g?.createImageData)return null;
    const image=g.createImageData(cols,rows),count=cols*rows;
    // One 32-bit copy moves an RGBA pixel. Both views use the same byte
    // order, and the lookup table is local to this exit and its palette.
    const pixels=new Uint32Array(image.data.buffer,image.data.byteOffset,count);
    const grain=grainFor(cols,rows),{times,colors,first,last}=grain;
    if(grain.next<rows)advanceGrain(grain,rows);
    const daily=root.DailyLight?.inspect();
    const ambient=!daily?.active&&document.body.dataset?.view==='player'?root.ListeningStudio?.scenePalette?.():null;
    const light=ambient?.cover?{active:true,palette:ambient.colors}:daily;
    const tint=light?.active?light.palette.slice(0,3).map(v=>v*255):palette.accent.split(',').map(Number);
    const foil=light?.active?light.palette.slice(3).map(v=>v*255):[129,206,232];
    const base=additive?[10,14,21]:[242,241,236];
    // 16 background shades × 2 highlights × 2 glazes. Advance the narrow
    // boundary in 1/2048ths of the duration (about .34 ms per step).
    const bytes=new Uint8ClampedArray(64*256*4),table=new Uint32Array(bytes.buffer);
    for(let band=0;band<64;band++){
      const hue=band&16?foil:tint;
      const weight=(band&32?.77:.22)*(additive?1:.61);
      for(let step=0;step<256;step++){
        const d=(step-46)/2048,offset=(band*256+step)*4;
        const gleam=Math.max(0,1-Math.abs((d-.018)*15));
        const amount=gleam*gleam*weight;
        bytes[offset+3]=(d*18+.38)*255;
        for(let k=0;k<3;k++){
          const rest=base[k]+(tint[k]-base[k])*(band&15)/216;
          bytes[offset+k]=rest+(hue[k]-rest)*amount;
        }
      }
    }
    let previous=-1000;
    const ink=(color)=>'rgb('+color.map(v=>Math.round(additive?v*.78+56:v*.65)).join(',')+')';
    return {key:ink(tint),foil:ink(foil),paint(p){
      const tick=Math.round(p*2048);
      // Sweep time is monotone. Skip both untouched and already sealed
      // regions, including after a delayed frame. Finish every pixel once.
      if(tick<=previous)return c;
      for(let block=0;block<first.length;block++){
        if(first[block]>tick||last[block]<=previous)continue;
        const end=Math.min(count,block*32+32);
        for(let i=block*32;i<end;i++){
          const step=tick-times[i];
          if(step>=0)pixels[i]=table[colors[i]+Math.min(step,255)];
        }
      }
      previous=tick;g.putImageData(image,0,0);return c;
    }};
  }
  function scatterExit(rect,{count,duration,fullWindow=false,targets=[]}){
    if(!enabled()||!rect?.width||!rect.height)return 0;
    layerFor();readPalette();
    const total=Math.min(WINDOW_MOTES-motes.length,Math.round(count*WINDOW_DETAIL[detail]));
    if(total<=0)return 0;
    const {x,y,width:w,height:h}=rect;
    const mask=fullWindow?exitMask(w,h):null;
    windowLight={kind:'close',duration,age:0,bounds:{x,y,w,h},mask};
    const reach=Math.min(w,h);
    for(let i=0;i<total;i++){
      // Some flecks trace the actual typography, sleeves and control edges.
      const box=i%3===0&&targets.length?targets[Math.floor(i/3)%targets.length]:rect;
      const u=Math.random(),v=box!==rect&&i%2?Number(Math.random()<.5):Math.random();
      const from={x:box.x+box.width*u,y:box.y+box.height*v};
      const release=releaseAt((from.x-x)/w,(from.y-y)/h);
      const delay=Math.max(0,duration*(release-.073+.074*Math.random()));
      // The release front advances diagonally. Adjacent grains follow the
      // same streamlines, with motion scaled to the remaining flight time.
      const run=Math.min(1,(1-delay/duration)*1.53);
      const wind=reach*(.045+.25*Math.random()**1.8)*run;
      const lift=reach*(.014+.21*Math.random()**2)*run;
      const curl=Math.sin((from.y-y)/h*13+(from.x-x)/w*5)*wind*.41;
      const to={x:from.x+wind*(.72+.64*Math.random()),y:from.y-lift+curl};
      const control={x:from.x+.36*wind-.25*curl,y:from.y+curl*.68-lift*.22};
      const travel={from,control,to,flow:1+Math.random()*5,fast:true};
      const kind=i%12===0?'shard':i%13===0?'glint':i%9===0?'thread':i%3?'dust':'pearl';
      addMote({family:'exit',kind,streak:8,x:from.x,y:from.y,travel,vx:0,vy:0,drift:0,
        age:-delay,life:Math.min(duration-delay-6,duration*(.27+.31*Math.random())),
        size:1.35+Math.random()**2*5.4,opacity:.74+Math.random()*.25,alpha:0,
        tint:i%7===0?'opal':i%13===0?'rose':i%5===0?'pearl':'warm'});
    }
    for(let j=0;j<12;j++){
      const u=(j%4+.31+Math.random()*.4)/4,v=(Math.floor(j/4)+.23+Math.random()*.62)/3;
      const start={x:x+w*u,y:y+h*v},end={x:start.x+reach*.19,y:start.y-reach*(.04+.08*Math.random())};
      const delay=Math.max(0,releaseAt(u,v)-.05)*duration;
      const color=mask?(j%3?mask.key:mask.foil):(j%3?'rgb('+palette.accent+')':opticalInk(ICE));
      filament(start,end,color,duration*.29,-reach*.022,.32,true,delay);
    }
    schedule();return total;
  }
  function materialize(rects,options={}){
    if(!enabled()||!Array.isArray(rects))return 0;
    const targets=rects.filter(r=>Number.isFinite(r.x)&&Number.isFinite(r.y)&&r.width>0&&r.height>0);if(!targets.length)return 0;
    layerFor();readPalette();
    const duration=Math.max(400,Math.min(2200,options.duration||1400));
    const count=Math.max(0,Math.min(WINDOW_MOTES-motes.length,2120,Math.round(options.count||240)));
    const center={x:width*.5,y:height*.48};
    const weightedTargets=targets.flatMap(rect=>Array(Math.max(1,Math.min(4,Math.round(rect.weight)||1))).fill(rect));
    for(let i=0;i<count;i++){
      const r=weightedTargets[i%weightedTargets.length],edge=Math.random()<.7,a=i*2.399963+(Math.random()-.5)*.37;
      const wave=i%4,rx=(.145+.018*wave)*Math.min(width,height),ry=rx;
      const from={x:center.x+Math.cos(a)*rx,y:center.y+Math.sin(a)*ry};
      const to=edge?(Math.random()<.5?{x:r.x+Math.random()*r.width,y:r.y+(Math.random()<.5?0:r.height)}:{x:r.x+(Math.random()<.5?0:r.width),y:r.y+Math.random()*r.height}):{x:r.x+Math.random()*r.width,y:r.y+Math.random()*r.height};
      const arc=(.28+wave*.064)*Math.min(290,Math.hypot(to.x-from.x,to.y-from.y));
      addMote({family:'materialize',kind:i%18===0?'shard':undefined,streak:20,x:from.x,y:from.y,
        travel:{from,to,control:{x:(from.x+to.x)/2-Math.sin(a)*arc,y:(from.y+to.y)/2+Math.cos(a)*arc},flow:3+Math.random()*10,lateFade:true},
        vx:0,vy:0,drift:0,age:-(wave*.03+Math.random()*.16)*duration,life:duration*(.64+Math.random()*.13),
        size:1.45+Math.random()**2.1*6,opacity:.78+Math.random()*.22,alpha:0,tint:i%17===0?'rose':i%9===0?'pearl':i%3===0?'opal':'warm'});
    }
    if(count>0){
      windowLight={kind:'entry',duration,age:0,bounds:{x:0,y:0,w:width,h:height}};
      for(const [i,r] of targets.slice(0,10).entries()){
        const start={x:r.x,y:r.y+2},end={x:r.x+r.width,y:r.y+2};
        filament(center,start,opticalInk(i%2?VIOLET:ICE),duration*.65,(i%2?1:-1)*Math.min(105,width*.08),.17,true,i*14);
        filament(start,end,opticalInk(i%2?ICE:CHAMPAGNE),duration*.55,-Math.min(14,r.height*.16),.24,true,duration*.28+i*11);
      }
    }
    schedule();return count;
  }
  function sampleArtworkTrail(atlas){
    const {path,progress,heading}=artworkTrail;
    const t=progress();
    if(!Number.isFinite(t)||t>=1){artworkTrail=null;return;}
    if(t===artworkTrail.position){
      // Release an abandoned trail, but keep redrawing through a skipped frame.
      if(now()-artworkTrail.moved>280){artworkTrail=null;return;}
    }else{
      artworkTrail.position=t;artworkTrail.moved=now();
    }
    if(t<=0)return;
    // Sample the WAAPI path itself, not the last few delivered frames. Even
    // when a frame is skipped the front and tail stay on the same curve.
    const end=path.focus===1?.86:1,start=path.focus===-1?.14:0;
    const phase=(t-start)/(end-start);
    if(phase<=0||phase>=1)return;
    const envelope=Math.sin(phase*Math.PI);
    const at=(s,side)=>path.rim(s,heading+Math.PI+side*(.54+s*.72),2.5);
    const trails=detail==='light'||qualityLevel===0?1:2;
    const steps=qualityLevel===2?10:6;
    ctx.lineCap='round';
    for(let lane=0;lane<trails;lane++){
      const side=lane===0?1:-1,color=lane===0?CHAMPAGNE:ICE;
      const alpha=(lane===0?.76:.48)*envelope;
      const span=Math.min(t-start,lane===0?.29:.22);
      const lead=at(t,side),tail=at(t-span,side);
      if(Math.hypot(lead.x-tail.x,lead.y-tail.y)>1){
        // A single soft curve avoids bright seams from overlapping round caps.
        const ramp=ctx.createLinearGradient(lead.x,lead.y,tail.x,tail.y);
        const ink='rgba('+opticalColor(color)+',';
        ramp.addColorStop(0,ink+'1)');ramp.addColorStop(.34,ink+'.44)');
        ramp.addColorStop(.72,ink+'.09)');ramp.addColorStop(1,ink+'0)');
        ctx.beginPath();ctx.moveTo(lead.x,lead.y);
        let prev=at(t-span/steps,side);
        for(let i=2;i<steps;i++){
          const next=at(t-span*i/steps,side);
          ctx.quadraticCurveTo(prev.x,prev.y,(prev.x+next.x)/2,(prev.y+next.y)/2);
          prev=next;
        }
        ctx.quadraticCurveTo(prev.x,prev.y,tail.x,tail.y);
        lightStroke(color,alpha,lane===0?1.26:.92,ramp);
      }
      const flare=lane===0?13:9;
      ctx.globalAlpha=alpha;
      ctx.drawImage(lane===0?atlas.warm:atlas.opal,lead.x-flare,lead.y-flare,flare*2,flare*2);
      ctx.drawImage(atlas.pearl,lead.x-3.5,lead.y-3.5,7,7);
    }
    ctx.globalAlpha=1;
    const point=path.point(t);
    const before=artworkTrail.last;
    const spacing=detail==='light'?16:detail==='rich'?12:9;
    if(Math.hypot(point.x-before.x,point.y-before.y)<spacing)return;
    artworkTrail.last=point;
    const speed=path.velocity(t),normal=heading+Math.PI/2;
    const count=Math.min(detail==='full'&&trails>1?3:trails,MAX_MOTES-motes.length);
    for(let i=0;i<count;i++){
      const side=i%2?-1:1;
      const {x,y}=at(t,side*(i===2?.74:1));
      const drift=-side*.03;
      addMote({family:'bridge',kind:i===0?'glint':i===1?'thread':undefined,
        x,y,vx:Math.cos(normal)*drift-speed.x*.065,vy:Math.sin(normal)*drift-speed.y*.065,
        drift:-.012,age:18,life:165+i*24,size:1.65+i*.35,opacity:.82*envelope,alpha:0,tint:i%2?'opal':'warm'});
    }
  }
  function followArtwork(path,progress){
    // Reuse the palette captured on theme changes during artwork flight.
    if(!enabled())return;
    const a=path.point(0),b=path.point(1);
    if(Math.hypot(a.x-b.x,a.y-b.y)<12)return;
    layerFor();
    const trail={path,progress,last:a,heading:Math.atan2(b.y-a.y,b.x-a.x)};
    artworkTrail=trail;schedule();
    return ()=>{if(artworkTrail===trail)artworkTrail=null;};
  }
  function contactWave(x,y,span,direction){
    if(rings.length>=8)rings.shift();
    const heading=direction?Math.atan2(direction.y,direction.x):-Math.PI/2;
    rings.push({x,y,from:3,to:Math.max(10,Math.min(25,span*.32)),aspect:.76,
      rotation:heading,start:-1.02,sweep:2.04,life:245,age:0,width:1.1,color:'rgba('+palette.accent+',.58)',opacity:.8});
  }
  function accentArc({x,y},radius,color,options={}){
    if(rings.length>=8)rings.shift();
    rings.push({x,y,from:options.contract?radius:radius*.34,to:options.contract?radius*.34:radius,
      shape:options.shape,reaction:options.reaction,aspect:options.aspect||.8,rotation:options.rotation||0,
      start:options.start||0,spin:options.spin??1.5,sweep:options.sweep||Math.PI*1.16,
      life:options.life||480,age:-(options.delay||0),width:options.width||1.35,opacity:options.opacity||.77,color:opticalInk(color)});
  }
  // Material changes affect the shape and path of the response, not merely its tint.
  // A short sequence of menu changes shares one optical budget.
  let previousMenu=-Infinity;
  function openSurface(element,origin){
    // A travelling pane paints its own rim. Viewport motes would keep
    // tracing the old corner after the new surface has passed it.
    if(!enabled()||!element?.getBoundingClientRect||element.dataset?.workspaceFlight)return false;
    const r=element.getBoundingClientRect();
    const left=Math.max(0,r.left),right=Math.min(width||root.innerWidth,r.right);
    const top=Math.max(0,r.top),bottom=Math.min(height||root.innerHeight,r.bottom);
    if(right-left<28||bottom-top<18)return false;
    const stamp=now();
    if(stamp-(lastReveal.get(element)??-Infinity)<112)return false;
    lastReveal.set(element,stamp);
    const dt=stamp-previousMenu;previousMenu=stamp;
    const finish=document.body?.dataset?.finish||'silk';
    const sheet=finish==='paper',crystal=finish==='clear',brushed=finish==='metal';
    const budget=dt<195?.26:dt<360?.58:1;
    const x=Number.isFinite(origin?.x)?origin.x:right,y=Number.isFinite(origin?.y)?origin.y:top;
    const facingRight=x<(left+right)*.5,facingDown=y<(top+bottom)*.5;
    const inset=7,anchor={x:facingRight?left+inset:right-inset,y:facingDown?top+inset:bottom-inset};
    const dx=Math.min(214,right-left-inset*2)*(facingRight?1:-1);
    const dy=Math.min(154,bottom-top-inset*2)*(facingDown?1:-1);
    layerFor(element);readPalette();
    const hue=sheet?CHAMPAGNE:crystal||brushed?ICE:VIOLET;
    filament(anchor,{x:anchor.x+dx,y:anchor.y},opticalInk(hue),crystal?420:360,brushed?0:facingDown?-4:4,(sheet?.14:.30)*budget,true);
    if(!brushed)filament(anchor,{x:anchor.x,y:anchor.y+dy},opticalInk(sheet?CHAMPAGNE:VIOLET),470,0,(sheet?.1:.23)*budget,true,19);
    const rim=Math.min(37,Math.abs(dx)*.46);
    if(!sheet&&!brushed&&budget>.4)accentArc(anchor,rim,hue,{aspect:.48,start:-1.7,spin:.85,life:350,delay:18,opacity:.43});
    if(crystal&&budget>.5)accentArc(anchor,rim*.72,ICE,{aspect:.68,start:-.55,spin:-.9,life:295,delay:48,opacity:.37});
    const count=Math.min(MAX_MOTES-motes.length,Math.round((sheet?7:brushed?9:crystal?15:14)*density()*budget*(.64+qualityLevel*.18)));
    for(let i=0;i<count;i++){
      const along=(i+.5)/count,a=along*Math.PI*2;
      const to=brushed?{x:anchor.x+dx*along,y:anchor.y+(i%4)*1.45}:i%2?{x:anchor.x+dx*along,y:anchor.y+Math.sin(a)*9}
        :{x:anchor.x+Math.sin(a)*9,y:anchor.y+dy*along};
      const from={x:anchor.x+(to.x-anchor.x)*.24,y:anchor.y+(to.y-anchor.y)*.24};
      const control={x:(from.x+to.x)/2+Math.cos(a)*5,y:(from.y+to.y)/2+Math.sin(a)*6};
      if(sheet)control.y-=9+along*8;
      if(brushed)control.y=anchor.y;
      addMote({family:'menu',kind:sheet?'dust':brushed?'thread':i%(crystal?7:13)===0?'shard':undefined,streak:sheet?0:brushed?21:12,
        x:from.x,y:from.y,travel:{from,to,control,flow:brushed?.15:sheet?1.2:2.8,fast:true},
        vx:0,vy:0,drift:0,age:-along*94,life:(sheet?390:315)+Math.random()*160,size:1.3+Math.random()**2*(sheet?1.8:2.6),
        opacity:(sheet?.42:.52)+Math.random()*.25,alpha:0,tint:sheet?'warm':brushed?'pearl':i%5===0?'pearl':crystal||i%3===0?'opal':'warm'});
    }
    schedule();return true;
  }
  function setDetail(value){if(!DETAIL_SCALE[value])return;detail=value;try{localStorage.setItem('ripple-optical-detail',detail);}catch{}return detail;}
  function clear(){
    if(frame){cancelAnimationFrame(frame);frame=0;}
    motes=[];rings=[];filaments=[];windowLight=null;artworkTrail=null;paintedMotes=culledMotes=0;
    lastContact=new WeakMap();lastReveal=new WeakMap();previousMenu=-Infinity;trailAt=new WeakMap();rangeLight=null;
    if(ctx)ctx.clearRect(0,0,width,height);
    lowerLayer();
  }
  function orbit(rect,options={}){
    if(!enabled()||!rect?.width||!rect.height)return false;layerFor();readPalette();
    const count=Math.min(MAX_MOTES-motes.length,(options.count??18)*density()),x=rect.x+rect.width/2,y=rect.y+rect.height/2;
    const turn=Math.random()*Math.PI*2,spin=Math.random()<.5?-1:1,stretch=.7+Math.random()*.6;
    for(let i=0;i<count;i++){const a=i*2.399963+turn+(Math.random()-.5)*.8,r=Math.min(42,rect.width*.45)*(.4+Math.sqrt(Math.random())*.75),speed=.055+Math.random()*.12;addMote({family:'orbit',x:x+Math.cos(a)*r,y:y+Math.sin(a)*Math.min(r,rect.height*.4),vx:-Math.sin(a)*speed*spin+Math.cos(a)*.035,vy:Math.cos(a)*speed*.65*spin-Math.random()*.04,windX:Math.cos(turn)*.00004,windY:-.000015,drift:-.01,age:-Math.random()*95,life:430+Math.random()*370,size:(1.2+Math.random()*2.6)*stretch,opacity:.7+Math.random()*.3,alpha:0,tint:Math.random()<.78?'warm':'opal'});}schedule();return true;
  }
  function dismiss(rect,origin){
    if(!enabled()||!rect||!Number.isFinite(rect.x)||!Number.isFinite(rect.y)||!(rect.width>=16&&rect.height>=16))return false;
    const x=Math.max(0,rect.x),y=Math.max(0,rect.y);
    const w=Math.min(root.innerWidth,rect.x+rect.width)-x,h=Math.min(root.innerHeight,rect.y+rect.height)-y;
    if(w<16||h<16)return false;
    const perimeter=2*(w+h);
    const count=Math.min(MAX_MOTES-motes.length,Math.max(12,Math.min(88,Math.round(perimeter*density()/62))));
    if(count<=0)return false;
    const ox=origin?.x??x+w*.82,oy=origin?.y??y;
    const reach=Math.max(80,Math.hypot(w,h));
    const edges=[
      {x,y,length:w,dx:1,dy:0,nx:0,ny:-1},
      {x:x+w,y,length:h,dx:0,dy:1,nx:1,ny:0},
      {x:x+w,y:y+h,length:w,dx:-1,dy:0,nx:0,ny:1},
      {x,y:y+h,length:h,dx:0,dy:-1,nx:-1,ny:0}
    ];
    layerFor();readPalette();
    for(let i=0;i<count;i++){
      let offset=(i+Math.random())/count*perimeter,side=0;
      while(side<edges.length-1&&offset>edges[side].length)offset-=edges[side++].length;
      const edge=edges[side],inset=2+Math.random()*3;
      const along=Math.max(5,Math.min(edge.length-5,offset));
      const from={x:edge.x+edge.dx*along-edge.nx*inset,y:edge.y+edge.dy*along-edge.ny*inset};
      const distance=Math.hypot(from.x-ox,from.y-oy);
      const outward=12+Math.random()**1.55*46,drift=(Math.random()-.22)*(22+Math.min(34,reach*.12));
      const dx=edge.nx*outward+edge.dx*drift,dy=edge.ny*outward+edge.dy*drift-12;
      const travel={from,to:{x:from.x+dx,y:from.y+dy},control:{x:from.x+dx*.46,y:from.y+dy*.48-13},flow:2+Math.random()*4,fast:true};
      addMote({family:'dismiss',x:from.x,y:from.y,travel,vx:0,vy:0,drift:0,
        age:-(Math.min(1,distance/reach)*105+Math.random()*24),life:245+Math.random()*195,
        size:1.5+Math.random()**1.8*3.5,opacity:.48+Math.random()*.42,alpha:0,
        tint:i%7===0?'opal':i%13===0?'pearl':'warm'});
    }
    schedule();return true;
  }
  /* 预热：提前建好整屏画布与贴图，避免第一次切换时那一百多毫秒的分配/上传卡在交互里。 */
  function warm(){
    if (!enabled()) return false;
    layerFor(); readPalette(); spritesFor();
    canWarmGrain=true;queueGrain();
    return true;
  }
  function interact(element,x,y,direction=null,kind){
    if(!enabled())return false;
    const r=element.getBoundingClientRect();
    if(!r.width||!r.height||!Number.isFinite(x)||!Number.isFinite(y))return false;
    const desktopAction=document.body?.dataset?.companion==='desktop'?element.dataset?.action:null;
    if(!kind){
      if(desktopAction==='play'||element.matches?.('#play,#miniPlay,#toggle'))kind='playback';
      else if(desktopAction==='previous'||desktopAction==='next'||element.matches?.('#previous,#prev,#miniPrevious,#next,#miniNext'))kind='skip';
      else if(element.matches?.('#likeButton,#sceneFavoriteToggle,[data-action="like"]'))kind='favorite';
      else if(element.matches?.('.studio-option[aria-pressed],.scene,.scene-card,.theme,[role="tab"],[aria-pressed],[role="switch"],select'))kind='selection';
      else kind='contact';
    }
    // The contact film handles everyday controls without waking the canvas.
    if(!CONTROL_EFFECTS.has(kind))return false;
    const stamp=now(),previous=lastContact.get(element);
    if(previous!==undefined&&stamp-previous<46)return false;
    lastContact.set(element,stamp);
    layerFor(element);readPalette();
    const left=r.left??r.x??0,top=r.top??r.y??0,right=left+r.width,bottom=top+r.height;
    x=Math.max(left,Math.min(right,x));y=Math.max(top,Math.min(bottom,y));
    const controls=motes.reduce((n,m)=>n+Number(CONTROL_EFFECTS.has(m.family)),0);
    const finish=CONTROL_MATERIALS[document.body?.dataset?.material]||CONTROL_MATERIALS.default;
    const gain=finish.light*Math.max(.38,1-controls/54);
    const remaining=Math.max(0,Math.min(BUTTON_MOTES-controls,MAX_MOTES-motes.length));
    if(kind==='selection'){
      const inset=Math.min(4,r.height*.12,r.width*.12);
      const tab=element.matches?.('#settingsSteps button,.qt-tabs button,.desk-view');
      const edgeY=!tab&&y<top+r.height/2?top+inset:bottom-inset;
      const reach=Math.min(42,r.width*.38);
      const centerX=Math.max(left+inset,Math.min(right-inset,x));
      const count=Math.min(remaining,Math.max(2,Math.ceil(density()*finish.density*(1+qualityLevel*.18))));
      for(let i=0;i<count;i++){
        const side=i%2===0?1:-1;
        const from={x:Math.max(left+inset,Math.min(right-inset,centerX+side*reach*(.55+.45*Math.random()))),y:edgeY};
        const to={x:centerX,y:edgeY};
        const control={x:(from.x+to.x)/2,y:edgeY+(tab?-inset*2:edgeY<top+r.height/2?inset:-inset)};
        addMote({family:kind,kind:i<2?'glint':'dust',x:from.x,y:from.y,
          travel:{from,to,control,fast:true},vx:0,vy:0,drift:0,age:-i*9,
          life:208*finish.speed+i*8,size:1.8+Math.random()*.52,opacity:.79*gain,alpha:0,tint:i%2?'opal':'warm'});
      }
      const sign=direction?.x<0?-1:1;
      const bounded=offset=>Math.max(left+inset,Math.min(right-inset,centerX+offset));
      filament({x:bounded(-sign*reach),y:edgeY},{x:bounded(sign*reach),y:edgeY},
        'rgb('+palette.accent+')',214*finish.speed,0,.31*gain,true);
      schedule();
      return true;
    }
    const size=Math.max(1,Math.min(31,Math.min(r.width,r.height)*.415));
    const sign=kind==='skip'&&(desktopAction==='previous'||element.matches?.('#previous,#prev,#miniPrevious'))?-1:1;
    // Click capture sees the old state. The contact highlight follows the
    // pointer, but the response belongs to the icon even on an edge click.
    const favorite=kind==='favorite',skip=kind==='skip';
    const contract=!skip&&(desktopAction==='play'?element.hasAttribute('data-playing'):element.getAttribute?.('aria-pressed')==='true');
    const pause=contract&&!favorite;
    x=left+r.width*.5;y=top+r.height*.5;
    const color=contract?MOTION_COLORS.pearl:favorite?CORAL:skip?ICE:palette.accent;
    const reaction=skip?'skip':favorite?(contract?'unlike':'like'):(pause?'pause':'play');
    accentArc({x,y},size,color,{shape:favorite?'heart':pause?'pause':undefined,contract,reaction,
      start:-2.65,spin:sign*finish.arc,sweep:Math.PI*finish.arc,width:finish.arc,
      opacity:gain*(contract?.54:.66),life:finish.speed*(contract?245:292)});
    const count=Math.min(remaining,Math.max(2,Math.ceil(density()*finish.density*(1.5+qualityLevel*.7)*(contract?.68:1))));
    for(let i=0;i<count;i++){
      const a=(i+.45)/count*Math.PI*2;
      const s=size*(.84+Math.random()*.16);
      const dx=favorite?Math.sin(a)**3*s:skip?sign*s*(.46+.5*((i+.5)/count)):Math.cos(a)*s;
      const dy=favorite?-(13*Math.cos(a)-5*Math.cos(2*a)-2*Math.cos(3*a)-Math.cos(4*a))*s/16:Math.sin(a)*s*(skip?.46:.73);
      if(contract){
        const side=i%2===0?1:-1,offset=((i+.5)/count-.5)*size*1.45;
        const from=pause?{x:x+side*s,y:y+offset}:{x:x+dx,y:y+dy};
        const to=pause?{x:x+side*size*.35,y:y+offset*.56}:{x:x+dx*.27,y:y+dy*.27};
        const control={x:(from.x+to.x)*.5,y:to.y+(pause?offset*.35:-size*.15)};
        addMote({family:kind,kind:i<2?'glint':'thread',streak:9,x:from.x,y:from.y,
          travel:{from,to,control,fast:true},vx:0,vy:0,drift:0,age:4-i*4,
          life:236*finish.speed+i*5,size:2.15,opacity:.75*gain,alpha:0,tint:i%3?'pearl':pause?'opal':'rose'});
        continue;
      }
      const inward=kind==='playback';
      const from={x:x+dx*(inward?1:.13),y:y+dy*(inward?1:.13)},to={x:x+dx*(inward?.23:1),y:y+dy*(inward?.23:1)};
      const control=inward?{x:x+dx*.64-dy*finish.curl,y:y+dy*.64+dx*finish.curl}
        :favorite?{x:x+dx*.77+size*(direction?.x||0)*.18,y:y+dy*.55-size*.31}
        :{x:x+dx*.44-dy*.29,y:y+dy*.55+dx*.17};
      addMote({family:kind,kind:i===0?'shard':i===1?'glint':i%2===0?'thread':'pearl',streak:8,x:from.x,y:from.y,
        travel:{from,to,control,flow:favorite?.44:finish.curl,fast:!favorite},vx:0,vy:0,drift:0,
        age:i<2?4:-i*5,life:finish.speed*(skip?245:295)+i*4,size:1.85+Math.random()*.75,opacity:.74*gain,
        alpha:0,tint:favorite?(i%5===0?'pearl':'rose'):i%3===0?'opal':i%3===1?'pearl':'warm'});
    }
    if(kind==='skip')for(let i=-1;i<=1;i++){
      filament({x:x-sign*size*.22,y:y+i*size*.24},{x:x+sign*size*(.98-Math.abs(i)*.22),y:y+i*size*.38},
        opticalInk(color),286*finish.speed,-size*.16+i*size*.08,.31*gain,true,Math.abs(i)*24);
    }
    schedule();
    return true;
  }
  root.ParticleMotes = { materialize,orbit,dismiss,followArtwork,gather,scatterExit,setDetail,setQuality,interact,openSurface,burst, burstAt, sweepAt, ringAt, traceAt, trail, pulse, beginRange, endRange, lyricCue, lyricHandoff, clearLyricHandoff, dissolve, clear, warm, inspect: () => ({ motes: motes.length, paintedMotes, culledMotes, capacity:MAX_MOTES, windowCapacity:WINDOW_MOTES, detail, qualityLevel, pixels:layer?layer.width*layer.height:0, families:motes.reduce((out,m)=>(out[m.family]=(out[m.family]||0)+1,out),{}),kinds:motes.reduce((out,m)=>(out[m.kind]=(out[m.kind]||0)+1,out),{}), rings: rings.length, reactions:rings.map(r=>r.reaction).filter(Boolean), filaments:filaments.length, windowLight:windowLight?.kind||null,grainReady:!!exitGrain&&exitGrain.next===exitGrain.rows,grainPixels:exitGrain?.times.length||0, artworkTrail:!!artworkTrail, range:rangeLight&&{x:rangeLight.x,y:rangeLight.y,angle:rangeLight.angle,speed:rangeLight.speed,extent:rangeLight.extent,kind:rangeLight.kind}, additive, palette }) };
  root.addEventListener('resize', () => { if (layer) resize(); }, { passive: true });
  root.addEventListener('storage',event=>{if(event.key==='ripple-optical-detail'&&DETAIL_SCALE[event.newValue])detail=event.newValue;});
  document.addEventListener('visibilitychange', () => { if (document.hidden) clear(); else queueGrain(); });
  document.addEventListener('ripple:appearance', () => { if (layer) readPalette(); });
})(typeof window === 'undefined' ? globalThis : window);
