(() => {
  'use strict';
  const C=SoundLabCore;
  let prefs=C.normalize(),graph=null,dialog,ready=false,opened=false,frame=0,last=0,paints=0,returnFocus,auditionTimer=0,saveTimer=0,writes=0,previous=null,lastEdit=0,compared=false;
  try{prefs=C.normalize(JSON.parse(localStorage.getItem('ripple-sound-lab')||'{}'));}catch{}
  const $l=s=>dialog.querySelector(s),buffers=C.positions.map(()=>new Float32Array(256));
  const units={yaw:'°',balance:'%',detail:'%',intensity:'%',depth:'%',width:'%',center:'%',sub:'%',ambience:'%',spread:'%',bass:'%',clarity:'%',warmth:'%',night:'%',vocalReduce:'%',vocalFocus:'%'};
  const slider=(key,label,help='',min=0,max=100)=>`<label class="sound-slider"><span>${label}</span><output data-sound-out="${key}"></output><input aria-label="${label}" type="range" min="${min}" max="${max}" data-sound="${key}">${help?`<small>${help}</small>`:''}</label>`;
  function attach(input,output){if(graph)return;graph=C.create(state.audioContext);input.connect(graph.input);graph.output.connect(output);graph.configure(prefs);}
  function flush(){clearTimeout(saveTimer);saveTimer=0;try{localStorage.setItem('ripple-sound-lab',JSON.stringify(prefs));writes++;}catch{window.SoundMemoryUI?.notice('调音已生效，但本地保存失败，请检查可用空间。');}}
  function set(change,remember=true){if(remember){const now=performance.now();if(!previous||now-lastEdit>450||compared)previous=C.normalize(prefs);lastEdit=now;compared=false;}prefs=C.normalize({...prefs,...change});clearTimeout(saveTimer);saveTimer=setTimeout(flush,120);graph?.configure(prefs);if(!prefs.enabled||!prefs.surround||prefs.intensity===0)stopAudition();sync();animate();}
  function compare(){if(!previous)return;const next=C.normalize(prefs);set(previous,false);previous=next;compared=!compared;sync();}
  function stopAudition(){clearTimeout(auditionTimer);auditionTimer=0;graph?.stopAudition();if(ready)$l('#soundAuditionStatus').textContent=prefs.enabled&&prefs.surround&&prefs.intensity>0?'点按声道可听到短促测试音；不会暂停或替换歌曲。':'开启环绕后可逐声道试听。';}
  function applyPreset(id){const p=C.preset(id);if(p)set({enabled:true,...p});}
  function sync(){
    if(!ready)return;
    const comparison=$l('#soundCompare');if(comparison){comparison.disabled=!previous;comparison.textContent=compared?'返回调整后':'对比上一版';comparison.setAttribute('aria-pressed',String(compared));}
    $l('#soundLabToggle').textContent=prefs.enabled?'旁路对比':'启用调音';$l('#soundLabToggle').setAttribute('aria-pressed',String(prefs.enabled));
    for(const e of dialog.querySelectorAll('[data-sound]')){const key=e.dataset.sound;if(e.type==='checkbox')e.checked=prefs[key];else e.value=prefs[key];}
    for(const e of dialog.querySelectorAll('[data-sound-out]'))e.textContent=prefs[e.dataset.soundOut]+(units[e.dataset.soundOut]||'');
    for(const e of dialog.querySelectorAll('[data-ear]'))e.value=prefs[e.dataset.ear][Number(e.dataset.band)];
    for(const e of dialog.querySelectorAll('[data-ear-out]'))e.textContent=prefs[e.dataset.earOut][Number(e.dataset.band)]+' dB';
    for(const e of dialog.querySelectorAll('[data-sound-preset]')){const p=C.preset(e.dataset.soundPreset);e.setAttribute('aria-pressed',String(C.effectKeys.every(k=>p[k]===prefs[k])));}
    $l('#soundGraphNote').textContent=prefs.enabled?(prefs.surround?'5.1 虚拟扬声器 · HRTF 耳机声场':'立体声调音 · 环绕未开启'):'实验室旁路 · 保留其他已启用的音效与均衡器';
    $l('#soundSurroundControls').disabled=!prefs.surround;
    $l('#soundLegacy').hidden=state.audioFx==='off';
    $l('#soundLegacyText').textContent='正在叠加音色：'+(AUDIO_FX_DEFS[state.audioFx]||'其他音效');
    const a=state.audioContext;$l('#soundDeviceInfo').textContent=a?`处理采样率 ${a.sampleRate} Hz · 输出延迟 ${Number.isFinite(a.outputLatency)&&a.outputLatency>0?Math.round(a.outputLatency*1000)+' ms':'设备未提供'}`:'开始播放后显示设备信息';
    C.geometry(prefs).forEach((p,i)=>{$l('[data-sound-meter="'+i+'"]').setAttribute('transform',`translate(${300+p.x*180} ${155+p.z*112})`);});
    $l('#soundListenerHeading').setAttribute('transform',`rotate(${prefs.yaw} 300 155)`);
    const active=prefs.enabled&&prefs.surround&&prefs.intensity>0;
    for(const e of dialog.querySelectorAll('[data-sound-audition]'))e.disabled=!active;
    if(!active)for(const e of dialog.querySelectorAll('[data-sound-meter]')){e.querySelector('circle').style.opacity='.3';e.querySelector('circle').setAttribute('r','9');e.querySelector('[data-sound-value]').textContent='0%';}
    if(!auditionTimer)$l('#soundAuditionStatus').textContent=active?'点按声道可听到短促测试音；不会暂停或替换歌曲。':'开启环绕后可逐声道试听。';
  }
  function animate(now=0){
    cancelAnimationFrame(frame);frame=0;
    if(!opened||document.hidden||!prefs.enabled||!prefs.surround||prefs.intensity===0||(audio.paused&&!graph?.inspect().audition)||$l('[data-sound-page="field"]').hidden)return;
    if(now-last>33){last=now;(graph?.meters()||[]).forEach((meter,i)=>{meter.getFloatTimeDomainData(buffers[i]);let energy=0;for(const v of buffers[i])energy+=v*v;const level=Math.min(1,Math.sqrt(energy/256)*5),n=$l('[data-sound-meter="'+i+'"]');n.querySelector('circle').style.opacity=String(.3+.7*level);n.querySelector('circle').setAttribute('r',String(9+level*13));$l('[data-sound-value="'+i+'"]').textContent=Math.round(level*100)+'%';});paints++;}
    frame=requestAnimationFrame(animate);
  }
  let deviceRevision=0,deviceTimer=0;
  async function devices(){
    const ticket=++deviceRevision,s=$l('#soundOutput'),value=typeof state.audioContext?.sinkId==='string'?state.audioContext.sinkId:'';
    try{
      const list=await navigator.mediaDevices.enumerateDevices();if(ticket!==deviceRevision)return;
      s.replaceChildren(new Option('跟随系统默认',''));
      for(const d of list)if(d.kind==='audiooutput'&&d.deviceId&&d.deviceId!=='default')s.append(new Option((d.label||'音频输出 '+s.options.length)+(d.deviceId===value?' · 当前输出':''),d.deviceId));
      const missing=value&&![...s.options].some(option=>option.value===value);
      if(missing){const option=new Option('当前设备暂不可用',value);option.disabled=true;s.append(option);}
      s.value=value;s.disabled=!state.audioContext?.setSinkId;
      $l('#soundOutputNote').textContent=missing?'当前设备已断开或访问权限变化，请选择可用输出。':s.disabled?'此设备暂不支持应用内切换，可在系统声音设置中选择。':'跟随系统默认，或选择已允许访问的设备。';
    }catch{if(ticket===deviceRevision)$l('#soundOutputNote').textContent='无法枚举设备，保留当前输出；可在系统声音设置中选择。';}
  }
  function deviceChanged(){
    clearTimeout(deviceTimer);deviceTimer=setTimeout(()=>{deviceTimer=0;if(opened)void devices();if(state.audioContext)toast('音频设备已变化，可在声音实验室检查输出');},180);
  }
  async function changeOutput(){try{await state.audioContext.setSinkId($l('#soundOutput').value);$l('#soundOutputNote').textContent='输出设备已切换';}catch{$l('#soundOutputNote').textContent='切换未完成，保留原输出';await devices();}sync();}
  function tab(name){const changed=$l('[data-sound-tab][aria-selected="true"]')?.dataset.soundTab!==name;for(const b of dialog.querySelectorAll('[data-sound-tab]')){const active=b.dataset.soundTab===name;b.setAttribute('aria-selected',String(active));b.tabIndex=active?0:-1;}for(const p of dialog.querySelectorAll('[data-sound-page]'))p.hidden=p.dataset.soundPage!==name;if(changed)$l('.sound-lab-body > main').scrollTop=0;stopAudition();animate();}
  async function open(){init();if(opened)return;CreativeStudio.close();closePanel();ListeningStudio.closeMenu();closePlayQueue();ensureAudioAnalysis();returnFocus=document.activeElement;opened=true;dialog.showModal();sync();void devices();animate();}
  function close(){if(!opened)return;opened=false;if(saveTimer)flush();cancelAnimationFrame(frame);frame=0;stopAudition();dialog.close();returnFocus?.isConnected&&returnFocus.focus({preventScroll:true});}
  function init(){
    if(ready)return;ready=true;dialog=document.createElement('dialog');dialog.id='soundLab';dialog.setAttribute('aria-labelledby','soundLabTitle');
    dialog.innerHTML=`<header><div><small>RIPPLE SOUND LAB</small><h2 id="soundLabTitle">声音实验室</h2></div><button id="soundLabToggle" type="button">启用调音</button><button id="soundLabClose" aria-label="关闭声音实验室" type="button">×</button></header>
    <div class="sound-lab-body"><nav role="tablist" aria-label="声音实验室分类"><button role="tab" aria-controls="soundFieldPage" data-sound-tab="field" aria-selected="true">声场与环绕</button><button role="tab" aria-controls="soundEffectsPage" data-sound-tab="effects" tabindex="-1">声效与预设</button><button role="tab" aria-controls="soundPersonalPage" data-sound-tab="personal" tabindex="-1">设备与个人听感</button><p>为耳机展开空间<br>为音乐保留细节</p></nav><main>
    <section role="tabpanel" id="soundFieldPage" data-sound-page="field"><div class="sound-page-heading"><div><small>SPATIAL LISTENING</small><h3>让声音围绕你</h3></div><label class="sound-check"><input type="checkbox" data-sound="surround">5.1 虚拟环绕</label></div><p id="soundGraphNote"></p>
    <svg class="sound-field" viewBox="0 0 600 310" role="img" aria-label="虚拟扬声器声道能量图"><ellipse cx="300" cy="155" rx="180" ry="112"/><ellipse cx="300" cy="155" rx="108" ry="67"/><path d="M300 20V290M105 155H495"/><circle class="sound-listener" cx="300" cy="155" r="23"/><path id="soundListenerHeading" d="M290 147L300 134L310 147"/>${C.positions.map((p,i)=>`<g data-sound-meter="${i}"><circle r="9"/><text y="-25">${p.label}</text><text data-sound-value="${i}" y="30">0%</text></g>`).join('')}</svg>
    <div class="sound-auditions" aria-label="虚拟扬声器试听">${C.positions.map((p,i)=>`<button type="button" data-sound-audition="${i}" aria-label="试听${p.label}虚拟声道">${p.id}<span>${p.label}</span></button>`).join('')}</div><p id="soundAuditionStatus" class="sound-help" role="status">点按声道可听到短促测试音；不会暂停或替换歌曲。</p>
    <fieldset id="soundSurroundControls" class="sound-control-grid"><legend>空间微调</legend>${slider('intensity','环绕混合','0 为立体声，100 为全环绕')}${slider('width','扬声器开角')}${slider('depth','后方包围感')}${slider('center','中置聚焦')}${slider('sub','LFE 低频量')}${slider('yaw','聆听朝向','手动转向，不使用头部追踪',-90,90)}</fieldset><p class="sound-help">立体声矩阵映射为五个虚拟扬声器与低频，最终输出双声道。图中为虚拟声道能量，不是乐器的真实位置。建议佩戴耳机。</p></section>
    <section role="tabpanel" id="soundEffectsPage" data-sound-page="effects" hidden><small>DESIGNED FOR YOUR MUSIC</small><h3>一种心情，一种声音</h3><p>先选择听感，再微调。预设保留输出设备、左右耳调音与系统音量。</p><div class="sound-presets">${Object.entries(C.presets).map(([id,p],i)=>`<button type="button" data-sound-preset="${id}" aria-pressed="false"><span class="sound-preset-number">0${i+1}</span><strong>${p.label}</strong><span>${p.description}</span></button>`).join('')}</div>
    <div class="sound-control-grid sound-effects">${slider('vocalReduce','人声减弱','卡拉OK：抑制中置人声，突出伴奏（立体声内容）')}${slider('vocalFocus','人声突出','增强中置人声的清晰度与距离感')}${slider('ambience','空间反射','四路短延迟与高频衰减')}${slider('clarity','清晰度','轻推人声与高频细节')}${slider('bass','低频厚度','低频搁架增益，自动留出余量')}${slider('warmth','温润音色','柔化高频，补充低中频')}${slider('spread','立体声展开','Mid / Side 展宽，保留中央声像')}${slider('night','夜间动态','压缩强弱起伏，收敛低频')}</div><button id="soundEffectsReset" type="button">恢复声场与声效默认</button><p class="sound-help">旁路只关闭实验室处理。自动预留增益余量，切换时响度可能变化。</p></section>
    <section role="tabpanel" id="soundPersonalPage" data-sound-page="personal" hidden><small>YOUR DEVICE, YOUR SOUND</small><h3>为你的听感调整</h3><label>输出设备<select id="soundOutput"><option value="">跟随系统默认</option></select></label><p class="sound-help" id="soundOutputNote"></p><button id="soundOutputRefresh" type="button">刷新设备</button><p id="soundDeviceInfo" class="sound-help"></p><label>设备调音<select data-sound="device"><option value="neutral">中性直通</option><option value="headphones">耳机 · 柔和高频</option><option value="speakers">桌面音箱</option><option value="laptop">笔记本扬声器 · 收敛低频</option><option value="bluetooth">蓝牙设备 · 轻度清晰</option></select></label>${slider('detail','细节亮度')}${slider('balance','左右平衡','负值偏左，正值偏右',-100,100)}<label class="sound-check"><input type="checkbox" data-sound="mono">单声道聆听</label><details><summary>左右耳独立六段调音</summary><p class="sound-help">按自己的舒适度调整；这是听感偏好，不是听力检查或助听补偿。增益上限 ±6 dB，并自动留出处理余量。</p>${['left','right'].map(ear=>`<div class="sound-ear"><h4>${ear==='left'?'左耳':'右耳'}</h4>${C.bands.map((f,i)=>`<label>${f>=1000?f/1000+'k':f} Hz <output data-ear-out="${ear}" data-band="${i}">0 dB</output><input aria-label="${ear==='left'?'左耳':'右耳'} ${f} Hz" type="range" min="-6" max="6" step=".5" data-ear="${ear}" data-band="${i}"></label>`).join('')}</div>`).join('')}<button id="soundPersonalReset" type="button">恢复个人调音默认</button></details></section>
    <aside id="soundLegacy" class="sound-legacy" hidden><span id="soundLegacyText"></span><button id="soundLegacyOff" type="button">关闭叠加音色</button></aside></main></div>`;
    document.body.append(dialog);
    const section=document.createElement('section');section.className='setting sound-lab-setting';section.innerHTML='<label>声音实验室</label><p class="setting-help">5.1 耳机虚拟环绕、空间反射、音色与夜间动态、卡拉OK 人声减弱，以及设备和左右耳调音。</p><button id="soundLabOpen" type="button" class="secondary-button sound-lab-entry">打开声音实验室 ›</button>';document.querySelector('#audioFxSwitch').parentElement.before(section);section.querySelector('button').onclick=open;
    const command=document.createElement('button');command.dataset.command='sound-lab';command.dataset.keywords='声音 环绕 5.1 设备 听感 低音 夜间 立体声 空间 卡拉OK 人声';command.innerHTML='<i>◎</i><span><strong>声音实验室</strong><small>虚拟环绕、声效预设与个人调音</small></span>';document.querySelector('#commandList').append(command);
    $l('#soundLabClose').onclick=close;dialog.addEventListener('cancel',e=>{e.preventDefault();close();});$l('#soundLabToggle').onclick=()=>set({enabled:!prefs.enabled});
    dialog.addEventListener('click',e=>{
      const tabButton=e.target.closest('[data-sound-tab]');if(tabButton)tab(tabButton.dataset.soundTab);
      const preset=e.target.closest('[data-sound-preset]');if(preset)applyPreset(preset.dataset.soundPreset);
      const speaker=e.target.closest('[data-sound-audition]');if(speaker){void (async()=>{try{await state.audioContext.resume();if(opened&&prefs.enabled&&prefs.surround&&!$l('[data-sound-page="field"]').hidden&&graph?.audition(Number(speaker.dataset.soundAudition))){clearTimeout(auditionTimer);$l('#soundAuditionStatus').textContent='试听 '+C.positions[Number(speaker.dataset.soundAudition)].label+' · 0.6 秒';auditionTimer=setTimeout(()=>{auditionTimer=0;if(ready)$l('#soundAuditionStatus').textContent='试听结束 · 可选择其他声道';},650);animate();}}catch{$l('#soundAuditionStatus').textContent='设备暂不可用，请重试';}})();}
    });
    dialog.addEventListener('input',e=>{const t=e.target;if(t.dataset.sound)set({enabled:true,[t.dataset.sound]:t.type==='checkbox'?t.checked:t.type==='range'?Number(t.value):t.value});if(t.dataset.ear){const values=[...prefs[t.dataset.ear]];values[Number(t.dataset.band)]=Number(t.value);set({enabled:true,[t.dataset.ear]:values});}});
    $l('#soundOutput').onchange=changeOutput;$l('#soundOutputRefresh').onclick=devices;
    $l('#soundPersonalReset').onclick=()=>set({left:C.defaults.left,right:C.defaults.right,balance:0,detail:0,mono:false});
    $l('#soundEffectsReset').onclick=()=>set(Object.fromEntries(C.effectKeys.map(k=>[k,C.defaults[k]])));
    $l('#soundLegacyOff').onclick=()=>{setAudioFx('off');sync();};
    audio.addEventListener('play',animate);audio.addEventListener('pause',animate);document.addEventListener('visibilitychange',()=>{if(document.hidden)stopAudition();animate();});
    window.addEventListener('keydown',e=>{
      if(!opened)return;
      if(e.key==='Escape'){e.preventDefault();close();}
      else if(e.key==='Tab')trapOverlayFocus(e,dialog);
      else if(e.target.matches('[data-sound-tab]')&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key)){
        e.preventDefault();const buttons=[...dialog.querySelectorAll('[data-sound-tab]')],at=buttons.indexOf(e.target),i=e.key==='Home'?0:e.key==='End'?buttons.length-1:(at+(['ArrowLeft','ArrowUp'].includes(e.key)?-1:1)+buttons.length)%buttons.length;
        tab(buttons[i].dataset.soundTab);buttons[i].focus();
      }
      e.stopImmediatePropagation();
    },true);
    window.SoundMemoryUI.init(dialog);
    navigator.mediaDevices?.addEventListener('devicechange',deviceChanged);
    window.addEventListener('pagehide',()=>{clearTimeout(deviceTimer);deviceRevision++;if(saveTimer)flush();});
    sync();tab('field');
  }
  window.SoundLab={init,open,close,attach,set,applyPreset,compare,flush,inspect:()=>({opened,prefs:C.normalize(prefs),graph:graph?.inspect(),frame,paints,writes,pendingSave:!!saveTimer,hasPrevious:!!previous})};
})();
