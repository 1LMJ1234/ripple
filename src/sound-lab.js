(() => {
  'use strict';
  const C=SoundLabCore;
  let prefs=C.normalize(),graph=null,dialog,ready=false,opened=false,frame=0,last=0,paints=0,returnFocus,auditionTimer=0,saveTimer=0,writes=0;
  let previous=null,compared=false,edit=null,rangeGesture=null;
  try{prefs=C.normalize(JSON.parse(localStorage.getItem('ripple-sound-lab')||'{}'));}catch{}
  const $l=s=>dialog.querySelector(s),buffers=C.positions.map(()=>new Float32Array(256));
  // The order in the gallery is independent of the IDs kept in profiles.
  const collections=[
    ['voice','人声',['velvet','deep','vocal','speech']],
    ['beat','节奏',['club','garage','electronic','ocean','liveBand']],
    ['instruments','器乐',['blue','strings','acoustic','unplugged','chamber','piano']],
    ['space','空间',['surroundSeat','vault','cinema','studio','hall','air','open']],
    ['quiet','舒缓',['tape','calm','night','radio']]
  ];
  const catalogue=collections.flatMap(([, ,ids])=>ids);
  const featured=['surroundSeat','ocean','piano','liveBand','chamber','radio'];
  const order=[...featured,...catalogue.filter(id=>!featured.includes(id))];
  // The dialog is mounted once. Its controls and preset recipes
  // are stable while dragging, even as the audio graph receives every input.
  let controls,lastWidth,geometry;
  function label(node,text){if(node.textContent!==text)node.textContent=text;}
  function prop(node,name,value){if(node[name]!==value)node[name]=value;}
  function attr(node,name,value){if(node.getAttribute(name)!==String(value))node.setAttribute(name,String(value));}
  const painted=new WeakMap();
  function range(node,value){
    prop(node,'value',String(value));
    if(painted.get(node)===value)return;
    painted.set(node,value);
    const lo=Number(node.min),hi=Number(node.max),position=100*(Number(node.value)-lo)/(hi-lo);
    const zero=lo<0?100*(-lo)/(hi-lo):0;
    node.style.setProperty('--lab-from',Math.min(position,zero)+'%');
    node.style.setProperty('--lab-to',Math.max(position,zero)+'%');
  }
  function indexControls(){
    const all=selector=>Array.from(dialog.querySelectorAll(selector));
    return {
      fields:all('[data-sound]'),outputs:all('[data-sound-out]'),
      ears:all('[data-ear]'),earOutputs:all('[data-ear-out]'),
      presets:all('[data-sound-preset]').map(button=>({button,recipe:C.preset(button.dataset.soundPreset)})),
      filters:all('[data-preset-filter]'),rooms:all('[data-room]'),tunes:all('[data-tune]'),auditions:all('[data-sound-audition]'),
      meters:C.positions.map((_,i)=>{
        const meter=$l('[data-sound-meter="'+i+'"]');
        return {meter,circle:meter.querySelector('circle'),value:meter.querySelector('[data-sound-value]')};
      })
    };
  }
  const units={envelope:'%',crossfeed:'%',softness:'%',yaw:'°',balance:'%',detail:'%',intensity:'%',depth:'%',width:'%',center:'%',sub:'%',ambience:'%',diffusion:'%',spread:'%',bass:'%',clarity:'%',warmth:'%',night:'%',vocalReduce:'%',vocalFocus:'%'};
  let visual=Object.freeze({active:false,width:0,depth:0,yaw:0,diffusion:0});
  const slider=(key,label,help='',min=0,max=100)=>`<label class="sound-slider"><span>${label}</span><output data-sound-out="${key}"></output><input aria-label="${label}" type="range" min="${min}" max="${max}" data-sound="${key}">${help?`<small>${help}</small>`:''}</label>`;
  let savedOutputs={},remainingDb=0,stage=null,picker=null,layers=null;
  const outputKey='ripple-sound-per-device-v1';
  try {
    const data=JSON.parse(localStorage.getItem(outputKey)||'{}');
    for (const device of Object.keys(C.devices)) {
      if (data?.[device]?.device===device) savedOutputs[device]=C.normalize(data[device]);
    }
  } catch {}
  const speakerName={neutral:'中性',headphones:'耳机',speakers:'音箱',laptop:'笔记本',bluetooth:'蓝牙耳机'};
  // Preview never touches the user's EQ, device profiles or undo history.
  let roomPreview=null,returnTo=null,calibrationPreview=null,graphContext=null;
  const suspendsEcho=()=>roomPreview?['bath','dream'].includes(state.audioFx):C.route(calibrationPreview||prefs,state.audioFx).exclusive;
  function trialPrefs(id){
    const dry=id==='dry';
    if(!dry&&!C.rooms[id])return null;
    const base=prefs.enabled?prefs:{...C.defaults,device:prefs.device};
    return C.normalize({...base,enabled:true,surround:!dry,...(dry?{ambience:0,spread:0}:C.rooms[id].field)});
  }
  function changePreview(value){
    const before=suspendsEcho();
    roomPreview=value;
    if(before!==suspendsEcho()&&state.audioContext)rebuildAudioFx();
    else refresh();
  }
  function previewRoom(id){
    layers?.cancel();
    const p=trialPrefs(id);
    if(!p||prefs.mono)return false;
    changePreview(p);return true;
  }
  function cancelRoom(){layers?.cancel();if(roomPreview)changePreview(null);}
  function applyRoom(){
    const p=roomPreview;if(!p||layers?.draft())return;
    cancelRoom();
    if(p.surround)chooseRoom(C.roomFor(p));
    else set({surround:false,ambience:0,spread:0});
  }
  function actualOutputLabel(){
    const context=state.audioContext;
    if(!context?.sinkId)return '跟随系统默认';
    return outputs.find(d=>d.deviceId===context.sinkId)?.label||'当前输出设备';
  }
  function refresh(){
    const playing=roomPreview||C.route(prefs,state.audioFx).prefs;
    const effective=calibrationPreview?C.route(calibrationPreview,state.audioFx).prefs:playing;
    window.RoomAudio?.configure(playing);
    const field=C.plan(effective), original=layers?.mode()==='original';
    // A read-only view for the visualizer. No renderer can change EQ through it.
    visual=Object.freeze({active:!original&&field.spatial,width:field.width,depth:field.depth,
      yaw:field.yaw/90,diffusion:field.diffusion,intensity:effective.intensity/100});
    if(graph){
      const upstream=C.eqFilters(state.eqGains);
      for(const node of state.fxNodes||[]){
        if(['lowshelf','highshelf','peaking'].includes(node.type))
          upstream.push([node.type,node.frequency.value,node.gain.value,node.Q.value]);
      }
      graph.configure(effective,upstream);
      remainingDb=graph.inspect().remainingDb;
    }
    sync();
  }
  function attach(input,output){
    if(graph&&graphContext===state.audioContext)return;
    if(graph){stopAudition();graph.dispose();}
    graphContext=state.audioContext;
    graph=C.create(graphContext);
    input.connect(graph.input);graph.output.connect(output);
    refresh();
  }
  function flush(){
    clearTimeout(saveTimer);saveTimer=0;
    try{
      savedOutputs[prefs.device]=C.normalize(prefs);
      localStorage.setItem('ripple-sound-lab',JSON.stringify(prefs));
      localStorage.setItem(outputKey,JSON.stringify(savedOutputs));writes++;
    }catch{window.SoundMemoryUI?.notice('调音已生效，但本地保存失败，请检查可用空间。');}
  }
  function set(change,remember=true,gesture=null){
    window.BlindListening?.stop();cancelRoom();
    const suspended=suspendsEcho(), lastBudget=remainingDb;
    const next=C.normalize({...prefs,...change});
    if(remember){
      // One snapshot per action, including a whole drag or a held arrow key.
      const changed=Object.keys(change).some(k=>Array.isArray(next[k])
        ? next[k].some((value,i)=>value!==prefs[k][i]) : next[k]!==prefs[k]);
      if(!changed)return;
      if(!gesture||gesture!==edit?.gesture){
        edit=gesture?{gesture,previous,compared}:null;
        previous=prefs;
      }
      compared=false;
    }else{
      if(gesture){
        // A cancelled field drag also restores the comparison it interrupted.
        if(gesture!==edit?.gesture)return;
        previous=edit.previous;compared=edit.compared;
      }
      edit=null;
    }
    if(next.device!==prefs.device)savedOutputs[prefs.device]=C.normalize(prefs);
    prefs=next;
    clearTimeout(saveTimer);saveTimer=setTimeout(flush,120);
    if(suspended!==suspendsEcho() && state.audioContext)rebuildAudioFx();
    else refresh();
    if(Math.abs(lastBudget-remainingDb)>.005)state.playbackEngine?.applyLoudness();
    if(!prefs.enabled||!prefs.surround||prefs.intensity===0||prefs.mono)stopAudition();
    animate();
  }
  function deviceProfile(device,field=false){
    const saved=savedOutputs[device];
    if(saved)return C.normalize(saved);
    const fresh={...prefs,...C.separationDefaults,device,left:C.defaults.left,right:C.defaults.right,yaw:0,balance:0,detail:0,mono:false,crossfeed:C.defaults.crossfeed};
    if(field)fresh.surround=true;
    return C.normalize(fresh);
  }
  function calibrationDevice(device){
    if(device===prefs.device||!['speakers','laptop'].includes(device))return null;
    const profile=deviceProfile(device);
    return {prefs:profile,effective:()=>C.route(profile,state.audioFx).prefs,
      monitor(on){
        const next=on?profile:null;
        if(next===calibrationPreview)return;
        const before=suspendsEcho();calibrationPreview=next;
        if(before!==suspendsEcho()&&state.audioContext)rebuildAudioFx();
        else refresh();
      },
      commit(){
        calibrationPreview=null;
        set(profile);
      }};
  }
  function chooseDevice(device, field=false){
    if(!Object.hasOwn(C.devices,device))return;
    if(device===prefs.device){if(field)set({enabled:true,surround:true});return;}
    if(auditionTimer)stopAudition();
    set({...deviceProfile(device,field),enabled:true});
    window.SoundMemoryUI?.notice('');
  }
  function connectMonitor(){
    const enabled=opened&&!document.hidden&&!$l('#soundFieldPage').hidden;
    state.peakGuard?.monitor(enabled);
    if(enabled)syncSignal();
  }
  function syncSignal(){
    if(!ready)return;
    const details=graph?.inspect(),guard=state.peakGuard?.inspect();
    const status=!guard?'待播放':guard.mode==='linked'?'双声道联动限幅':'柔性峰值保护';
    const sr=state.audioContext?.sampleRate;
    const value=sr ? (sr/1000)+' kHz' : '待播放';
    label($l('#soundSignalRate'),value);
    label($l('#soundSignalGuard'),status+(guard?.reduction>.1?'  −'+guard.reduction.toFixed(1)+' dB':''));
    const monitor=layers?.mode();
    const listen=monitor && window.RoomAudio?.monitorState();
    const base=monitor==='original'?0:(details?.trimDb||0);
    const attenuation=listen && (listen.dry?listen.rawLevel:listen.treatedLevel);
    const trim=base-20*Math.log10(attenuation||1);
    label($l('#soundSignalGain'),trim<.05?'0.0 dB':'−'+trim.toFixed(1)+' dB');
    label($l('#soundSignalProfile'),monitor==='original'?'原声':speakerName[prefs.device]);
  }
  function compare(){if(!previous)return;const next=C.normalize(prefs);set(previous,false);previous=next;compared=!compared;sync();}
  function stopAudition(){clearTimeout(auditionTimer);auditionTimer=0;stage?.clearPulse();graph?.stopAudition();if(ready)$l('#soundAuditionStatus').textContent=prefs.enabled&&prefs.surround&&!prefs.mono&&prefs.intensity>0?'点按声道试听 0.6 秒，音乐保持播放。':'开启环绕后可逐声道试听。';}
  function applyPreset(id){const p=C.preset(id);if(p)set({enabled:true,...p});}
  function showPresets(group){
    const ids=collections.find(([key])=>key===group)?.[2];
    for(const button of controls.filters)attr(button,'aria-pressed',button.dataset.presetFilter===group);
    for(const {button} of controls.presets)prop(button,'hidden',!!ids&&!ids.includes(button.dataset.soundPreset));
  }
  function jumpTo(element){
    const main=$l('.sound-lab-body > main');
    main.scrollTo({top:main.scrollTop+element.getBoundingClientRect().top-main.getBoundingClientRect().top-18,
      behavior:typeof motionAllowed==='function'&&motionAllowed()?'smooth':'instant'});
    element.focus({preventScroll:true});
  }
  function chooseRoom(id){
    if(prefs.mono||!Object.hasOwn(C.rooms,id))return;
    set({enabled:true,surround:true,...C.rooms[id].field});
  }
  function listeningNow(){
    if(!opened)return;
    const badge=$l('.sound-now'),reference=window.SoundReference.active();
    const track=reference?{title:'潮光手记',artist:'Ripple 原声',coverUrl:'assets/beacon-evening.jpg'}:state.tracks[state.current];
    badge.hidden=!track;
    if(!track)return;
    const image=badge.querySelector('img'),cover=RecordArt.artwork(track);
    if(image.dataset.wanted!==cover){
      image.dataset.wanted=cover;
      image.onerror=()=>{image.onerror=null;image.src=RecordArt.artwork({id:track.id});};
      image.src=cover;
    }
    const artist=track.artist||'未知歌手';
    label(badge.querySelector('strong'),track.title);
    label(badge.querySelector('small'),artist);
    prop(badge,'title',track.title+' · '+artist);
    attr(badge,'data-playing',reference||!audio.paused);
  }
  function sync(){
    const daily=document.querySelector('#dailySound');
    prop(daily.dataset,'live',String(prefs.enabled));
    const mode=C.plan(prefs),active=mode.spatial;
    const spaceName=active?C.rooms[C.roomFor(prefs)]?.label:'';
    const caption=daily.querySelector?.('span');
    if(caption)label(caption,spaceName||'调音');
    prop(daily,'title','声音实验室 · '+(prefs.enabled?speakerName[prefs.device]+(active?' · '+(spaceName||'自定义环绕'):'调音'):'点击设置耳机和音箱'));
    if(daily.setAttribute)attr(daily,'aria-label',daily.title);
    window.SoundPreferences?.sync();
    if(!ready)return;
    layers?.sync();
    const draft=layers?.draft(), field=draft||prefs, fieldActive=draft?C.plan(field).spatial:active;
    const listening=layers?.mode(), original=listening==='original';
    const heard=listening==='current'?prefs:field;
    const showing=!original && (listening==='current'?active:fieldActive);
    const comparison=$l('#soundCompare'),toggle=$l('#soundLabToggle');
    if(comparison){
      prop(comparison,'disabled',!!draft||!previous);label(comparison,compared?'返回调整后':'对比上一版');
      attr(comparison,'aria-pressed',compared);
    }
    prop(toggle,'disabled',!!draft);
    prop($l('[data-sound="surround"]'),'disabled',!!draft);
    label(toggle,original?'原声直通':listening==='current'?'当前听感':draft?'试调中':prefs.enabled?'调音已开':'调音已关');
    prop(toggle,'title',draft?'应用或取消分层后可切换调音':prefs.enabled?'点击暂停实验室调音，比较原有听感':'点击恢复实验室调音');
    attr(toggle,'aria-pressed',!original && heard.enabled);
    for(const e of controls.fields){
      const value=field[e.dataset.sound];
      if(e.type==='checkbox')prop(e,'checked',value);
      else if(e.type==='range')range(e,value);
      else prop(e,'value',String(value));
    }
    for(const e of controls.outputs){
      const k=e.dataset.soundOut,v=field[k];
      if(k==='impact'||k==='air'){
        const db=(v>0?'+':'')+String(Math.round(v*C.toneSteps[k]*100)/100)+' dB';
        label(e,db);attr(e.nextElementSibling,'aria-valuetext',db);
      }else label(e,v+(units[k]||''));
    }
    for(const e of controls.ears)range(e,prefs[e.dataset.ear][Number(e.dataset.band)]);
    for(const e of controls.earOutputs)label(e,prefs[e.dataset.earOut][Number(e.dataset.band)]+' dB');
    let presetName='';
    for(const {button,recipe} of controls.presets){
      const match=C.effectKeys.every(k=>recipe[k]===prefs[k]);
      if(match)presetName=C.presets[button.dataset.soundPreset].label;
      attr(button,'aria-pressed',match);
    }
    label($l('#soundRecipe'),presetName||(prefs.enabled?'自定义调音':'声效与预设'));
    const legacy=C.route(prefs,state.audioFx);
    picker?.sync(prefs,active,speakerName[prefs.device]);
    const room=C.roomFor(field);
    for(const button of controls.rooms){
      prop(button,'disabled',prefs.mono);
      attr(button,'aria-pressed',fieldActive&&room===button.dataset.room);
    }
    attr($l('.sound-spatial-room'),'data-space',showing?C.roomFor(heard):'off');
    attr(dialog,'data-space',fieldActive?room:'off');
    const message=!prefs.enabled?'旁路中，点按设备调音即可开始':
      prefs.mono?'单声道聆听中，已收起左右声场':
      !active?'立体声调音 · 空间处理关闭':
      room==='natural'?'两侧轻收，留意人声的位置':
      room==='stage'?'两侧展开，留意乐器的间距':
      room==='cinema'?(mode.phones?'留意从耳侧延伸到后方的余音':'留意前后两层的余音'):
      mode.phones?'人声居中，耳机模拟后方声像':
      mode.speakers?'中央直达，两侧加入短反射':'中央直达，两侧展开';
    prop($l('#soundGraphNote'),'title',active&&mode.phones?'低频交叉馈送 · 后侧 HRTF':'');
    const auditionNote=original?'保持音量与峰值保护':listening==='current'?'调整任一参数回到试调':'选择声场或调整参数，应用后保存';
    label($l('#soundGraphNote'),draft?auditionNote:active?(C.rooms[room]?.label||presetName||'自定义')+' · '+message:message);
    prop($l('#soundFieldMix'),'disabled',!field.surround||field.mono);
    prop($l('#soundSurroundControls'),'disabled',!field.surround||field.mono);
    prop($l('#soundHeadphoneOptions'),'hidden',!mode.phones);
    for(const b of controls.tunes)attr(b,'aria-pressed',prefs.device===b.dataset.tune);
    prop($l('#soundLegacy'),'hidden',state.audioFx==='off');
    const status=legacy.replaced||legacy.exclusive?'环绕优先，已暂停':legacy.legacy?'已沿用快捷声场':'已叠加音色';
    label($l('#soundLegacyText'),status+' · '+(AUDIO_FX_DEFS[state.audioFx]||'其他音效'));
    const a=state.audioContext;
    label($l('#soundDeviceInfo'),a?`处理采样率 ${a.sampleRate} Hz · 输出延迟 ${Number.isFinite(a.outputLatency)&&a.outputLatency>0?Math.round(a.outputLatency*1000)+' ms':'设备未提供'}`:'开始播放后显示设备信息');
    if(lastWidth!==heard.width){
      geometry=C.geometry(heard);lastWidth=heard.width;
      geometry.forEach((p,i)=>attr(controls.meters[i].meter,'transform',`translate(${300+p.x*180} ${155+p.z*112})`));
    }
    attr($l('#soundListenerHeading'),'transform',`rotate(${heard.yaw} 300 155)`);
    stage?.sync(geometry,heard,showing);
    syncSignal();
    for(const e of controls.auditions)prop(e,'disabled',!!draft||!active);
    if(!showing){
      levels.fill(0);
      for(const {circle,value} of controls.meters){circle.style.opacity='.3';attr(circle,'r',9);label(value,'0%');}
    }
    if(!auditionTimer)label($l('#soundAuditionStatus'),draft?'应用或取消分层后可单独试听声道。':active?'点按声道试听 0.6 秒，音乐保持播放。':'开启环绕后可逐声道试听。');
  }
  const levels=new Float32Array(6);
  let lastSignal=0;
  function animate(now=0){
    cancelAnimationFrame(frame);frame=0;
    const audition=auditionTimer!==0||window.SoundReference.active();
    const heard=roomPreview||prefs;
    if(!opened||document.hidden||layers?.mode()==='original'||!heard.enabled||!heard.surround||heard.mono||heard.intensity===0||
      (audio.paused&&!audition)||$l('#soundFieldPage').hidden)return;
    if(now-last>32){
      last=now;
      (graph?.meters()||[]).forEach((analyzer,i)=>{
        analyzer.getFloatTimeDomainData(buffers[i]);
        let energy=0;
        for(const v of buffers[i])energy+=v*v;
        const rms=Math.sqrt(energy/256);
        const value=Math.min(1,rms*(i===3||i===4?13:4));
        const level=levels[i]+=(value-levels[i])*(value>levels[i]?.66:.26);
        const meter=controls.meters[i];
        meter.circle.style.opacity=String(.37+.63*level);
        attr(meter.circle,'r',8+level*8);
        if(now-lastSignal>=165)label(meter.value,Math.round(level*100)+'%');
      });
      stage?.paint(now,levels,buffers);
      if(now-lastSignal>=165){lastSignal=now;syncSignal();}
      paints++;
    }
    frame=requestAnimationFrame(animate);
  }
  let deviceRevision=0,deviceTimer=0,switchingOutput=false,outputs=[];
  const activeOutput=()=>typeof state.audioContext?.sinkId==='string'?state.audioContext.sinkId:'';
  function showOutputs(list,feedback=''){
    const select=$l('#soundOutput'),value=activeOutput();
    select.replaceChildren(new Option('跟随系统默认',''));
    for(const d of list){
      if(!d.deviceId||d.deviceId==='default')continue;
      const name=d.label||'音频输出 '+select.options.length;
      select.append(new Option(name+(d.deviceId===value?' · 当前输出':''),d.deviceId));
    }
    const missing=value&&![...select.options].some(option=>option.value===value);
    if(missing){
      const option=new Option('当前设备暂不可用',value);
      option.disabled=true;select.append(option);
    }
    select.value=value;
    select.disabled=!state.audioContext?.setSinkId;
    $l('#soundOutputNote').textContent=missing?'当前设备已断开或访问权限变化，请选择可用输出。':
      select.disabled?'此设备暂不支持应用内切换，可在系统声音设置中选择。':
      feedback||'跟随系统默认，或选择已允许访问的设备。';
  }
  async function devices(feedback=''){
    if(switchingOutput)return;
    const ticket=++deviceRevision;
    try{
      const list=await navigator.mediaDevices.enumerateDevices();
      if(ticket!==deviceRevision)return;
      outputs=list.filter(d=>d.kind==='audiooutput');
      window.RoomAudio?.outputsChanged(outputs);
      showOutputs(outputs,feedback);
    }catch{
      if(ticket!==deviceRevision)return;
      // Keep the confirmed selection even if enumeration loses permission.
      outputs=[];
      const value=activeOutput(),select=$l('#soundOutput');
      select.replaceChildren(new Option('跟随系统默认',''));
      if(value)select.append(new Option('当前输出',value));
      select.value=value;select.disabled=!state.audioContext?.setSinkId;
      $l('#soundOutputNote').textContent=feedback?'具体设备列表暂不可用。'+feedback:'无法获取设备列表，可在系统声音设置中选择。';
    }
    window.SoundPreferences?.sync();
  }
  function deviceChanged(){
    layers?.cancel();
    clearTimeout(deviceTimer);deviceTimer=setTimeout(()=>{deviceTimer=0;if(opened)void devices();if(state.audioContext)toast('音频设备已变化，可在声音实验室检查输出');},180);
  }
  async function changeOutput(){
    const select=$l('#soundOutput'),refresh=$l('#soundOutputRefresh');
    if(switchingOutput||select.disabled)return;
    const target=select.value,context=state.audioContext;
    // Invalidate pending enumerations before requesting the device. Never
    // infer the user's tuning profile from the hardware name.
    deviceRevision++;
    switchingOutput=select.disabled=refresh.disabled=true;
    $l('#soundOutputNote').textContent='正在切换输出设备…';
    let feedback='切换未完成，已显示当前输出。';
    try{
      await context.setSinkId(target);
      window.RoomAudio?.deviceChanged();
      if(context===state.audioContext&&activeOutput()===target)feedback='输出设备已切换';
    }catch{/* Re-read the actual sink, including after an unplug. */}
    switchingOutput=refresh.disabled=false;
    showOutputs(outputs,feedback);
    sync();
    await devices(feedback);
  }
  // The three pages share a scroller. Keep their positions independent while
  // the lab is open, without retaining coordinates in the user's profile.
  const pageOffsets=new Map();
  let workspace;
  function tab(name,entering=false){
    if(name!=='field')layers?.cancel();
    const main=$l('.sound-lab-body > main');
    const prior=$l('[data-sound-tab][aria-selected="true"]')?.dataset.soundTab;
    if(!entering&&prior!==name)pageOffsets.set(prior,main.scrollTop);
    for(const b of dialog.querySelectorAll('[data-sound-tab]')){
      const active=b.dataset.soundTab===name;
      b.setAttribute('aria-selected',String(active));
      b.tabIndex=active?0:-1;
    }
    for(const p of dialog.querySelectorAll('[data-sound-page]'))p.hidden=p.dataset.soundPage!==name;
    if(entering)return;
    if(prior!==name){
      main.scrollTo({top:pageOffsets.get(name)||0,behavior:'instant'});
      if(opened){
        const pages=['field','effects','personal'];
        window.UiMotion?.content($l('[data-sound-page="'+name+'"]'),Math.sign(pages.indexOf(name)-pages.indexOf(prior)));
      }
    }
    stopAudition();connectMonitor();animate();
  }
  async function open(options={}){
    init();
    if(opened){if(options.page==='blind')window.BlindListening.open();return;}
    returnTo=typeof options.onReturn==='function'?options.onReturn:null;
    returnFocus=document.activeElement;cancelRoom();
    picker?.dismiss();CreativeStudio.close();
    if(!options.workspace){closePanel();ListeningStudio.closeMenu();}
    closePlayQueue();ensureAudioAnalysis();
    dialog.toggleAttribute('data-in-workspace',!!options.workspace);
    if(options.workspace)workspace=SettingsPage.hostDialog(dialog);
    opened=true;
    pageOffsets.clear();
    const exit=$l('#soundLabClose'),label=options.returnLabel||'关闭声音实验室';
    exit.textContent=options.returnLabel?'←':'×';
    exit.title=label;exit.setAttribute('aria-label',label);
    if(['field','effects','personal'].includes(options.page))tab(options.page,true);
    sync();listeningNow();dialog.showModal();
    workspace?.present();
    $l('.sound-lab-body > main').scrollTop=0;
    connectMonitor();void devices();animate();
    $l('[data-sound-tab][aria-selected="true"]').focus({preventScroll:true});
    if(options.page==='blind')window.BlindListening.open();
  }
  function close(){if(!opened)return;window.RoomCalibration?.close();opened=false;window.BlindListening.stop();cancelRoom();window.SoundReference.stop();if(saveTimer)flush();cancelAnimationFrame(frame);frame=0;stopAudition();connectMonitor();dialog.close();window.EditSession?.recheck();
    workspace?.release();workspace=null;
    const callback=returnTo;returnTo=null;
    if(callback)callback();else if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});
  }
  function init(){
    if(ready)return;ready=true;dialog=document.createElement('dialog');dialog.id='soundLab';dialog.setAttribute('aria-labelledby','soundLabTitle');
    dialog.innerHTML=`<header><div><small>RIPPLE SOUND LAB</small><h2 id="soundLabTitle">声音实验室</h2></div><button id="blindOpen" type="button">盲听</button><button id="soundReference" type="button" aria-pressed="false"><i aria-hidden="true"><b></b><b></b><b></b><b></b><b></b></i><span>试听样曲</span></button><button id="soundLabToggle" type="button">启用调音</button><button id="soundLabClose" aria-label="关闭声音实验室" type="button">×</button></header>
    <div class="sound-lab-body"><nav role="tablist" aria-label="声音实验室分类">
      <button role="tab" aria-controls="soundFieldPage" data-sound-tab="field" aria-selected="true"><svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="12" rx="10" ry="7"/><ellipse cx="12" cy="12" rx="6" ry="4"/><circle cx="12" cy="12" r="1"/></svg>声场与环绕</button>
      <button role="tab" aria-controls="soundEffectsPage" data-sound-tab="effects" tabindex="-1"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6m4-9v12m4-15v18m4-14v10m4-8v6"/></svg>声效与预设</button>
      <button role="tab" aria-controls="soundPersonalPage" data-sound-tab="personal" tabindex="-1"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="4"/><circle cx="12" cy="14" r="4"/><circle cx="12" cy="6" r=".8"/></svg>设备与听感</button>
      <p class="sound-now" hidden aria-hidden="true"><span><img alt="" draggable="false"></span><strong></strong><small></small></p>
    </nav><main>
    <section role="tabpanel" id="soundFieldPage" data-sound-page="field">
      <div class="sound-page-heading"><div><small>SPATIAL LISTENING</small><h3>声场与环绕</h3></div>
        <label class="sound-check sound-switch"><input type="checkbox" data-sound="surround">开启环绕</label></div>
      <div class="sound-output-strip">
        <div class="sound-device-pills" role="group" aria-label="按设备独立记忆调音">
          <button type="button" data-tune="headphones"><svg viewBox="0 0 24 24"><path d="M3 16v-4a9 9 0 0 1 18 0v4M3 13h2a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H4a1 1 0 0 1-1-1zM21 13h-2a2 2 0 0 0-2 2v4a2 2 0 0 0 2 2h1a1 1 0 0 0 1-1z"/></svg>耳机</button>
          <button type="button" data-tune="speakers"><svg viewBox="0 0 24 24"><rect x="5.5" y="2" width="13" height="20" rx="3"/><circle cx="12" cy="14.5" r="3.5"/><circle cx="12" cy="6.5" r=".8"/></svg>音箱</button>
          <button type="button" data-tune="laptop">笔记本</button>
          <button type="button" data-tune="neutral">中性</button>
        </div>
        <p id="soundGraphNote"></p>
      </div>
      <div class="sound-room-choices" role="group" aria-label="快速切换空间，保留音色和均衡器">
        ${Object.entries(C.rooms).map(([key,entry])=>`<button type="button" data-room="${key}" aria-pressed="false" title="仅切换空间，保留音色和均衡器">
          ${SoundStage.roomMark(key)}<span><b>${entry.label}</b><small>${entry.note}</small></span></button>`).join('')}
      </div>
      <fieldset id="soundFieldMix" aria-label="侧向空间">
        ${slider('intensity','环绕强度')}${slider('envelope','中频反射')}
      </fieldset>
      <div class="sound-spatial-room">
        <svg class="sound-field" viewBox="0 0 600 310" role="img" aria-label="声场能量，拖动中心可改变朝向与纵深">
          <defs>
            <linearGradient id="soundOrbit" x1="0" y1="0" x2=".92" y2="1">
              <stop offset="0%" stop-color="currentColor" stop-opacity="0.05"/>
              <stop offset="45%" stop-color="currentColor"/><stop offset="100%" stop-color="currentColor" stop-opacity=".12"/>
            </linearGradient>
            <radialGradient id="soundOrb" cx="35%" cy="18%" r="86%">
              <stop stop-color="#ffffff" stop-opacity=".93"/><stop offset=".28" stop-color="currentColor" stop-opacity=".76"/>
              <stop offset=".76" stop-color="currentColor" stop-opacity=".27"/><stop offset="1" stop-color="currentColor" stop-opacity=".6"/>
            </radialGradient>
          </defs>
          <g class="sound-orbits" aria-hidden="true"></g>
          <g class="sound-spokes" aria-hidden="true"></g>
          <ellipse cx="300" cy="155" rx="180" ry="112"/><ellipse cx="300" cy="155" rx="108" ry="67"/>
          <circle class="sound-listener" cx="300" cy="155" r="23"/><path id="soundListenerHeading" d="M290 147L300 134L310 147"/>
          ${C.positions.map((p,i)=>`<g data-sound-meter="${i}"><circle r="9"/><text y="${i===1?-18:i===5?32:-24}">${p.label}</text><text data-sound-value="${i}" y="${i===1?31:i===5?-18:30}">0%</text></g>`).join('')}
        </svg>
        <span class="sound-drag-note">拖动声场，左右转向 · 上下调纵深</span>
      </div>
      <div class="sound-auditions" aria-label="声道试听">${C.positions.map((p,i)=>`<button type="button" data-sound-audition="${i}" aria-label="试听${p.label}"><b>${p.id}</b><span>${p.label}</span></button>`).join('')}</div>
      <p id="soundAuditionStatus" class="sound-help" role="status">开启环绕后可逐声道试听。</p>
      <div class="sound-signal" aria-label="播放处理路径">
       <div><span>采样率</span><b id="soundSignalRate"></b></div>
       <div><span>调音</span><b id="soundSignalProfile"></b></div>
       <div><span>增益补偿</span><b id="soundSignalGain"></b></div>
       <div><span>输出保护</span><b id="soundSignalGuard"></b></div>
      </div>
      <fieldset id="soundSurroundControls" class="sound-control-grid"><legend>空间微调</legend>
        ${slider('width','声场宽度')}${slider('depth','后侧包围感')}${slider('center','中置强度')}
        ${slider('sub','中央低频')}${slider('yaw','聆听朝向','可拖动上方声场，也可用方向键微调',-90,90)}
        ${slider('diffusion','空间扩散','从集中定位过渡到更分散的两侧反射')}
        <div id="soundHeadphoneOptions">${slider('crossfeed','耳机交叉馈送','少量混合左右低频，缓和极端分离')}</div>
      </fieldset>
      <p class="sound-help">人声居中的录音也能听出空间变化。调高「中频反射」增加两侧的空间感，调到 0 则只让左右声道的差异参与环绕。</p>
      <label class="sound-check"><input type="checkbox" data-sound="levelMatch">按频率响应补偿增益</label>
      <p class="sound-help">耳机和音箱分别记忆设置。图中显示从立体声中提取的能量，声音以双声道输出。低频表反映中间声道的低音。采样率取自当前处理设备。</p>
    </section>
    <section role="tabpanel" id="soundEffectsPage" data-sound-page="effects" hidden><div class="sound-page-heading"><div><small>TONE COLLECTION</small><h3 id="soundRecipe" aria-live="polite">声效与预设</h3></div><button id="soundFineTune" type="button">微调音色 ↓</button></div>
      <p>点选即可试听，按「对比上一版」随时切换。保留设备、左右耳调音和音量。</p>
      <div class="sound-preset-groups" role="group" aria-label="按听感筛选预设">
        <button type="button" data-preset-filter="all" aria-pressed="true">全部 ${order.length}</button>
        ${collections.map(([key,title])=>`<button type="button" data-preset-filter="${key}" aria-pressed="false">${title}</button>`).join('')}
      </div>
      <div class="sound-presets">${order.map((id,i)=>`<button type="button" data-sound-preset="${id}" aria-pressed="false"><span class="sound-preset-number">${String(i+1).padStart(2,'0')}</span><strong>${C.presets[id].label}</strong><span>${C.presets[id].description}</span></button>`).join('')}</div>
      <div class="sound-page-heading"><h3 id="soundAdjustmentTitle" tabindex="-1">微调音色</h3><button id="soundBackToRecipes" type="button">回到预设 ↑</button></div>
    <div class="sound-control-grid sound-effects">
        ${slider('impact','鼓点力度','调整 68 Hz 附近的底鼓和低音线条',-100,100)}
        ${slider('air','空气感','调整 10 kHz 以上的泛音和明亮感',-100,100)}
        ${slider('vocalReduce','人声减弱','卡拉OK：抑制中置人声，突出伴奏（立体声内容）')}${slider('vocalFocus','人声突出','增强中置人声的清晰度与距离感')}${slider('ambience','空间反射','对左右差异加短反射，避开中央人声')}${slider('clarity','清晰度','轻推人声与高频细节')}${slider('bass','低频厚度','低频搁架增益，自动留出余量')}${slider('warmth','温润音色','柔化高频，补充低中频')}${slider('spread','立体声展开','Mid / Side 展宽，保留中央声像')}${slider('softness','齿音柔化','适度收敛 5.8 kHz 附近的突出高频')}${slider('night','夜间动态','压缩强弱起伏，收敛低频')}</div><button id="soundEffectsReset" type="button">恢复声场与声效默认</button><p class="sound-help">旁路只关闭实验室处理。自动预留增益余量，切换时响度可能变化。</p></section>
    <section role="tabpanel" id="soundPersonalPage" data-sound-page="personal" hidden><small>YOUR DEVICE, YOUR SOUND</small><h3>为你的听感调整</h3><label>输出设备<select id="soundOutput"><option value="">跟随系统默认</option></select></label><p class="sound-help" id="soundOutputNote" role="status"></p><button id="soundOutputRefresh" type="button">刷新设备</button><p id="soundDeviceInfo" class="sound-help"></p><label>设备调音<select data-sound="device"><option value="neutral">中性</option><option value="headphones">耳机 · 交叉馈送与后侧定位</option><option value="speakers">桌面音箱 · 自然声场</option><option value="laptop">笔记本扬声器 · 收敛低频</option><option value="bluetooth">蓝牙耳机 · 轻度清晰</option></select></label>${slider('detail','细节亮度')}${slider('balance','左右平衡','负值偏左，正值偏右',-100,100)}<label class="sound-check"><input type="checkbox" data-sound="mono">单声道聆听</label><details><summary>左右耳独立六段调音</summary><p class="sound-help">按自己的舒适度调整；这是听感偏好，不是听力检查或助听补偿。增益上限 ±6 dB，并自动留出处理余量。</p>${['left','right'].map(ear=>`<div class="sound-ear"><h4>${ear==='left'?'左耳':'右耳'}</h4>${C.bands.map((f,i)=>`<label>${f>=1000?f/1000+'k':f} Hz <output data-ear-out="${ear}" data-band="${i}">0 dB</output><input aria-label="${ear==='left'?'左耳':'右耳'} ${f} Hz" type="range" min="-6" max="6" step=".5" data-ear="${ear}" data-band="${i}"></label>`).join('')}</div>`).join('')}<button id="soundPersonalReset" type="button">恢复个人调音默认</button></details></section>
    <aside id="soundLegacy" class="sound-legacy" hidden><span id="soundLegacyText"></span><button id="soundLegacyOff" type="button">关闭叠加音色</button></aside></main></div>`;
    document.body.append(dialog);
    layers=window.SoundLayers?.mount(dialog,{
      read:()=>prefs,preview:changePreview,stopAudition,range,animate,
      apply:next=>{
        // Applying the exact audition should not fade out and rebuild it.
        roomPreview=null;
        set(next);sync();
      }
    });
    stage=SoundStage.mount(dialog,()=>layers?.mode()==='current'?prefs:layers?.draft()||prefs,(change,...args)=>
      layers?.draft()?layers.patch(change):set(change,...args));
    controls=indexControls();
    picker=RoomPicker.mount({choose:chooseRoom,set,open});
    for(const button of controls.filters)button.onclick=()=>showPresets(button.dataset.presetFilter);
    const navigation=$l('[role=tablist]'),compact=matchMedia('(max-width:850px)');
    const orient=()=>navigation.setAttribute('aria-orientation',compact.matches?'horizontal':'vertical');
    compact.addEventListener('change',orient);orient();
    for(const button of navigation.querySelectorAll('[data-sound-tab]')){
      button.id='sound-tab-'+button.dataset.soundTab;
      $l('#'+button.getAttribute('aria-controls')).setAttribute('aria-labelledby',button.id);
    }
    $l('#soundFineTune').onclick=()=>jumpTo($l('#soundAdjustmentTitle'));
    $l('#soundBackToRecipes').onclick=()=>jumpTo($l('[data-preset-filter][aria-pressed="true"]'));
    for(const button of dialog.querySelectorAll('[data-room]')){
      button.onclick=()=>layers?.draft()?layers.patch(C.rooms[button.dataset.room].field):chooseRoom(button.dataset.room);
    }
    for(const button of dialog.querySelectorAll('[data-tune]')){
      button.onclick=()=>chooseDevice(button.dataset.tune,true);
    }
    const section=document.createElement('section');section.className='setting sound-lab-setting';section.innerHTML='<label>声音实验室</label><p class="setting-help">自然、现场与影院可单独切换。耳机和音箱分别记忆，另有二十六款音色预设与左右耳调音。</p><button id="soundLabOpen" type="button" class="secondary-button sound-lab-entry">打开声音实验室 ›</button>';document.querySelector('#audioFxSwitch').parentElement.before(section);section.querySelector('button').onclick=open;
    document.querySelector('#dailySound').onclick=open;
    $l('#soundLabClose').onclick=close;dialog.addEventListener('cancel',e=>{e.preventDefault();if(layers?.draft())layers.cancel(true);else close();});$l('#soundLabToggle').onclick=()=>set({enabled:!prefs.enabled});
    dialog.addEventListener('click',e=>{
      const tabButton=e.target.closest('[data-sound-tab]');if(tabButton)tab(tabButton.dataset.soundTab);
      const preset=e.target.closest('[data-sound-preset]');if(preset)applyPreset(preset.dataset.soundPreset);
      const speaker=e.target.closest('[data-sound-audition]');if(speaker){void (async()=>{try{await state.audioContext.resume();if(opened&&prefs.enabled&&prefs.surround&&!$l('[data-sound-page="field"]').hidden&&graph?.audition(Number(speaker.dataset.soundAudition))){clearTimeout(auditionTimer);stage.pulse(Number(speaker.dataset.soundAudition));$l('#soundAuditionStatus').textContent='试听 '+C.positions[Number(speaker.dataset.soundAudition)].label+' · 0.6 秒';auditionTimer=setTimeout(()=>{auditionTimer=0;stage.clearPulse();if(ready)$l('#soundAuditionStatus').textContent='试听结束 · 可选择其他声道';},650);animate();}}catch{$l('#soundAuditionStatus').textContent='设备暂不可用，请重试';}})();}
    });
    dialog.addEventListener('pointerdown',e=>{
      if(e.target.type==='range'&&e.button===0&&e.isPrimary)rangeGesture={target:e.target,pointerId:e.pointerId};
    },true);
    for(const type of ['pointerup','pointercancel'])window.addEventListener(type,e=>{
      if(rangeGesture?.pointerId===e.pointerId)rangeGesture=null;
    },true);
    window.addEventListener('keyup',e=>{if(rangeGesture?.key===e.key)rangeGesture=null;},true);
    dialog.addEventListener('focusout',e=>{if(rangeGesture?.target===e.target)rangeGesture=null;});
    dialog.addEventListener('input',e=>{
      const t=e.target,gesture=rangeGesture?.target===t?rangeGesture:null;
      if(t.dataset.sound==='device'){chooseDevice(t.value);return;}
      if(t.dataset.sound&&layers?.draft()&&t.closest('#soundFieldPage')) {
        layers.patch({[t.dataset.sound]:t.type==='checkbox'?t.checked:Number(t.value)});
        return;
      }
      if(t.dataset.sound)set({enabled:true,[t.dataset.sound]:t.type==='checkbox'?t.checked:t.type==='range'?Number(t.value):t.value},true,gesture);
      if(t.dataset.ear){
        const values=[...prefs[t.dataset.ear]];
        values[Number(t.dataset.band)]=Number(t.value);
        set({enabled:true,[t.dataset.ear]:values},true,gesture);
      }
    });
    $l('#soundOutput').onchange=changeOutput;$l('#soundOutputRefresh').onclick=()=>devices();
    $l('#soundPersonalReset').onclick=()=>set({left:C.defaults.left,right:C.defaults.right,balance:0,detail:0,mono:false});
    $l('#soundEffectsReset').onclick=()=>set(Object.fromEntries(C.effectKeys.map(k=>[k,C.defaults[k]])));
    $l('#soundLegacyOff').onclick=()=>{if(window.SoundPreferences)window.SoundPreferences.choose('off');else setAudioFx('off');sync();};
    audio.addEventListener('play',animate);audio.addEventListener('pause',animate);document.addEventListener('visibilitychange',()=>{if(document.hidden){layers?.cancel();stopAudition();}connectMonitor();animate();});
    window.addEventListener('keydown',e=>{
      if(!opened||document.getElementById('blindListening')?.open||document.getElementById('roomCalibration')?.open||e.isComposing||dialog.querySelector('select:open'))return;
      if(e.target.type==='range'&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown'].includes(e.key)){
        if(!e.repeat||rangeGesture?.target!==e.target||rangeGesture.key!==e.key)rangeGesture={target:e.target,key:e.key};
      }
      if(e.key==='Escape'||(e.altKey&&e.key==='ArrowLeft')){e.preventDefault();if(layers?.draft())layers.cancel(true);else close();}
      else if(e.key==='Tab')trapOverlayFocus(e,dialog);
      else if(e.target.matches('.layers-options [data-listen]'))layers?.moveChoice(e);
      else if(e.target.matches('[data-sound-tab]')&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key)){
        e.preventDefault();const buttons=[...dialog.querySelectorAll('[data-sound-tab]')],at=buttons.indexOf(e.target),i=e.key==='Home'?0:e.key==='End'?buttons.length-1:(at+(['ArrowLeft','ArrowUp'].includes(e.key)?-1:1)+buttons.length)%buttons.length;
        tab(buttons[i].dataset.soundTab);buttons[i].focus();
      } else if(e.target.matches('button')) {
        UiTransportMenus.moveChoice(e,e.target.closest('.sound-presets,.sound-preset-groups,.sound-room-choices,.sound-device-pills,.sound-auditions'));
      }
      e.stopImmediatePropagation();
    },true);
    for(const event of ['play','pause','loadedmetadata','emptied'])audio.addEventListener(event,listeningNow);
    window.SoundReference.init($l('#soundReference'),()=>{layers?.transport();listeningNow();animate();});
    window.SoundMemoryUI.init(dialog);
    window.BlindListening.init($l('#blindOpen'),{trialPrefs,previewRoom,cancelRoom,chooseRoom,stopAudition});
    window.RoomCalibration?.install({dialog, calibrationDevice, devices, cancelRoom, stopAudition, changeOutput,
      outputList:() => outputs, refreshOutputs:list => {outputs = list.filter(d=>d.kind==='audiooutput');showOutputs(outputs);}});
    document.addEventListener('ripple:room',e=>{if(['device','interrupted'].includes(e.detail?.type))layers?.cancel();});
    navigator.mediaDevices?.addEventListener('devicechange',deviceChanged);
    window.addEventListener('pagehide',()=>{layers?.cancel();clearTimeout(deviceTimer);deviceRevision++;if(saveTimer)flush();});
    refresh();tab('field');
  }
  const status=()=>({prefs:C.normalize(prefs),profile:speakerName[prefs.device],output:actualOutputLabel()});
  window.SoundLab={status,init,open,close,attach,stopAudition,set,chooseDevice,previewRoom,cancelRoom,applyRoom,refresh,syncArtwork:listeningNow,suspendsEcho,headroom:()=>remainingDb,applyPreset,chooseRoom,visual:()=>visual,compare,flush,inspect:()=>({opened,actualOutputLabel:actualOutputLabel(),prefs:C.normalize(prefs),graph:graph?.inspect(),frame,paints,writes,pendingSave:!!saveTimer,hasPrevious:!!previous})};
})();
