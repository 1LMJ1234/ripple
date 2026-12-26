/* Detached controls and the mobile page share rendering presets. Never put
 * desktop font names, file paths or arbitrary CSS into the network payload. */
(() => {
  'use strict';
  const oneOf=(value,allowed,fallback)=>allowed.includes(value)?value:fallback;
  function preset(data,coverShared=false){
    const fraction=Number(data.surfaceStrength??(data.matStrength==null?1:Number(data.matStrength)/100));
    const style={
      resolvedTheme:oneOf(data.resolvedTheme,['dark','light'],'light'),
      design:oneOf(data.design,['album','glass'],'glass'),
      finish:oneOf(data.finish,['silk','clear','metal','paper'],'silk'),
      material:oneOf(data.material,['frosted','liquid'],'default'),
      surfaceStrength:Number.isFinite(fraction)?Math.min(1.5,Math.max(.3,fraction)):1,
      titleMode:oneOf(data.titleMode,['song','plain','book'],'auto'),
      accentMode:oneOf(data.accentMode,['fixed','art'],'art'),
      fontKind:oneOf(data.fontKind,['serif','sans-serif','monospace','cursive'],'auto')
    };
    if(style.accentMode==='fixed'&&typeof data.fixedColor==='string'&&/^#[0-9a-f]{6}$/i.test(data.fixedColor))style.fixedColor=data.fixedColor;
    if(coverShared&&style.accentMode==='art'&&typeof data.tint==='string'&&/^rgb\(\d{1,3} \d{1,3} \d{1,3}\)$/.test(data.tint))style.tint=data.tint;
    return style;
  }
  if(typeof module!=='undefined'&&module.exports){module.exports={preset};return;}
  const fonts={'sans-serif':'var(--finish-sans)',serif:'var(--finish-serif)',cursive:'KaiTi,STKaiti,cursive',monospace:'ui-monospace,monospace'};
  const {body,documentElement:root}=document;
  const remote=body.dataset.companion==='remote';
  let last='';
  function apply(data={}){
    const style=preset(data,true);
    const {resolvedTheme,material,surfaceStrength,design,finish,titleMode,accentMode,fontKind}=style;
    const font=(!remote&&data.uiFont)||fonts[fontKind]||'';
    const tint=(!remote&&data.tint)||style.tint||'';
    const fixed=(!remote&&data.fixedInk)||(style.fixedColor?'color-mix(in srgb,'+style.fixedColor+' 56%,'+(resolvedTheme==='dark'?'white':'black')+')':'');
    const key=JSON.stringify([style,font,tint,fixed]);
    if(key===last)return;
    last=key;
    root.dataset.theme=resolvedTheme;
    Object.assign(body.dataset,{design,finish,material,titleMode,accent:accentMode});
    root.style.setProperty('--surface-strength',String(surfaceStrength));
    body.style.setProperty('--album-key',tint);
    body.style.setProperty('--fixed-ink',fixed);
    body.style.setProperty('--finish-font',font);
  }
  window.CompanionFinish={apply};
  apply({resolvedTheme:matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'});
})();
