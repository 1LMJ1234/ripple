/* Small composited washes for the text surfaces. The scene renderers own their scenery. */
(() => {
  'use strict';
  const width=448,height=280,duration=640;
  const images=new Map();
  let surface, light, base, incoming, sample, requested, shown, changeAt=null;
  let lastFrame=0,reach=0,depth=0,direction=0;

  function setup() {
    surface=document.createElement('div');
    surface.className='lyric-ambience';
    surface.setAttribute('aria-hidden','true');
    light=document.createElement('i');
    light.className='lyric-ambience-light';
    [base,incoming,sample]=Array.from({length:3},()=>document.createElement('canvas'));
    for (const layer of [base,incoming]) {
      layer.width=width;
      layer.height=height;
    }
    sample.width=32;
    sample.height=20;
    surface.append(base,incoming,light);
  }

  function want(src) {
    if (!src || images.has(src)) return;
    const image=new Image();
    const entry={image:null,pending:true};
    images.set(src,entry);
    if (images.size>8) images.delete(images.keys().next().value);
    image.decoding='async';
    if(src.startsWith('stream://catalog/cover/'))image.crossOrigin='anonymous';
    const finish=ready=>{
      entry.image=ready?image:null;
      entry.pending=false;
      const current=state.tracks[state.current];
      if (ready && current && images.get(src)===entry && RecordArt.artwork(current)===src)
        window.DailyLight?.tint(current,THEMES[state.theme]||THEMES.aurora);
      if (requested?.src===src && surface?.isConnected) {
        state.nextRenderAt=0;
        scheduleRenderTick();
      }
    };
    image.onload=()=>image.decode().then(()=>finish(true),()=>finish(false));
    image.onerror=()=>finish(false);
    image.src=src;
  }

  function tint(layer,image,palette,lightTheme) {
    const ctx=layer.getContext('2d');
    const wash=ctx.createLinearGradient(0,height,width,0);
    wash.addColorStop(0,palette.accent2);
    wash.addColorStop(.62,palette.accent);
    wash.addColorStop(1,lightTheme?'#e7d8c8':'#191c2a');
    ctx.fillStyle=wash;
    ctx.fillRect(0,0,width,height);
    if (image) {
      const tile=sample.getContext('2d');
      tile.clearRect(0,0,sample.width,sample.height);
      const scale=Math.max(sample.width/image.naturalWidth,sample.height/image.naturalHeight);
      const w=image.naturalWidth*scale,h=image.naturalHeight*scale;
      tile.drawImage(image,(sample.width-w)/2,(sample.height-h)/2,w,h);
      ctx.save();
      ctx.filter='blur(19px) saturate(0.9)';
      ctx.globalAlpha=.76;
      ctx.drawImage(sample,-50,-44,width+100,height+88);
      ctx.restore();
    }
    ctx.fillStyle=lightTheme?'rgba(246,235,216,.43)':'rgba(10,13,20,.34)';
    ctx.fillRect(0,0,width,height);
  }

  const amountAt=now=>{
    const p=Math.max(0,Math.min(1,(now-changeAt)/duration));
    return p*p*(3-2*p);
  };

  function flatten(now) {
    if (changeAt===null) return;
    const ctx=base.getContext('2d');
    ctx.globalAlpha=amountAt(now);
    ctx.drawImage(incoming,0,0);
    ctx.globalAlpha=1;
    incoming.style.opacity='0';
    changeAt=null;
  }

  // Hold the two small colour planes in place until the old controls have
  // cleared. Reusing the surface for another room supersedes a pending hide.
  let hold;
  function retain(host,mode) {
    if(!surface||surface.parentNode!==host||surface.dataset.mode!==mode)return;
    const token=hold={hide:false};
    return ()=>{
      if(hold!==token)return;
      hold=null;
      if(token.hide)surface.remove();
    };
  }
  function frame(host,mode,src,palette,now,visual) {
    if (!host) {
      if(hold)hold.hide=true;
      else if (surface?.isConnected) surface.remove();
      lastFrame=0;
      return;
    }
    hold=null;
    const {time,arrival,quiet,lightTheme,energy,field,passage}=visual;
    if (!surface) setup();
    if (surface.parentNode!==host) host.prepend(surface);
    if (surface.dataset.mode!==mode) surface.dataset.mode=mode;
    const key=src+'|'+palette.accent+'|'+palette.accent2+'|'+lightTheme;
    if (requested?.key!==key) {
      requested={key,src};
      want(src);
    }
    const art=images.get(src);
    if (shown!==key && (shown===undefined || !art?.pending)) {
      flatten(now);
      const immediate=quiet||shown===undefined;
      tint(immediate?base:incoming,art?.image,palette,lightTheme);
      shown=shown===undefined&&art?.pending?null:key;
      changeAt=immediate?null:now;
      surface.dataset.artwork=art?.image?'cover':'theme';
    }
    if (changeAt!==null) {
      if (quiet || now-changeAt>=duration) flatten(quiet?changeAt+duration:now);
      else incoming.style.opacity=amountAt(now).toFixed(3);
    }
    const phase=quiet?0:Math.max(0,time);
    const attack=quiet||!lastFrame?1:1-Math.exp(-Math.max(0,now-lastFrame)*.0041);
    lastFrame=now;
    const fieldOn=field?.active&&!quiet;
    reach+=((fieldOn?field.width*field.intensity:0)-reach)*attack;
    depth+=((fieldOn?field.depth*field.intensity:0)-depth)*attack;
    direction+=((fieldOn?field.yaw:0)-direction)*attack;
    const rise=quiet?0:passage?.lift||0;
    const x=Math.sin(phase*.085)*(3.2+reach*1.7)+direction*1.56;
    const y=Math.sin(phase*.057)*(2.1+depth*1.75)-rise*1.35;
    surface.style.setProperty('--wash-x',x.toFixed(2)+'%');
    surface.style.setProperty('--wash-y',y.toFixed(2)+'%');
    light.style.opacity=(quiet?.46:.43+Math.max(0,Math.min(1,arrival))*.17+energy*.12+rise*.21).toFixed(3);
  }

  window.LyricBackdrop={frame,retain,artwork:src=>{want(src);return images.get(src)?.image;},animating:()=>Boolean(surface?.isConnected&&changeAt!==null)};
})();
