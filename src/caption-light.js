/* The current cue owns this light. Sample the same musical passage and
   pose as the scene's particles, without another analyser or animation clock. */
(() => {
  'use strict';
  const finish = {
    sun_gate:'print',paper_hill:'print',forest_glow:'print',giltwood:'print',murmuration:'print',marquee:'print',
    ferro_tide:'metal',night_radio:'metal',chronograph:'metal',rain_platform:'metal',
    sleeve_exhibit:'print', sand_garden:'print', reeds:'print', bamboo_dawn:'print',
    silk:'print', dusk_beacon:'print',
    metal_tide:'metal', orrery:'metal', argent:'metal', cyber:'metal',
    magnetar:'metal', shockwave:'metal'
  };
  let light;
  function clear() {
    if (!light) return;
    const {node}=light;
    delete node.dataset.relief;
    for (const name of ['--relief-tint','--relief-open','--relief-pan','--relief-direction','--relief-key','--relief-side']) node.style.removeProperty(name);
    light=null;
  }
  function frame(node,pose,music,time,revision) {
    const {id,lift,low,high,strength}=pose;
    const opening=Math.min(1,.75*lift+strength*(.16*Math.max(0,low)+.14*(music.swell||0)+.12*(music.story?.encore||0)));
    const turn=Math.max(-1,Math.min(1,.66*high-.36*low+.36*lift));
    if (light?.node!==node || light.id!==id || light.revision!==revision) {
      clear();
      node.dataset.relief=finish[id]||'glass';
      node.style.setProperty('--relief-tint',SceneVerseScore.profiles[id][3]);
      const rig=window.SceneMaterials?.rig?.(id);
      if(rig){
        node.style.setProperty('--relief-direction',rig.angle+'deg');
        node.style.setProperty('--relief-key',rig.key);
        node.style.setProperty('--relief-side',(.5-rig.x).toFixed(3));
      }
      light={node,id,revision,last:-Infinity};
    }
    const dt=time-light.last;
    // Leave the light still on pause. Never interpolate across a seek.
    if (dt>=0 && dt<.048) return;
    if (dt<0 || dt>.45) {
      light.open=opening;
      light.pan=turn;
    } else {
      light.open+=(opening-light.open)*(1-Math.exp(-dt/(opening>light.open ? .18 : .65)));
      light.pan+=(turn-light.pan)*(1-Math.exp(-dt/.38));
    }
    light.last=time;
    const level=Math.round(light.open*36),pan=Math.round(light.pan*18);
    if (level!==light.level) {
      node.style.setProperty('--relief-open',(level/36).toFixed(3));
      light.level=level;
    }
    if (pan!==light.side) {
      node.style.setProperty('--relief-pan',(pan/18).toFixed(3));
      light.side=pan;
    }
  }
  window.CaptionLight={frame,clear};
})();
