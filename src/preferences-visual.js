/* Visual settings render the player's own theme and scene data. All clicks,
 * values, keyboard behavior and persistence still belong to the original controls. */
(() => {
  'use strict';
  const panel=document.getElementById('effectPanel');
  const by=id=>document.getElementById(id);
  const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
  const fields={
    constellation:['#a8d5ff','#355989'],sonic:['#fee5ad','#87522e'],chromatic:['#97f6ed','#744486'],
    stars:['#c9e7ff','#324164'],snow:['#fffffb','#496988'],storm:['#a3d4f5','#334357'],
    wind:['#cffddc','#3b6965'],glass:['#acf7ff','#5c7b8b'],firefly:['#e6ff8c','#35542e'],
    sakura:['#ffd6e4','#a55272'],embers:['#ffbe69','#823820'],bubbles:['#c3fffd','#125a6d'],
    comets:['#ddccff','#493c7c'],mist:['#f9e9d8','#a49381'],prisms:['#dac5ff','#453780'],
    moondust:['#f8f8de','#51688b'],haze:['#d1dbff','#525768'],dust:['#fcc989','#8b6045'],
    bio:['#84fff6','#117780'],ions:['#73cdff','#284a92'],lens:['#d4edff','#39445e'],
    titanium:['#c7e0f6','#495666'],none:['#e2e6ee','#485465'],tide_glints:['#c3e9ff','#417381'],
    frost_needles:['#e9feff','#5a8499'],bamboo_leaves:['#cfdf86','#395632'],tidal:['#9ce9e1','#327081'],reeds:['#ffcf8b','#9a663d']
  };
  function sketch(key){
    let shapes='';
    const [c,sky]=fields[key]||fields.stars;
    const line=(d,a=.8,w=1)=>'<path d="'+d+'" stroke="'+c+'" opacity="'+a+'" stroke-width="'+w+'" fill="none" stroke-linecap="round"/>';
    const pt=(x,y,r,a=1,hollow=false)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" opacity="'+a+'" '+(hollow?'fill="none" stroke="'+c+'"':'fill="'+c+'"')+'/>';
    const seed=Object.keys(fields).indexOf(key)+1;
    const offset=(i,n)=>Math.abs(Math.sin(i*25.672+seed*8.81+n)*2663.77)%1;
    switch(key){
      case 'constellation':
        shapes=line('M3 42L27 18 46 38 68 13 88 34 46 38 73 53 101 23',.68)+
          [[27,18],[46,38],[68,13],[88,34],[73,53]].map(([x,y])=>pt(x,y,5,.2)+pt(x,y,1.8)).join('');break;
      case 'sonic':case 'lens':
        shapes=repeat(5,i=>pt(50,30,5+i*7,.95-i*.17,true))+pt(50,30,3)+line(key==='sonic'?'M4 32H18l4-6 4 12 4-21 6 30 6-19 3 4h54':'M8 34L97 23');break;
      case 'wind':case 'tidal':case 'tide_glints':case 'mist':case 'haze':
        shapes=repeat(9,i=>line('M-3 '+(19+i*4)+'Q25 '+(2+i*2)+' 50 '+(28+i*2)+'T108 '+(8+i*5),.16+i*.07,key==='mist'||key==='haze'?4:.9));break;
      case 'chromatic':case 'prisms':
        shapes=repeat(5,i=>'<path d="M'+(i*21+5)+' 43l14-30 6 33Z" fill="hsl('+(165+i*32)+' 90% 75% / .7)"/>');break;
      case 'none':shapes=pt(50,30,14,.8,true)+line('M39 40L61 20');break;
      case 'moondust':shapes=pt(56,26,18,.16)+pt(56,26,14,.84)+pt(61,23,13,.89).replace(c,sky);break;
    }
    if(key!=='none')shapes+=repeat(shapes?12:22,i=>{
      const x=Math.round(4+offset(i,7)*92),y=Math.round(2+offset(i,3)*56),r=offset(i,38),a=.25+.7*r;
      if(key==='comets'||key==='storm'||key==='ions')return line('M'+x+' '+y+(key==='comets'?'l-22 9':'l-5 13'),a*.75,1.45-r)+pt(x,y,r,a);
      if(key==='glass'||key==='bubbles')return pt(x,y,r*4+.9,a,true)+pt(x-r,y-r*1.5,.9,a);
      if(key==='embers'||key==='frost_needles'||key==='titanium')return line('M'+x+' '+y+'l4 -'+(r*9+2),a,2-r);
      if(['sakura','bamboo_leaves','reeds'].includes(key))return '<ellipse rx="'+(2+r*5)+'" ry="'+(key==='sakura'?2.5:1.3)+'" transform="translate('+x+' '+y+') rotate('+(r*120-80)+')" fill="'+c+'" opacity="'+a+'"/>';
      return (key==='firefly'||key==='bio'?pt(x,y,r*7,.14):'')+pt(x,y,shapes?r*1.1:r*2+.4,a);
    });
    return '<svg viewBox="0 0 100 60" preserveAspectRatio="xMidYMid slice" aria-hidden="true">'+shapes+'</svg>';
  }
  // Setting pages can be populated by the scene registry after startup.
  // Build samples once, lazily when the respective page is actually opened.
  const scenePicture=id=>SceneRegistry.byId.get(id)?.preview||'assets/scene-previews/'+id+'.png';
  function source(b){
    const id=b.dataset.ambientPreset;
    if(!id)return;
    const key=id==='recommended'?'aurora':AMBIENT_PRESETS[id]?.scene;
    if(!key||!/^[a-z0-9_-]+$/.test(key))return;
    const i=b.querySelector('i');
    if(i){i.setAttribute('aria-hidden','true');i.textContent='';i.style.backgroundImage='url("'+scenePicture(key)+'")'}
    if(id==='recommended')i?.classList.add('smart-sample');
  }
  const sections={
    '.themes':()=>panel.querySelectorAll('.theme-grid button[data-theme]').forEach(b=>{
      const data=THEMES[b.dataset.theme];
      if(!data)return;
      for(const [token,color] of [['a',data.accent],['b',data.accent2],['c',data.highlight],['sky',data.bg]])
        if(color)b.style.setProperty('--sample-'+token,color);
      b.querySelector('i')?.setAttribute('aria-hidden','true');
    }),
    '.preset-setting':()=>panel.querySelectorAll('#ambientPresets button').forEach(source),
    '.atmosphere-setting':()=>panel.querySelectorAll('.atmosphere-switch button').forEach(b=>{
      const icon=b.querySelector('i'),k=b.dataset.atmosphere;
      if(!icon||icon.hasAttribute('data-sample'))return;
      icon.setAttribute('data-sample',k);icon.setAttribute('aria-hidden','true');
      icon.innerHTML=sketch(k);
      icon.style.setProperty('--field-light',(fields[k]||fields.stars)[1]);
    })
  };
  const wallpaper=by('wallpaper');
  const fileSample=document.createElement('figure');
  fileSample.className='wallpaper-study';
  fileSample.innerHTML='<i aria-hidden="true"></i><figcaption></figcaption>';
  const choose=by('chooseWallpaper');
  choose.closest('.wallpaper-row').before(fileSample);
  function wallpaperStudy(){
    if(!panel.classList.contains('open')||panel.dataset.settingsDestination!=='#chooseWallpaper')return;
    const art=wallpaper.style.backgroundImage;
    const hasImage=art&&art!=='none'&&!wallpaper.matches('.web,.video');
    const layer=fileSample.firstChild;
    layer.style.backgroundImage=hasImage?art:'url("assets/scene-previews/dusk_beacon.png")';
    layer.style.backgroundSize=state.wallpaperFit==='contain'?'contain':'cover';
    layer.style.filter='brightness('+(1-Number(by('wallpaperDim').value)/100)+') blur('+Number(by('wallpaperBlur').value)*.26+'px)';
    fileSample.lastChild.textContent=hasImage?'当前壁纸':'明暗与景深示例';
    for(const id of ['wallpaperDim','wallpaperBlur']){
      const input=by(id);
      let number=input.parentElement.querySelector('output');
      if(!number){number=document.createElement('output');number.htmlFor.add(id);input.after(number)}
      number.textContent=input.value+(id==='wallpaperDim'?'%':' px');
    }
  }
  new MutationObserver(wallpaperStudy).observe(wallpaper,{attributes:true,attributeFilter:['style','class']});
  choose.closest('.setting').addEventListener('input',wallpaperStudy);
  by('wallpaperFit').addEventListener('click',wallpaperStudy);
  const prepared=new Set();
  function paint(){
    const dest=panel.dataset.settingsDestination;
    if(!panel.classList.contains('open')||panel.hasAttribute('data-directory')||panel.dataset.settingsCategory!=='visual')return;
    if(Object.hasOwn(sections,dest)&&!prepared.has(dest)){
      sections[dest]();prepared.add(dest);
    }
    if(dest==='#chooseWallpaper')wallpaperStudy();
    if(['.director-setting','.personal-atmospheres-setting','.experience-settings'].includes(dest)){
      const host=panel.querySelector(dest),id=state.scene;
      if(!host||!/^[a-z0-9_-]+$/.test(id))return;
      let picture=host.querySelector('.current-landscape');
      if(!picture){
        picture=document.createElement('figure');picture.className='current-landscape';
        picture.innerHTML='<figcaption><small></small><strong></strong></figcaption>';
        const row=host.querySelector('.listening-tool,label');
        if(dest==='.experience-settings')row.before(picture);else row.after(picture);
      }
      picture.style.backgroundImage='url("'+scenePicture(id)+'")';
      picture.querySelector('small').textContent=dest==='.experience-settings'?'正在播放':'当前场景';
      picture.querySelector('strong').textContent=dest==='.experience-settings'?(state.tracks[state.current]?.title||'没有正在播放的歌曲'):
        panel.querySelector('.scene-grid [data-scene="'+id+'"] span')?.textContent||'';
    }
  }
  new MutationObserver(paint).observe(panel,{attributes:true,attributeFilter:['data-settings-destination','data-directory','class']});
  new MutationObserver(paint).observe(document.body,{attributes:true,attributeFilter:['data-scene']});
  const title=by('settingsPlayback')?.querySelector('strong');
  if(title)new MutationObserver(()=>{if(panel.dataset.settingsDestination==='.experience-settings')paint()})
    .observe(title,{childList:true});
  paint();
})();