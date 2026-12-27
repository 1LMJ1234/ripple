(() => {
  'use strict';
  // 手机遥控渲染端：向主进程推送快照、执行遥控命令、设置界面。
  if (!window.ripple?.remoteControlPush) return;

  let sharedQueue=null,queueRevision=-1,sessionId='',sessionRevision=0;
  const by=id=>document.getElementById(id);
  const selection=PlaybackClock.selectionKey(
    ()=>state.trackSelectionGeneration+'|'+Number(privateNow())+'|'+sessionRevision,()=>crypto.randomUUID()
  );
  // Permissions are intentionally session-local. A remembered connection
  // never grants access to queue items, lyrics or artwork after a restart.
  const permissions={allowQueue:false,allowCover:false,allowLyrics:false};
  let enabled=false,epoch=0,items=new Map(),queueKey='',remoteArt='',imageUrl='',pendingImage,previousPrivate;
  const privateNow=()=>window.ExperienceTools?.privateMode()===true;
  const available=()=>enabled&&!privateNow();
  function resetQueue(){
    items.clear();queueKey='';sharedQueue=null;
  }
  function resetCover(){
    pendingImage=null;imageUrl='';remoteArt='';
  }
  function resetSharing(){
    resetQueue();resetCover();
  }
  function thumbnail(url){
    if(!url){resetCover();return;}
    if(imageUrl===url)return;
    imageUrl=url;remoteArt='';
    const image=new Image();
    pendingImage=image;
    image.onerror=()=>{if(pendingImage===image)pendingImage=null;};
    image.onload=()=>{
      if(pendingImage!==image||!available()||!permissions.allowCover)return;
      pendingImage=null;
      try{
        const canvas=document.createElement('canvas');
        canvas.width=canvas.height=256;
        canvas.getContext('2d').drawImage(image,0,0,256,256);
        remoteArt=canvas.toDataURL('image/jpeg',.78);
        push(true);
      }catch{/* A cross-origin image stays on the desktop. */}
    };
    if(/^https?:/i.test(url))image.crossOrigin='anonymous';
    image.src=url;
  }
  const lyricLine=()=>state.lyrics[lyricIndexAt(MusicSpace.clock()-ListeningTools.offset()/1000)]?.text||'';
  let sharedLine;
  function share(art){
    // main.js strips this whole field before forwarding to the local mini player.
    if(!available()||!permissions.allowLyrics)sharedLine=undefined;
    if(!available())return {sessionId};
    const data={sessionId,...permissions};
    if(permissions.allowLyrics)data.lyric=sharedLine=lyricLine();
    if(permissions.allowCover){thumbnail(art);data.cover=remoteArt;}
    if(permissions.allowQueue){
      if(!sharedQueue||queueRevision!==currentLibraryRevision()){
        const tracks=[...queueSlotLookup()].filter(([,track])=>!track.sourceUnavailable);
        const next=JSON.stringify(tracks.map(([id,t])=>[id,t.title,t.artist]));
        if(next!==queueKey){
          epoch++;items.clear();queueKey=next;
          sharedQueue=tracks.map(([id,track],index)=>{
            const key=epoch+'-'+index;
            items.set(key,id);
            return {key,title:track.title,artist:track.artist};
          });
        }
        queueRevision=state.libraryRevision;
      }
      data.queue=sharedQueue;
    }
    return data;
  }
  function pick(key){
    if(!available()||!permissions.allowQueue||!items.has(key))return;
    if(window.LyricWorkshop?.deferSwitch(()=>pick(key)))return;
    playQueueEntry(items.get(key));
  }
  window.ripple.onRemotePick?.(pick);
  function renderAccess(){
    by('remoteAccess').disabled=!available();
    const note=by('remoteAccessNote');
    if(!enabled)note.textContent='开启遥控后可逐项授权。重新开启需使用新链接，授权也会重置。';
    else if(privateNow())note.textContent='私密听歌已开启，手机只保留基础控制。退出私密后恢复本次授权。';
    else note.textContent='授权对持有链接的所有页面生效。关闭遥控会断开所有页面，原链接随即失效。';
  }
  function syncPrivacy(){
    const active=privateNow();
    if(active===previousPrivate)return;
    previousPrivate=active;resetSharing();renderAccess();
    push(true);
  }
  function setupSharing(){
    const anchor=document.getElementById('remoteShare');
    anchor.insertAdjacentHTML('beforebegin','<fieldset id="remoteAccess" aria-describedby="remoteAccessNote"><legend>本次允许手机查看</legend>'+
      [['allowCover','专辑封面'],['allowLyrics','当前歌词'],['allowQueue','待播队列与点歌']].map(([key,label])=>
        '<label><input type="checkbox" autocomplete="off" id="'+key+'"><span class="ps-label">'+label+'</span></label>').join('')+
      '</fieldset><small class="setting-note" id="remoteAccessNote"></small>');
    for(const key of Object.keys(permissions)){
      const input=document.getElementById(key);
      input.checked=false;
      input.onchange=()=>{
        if(!available()){input.checked=permissions[key];return;}
        permissions[key]=input.checked;
        if(key==='allowQueue')resetQueue();
        if(key==='allowCover')resetCover();
        push(true);
      };
    }
    syncPrivacy();
    document.addEventListener('ripple:privacy-changed',syncPrivacy);
    const lyric=by('focusLyricMain'),volume=by('volume');
    if(lyric)new MutationObserver(syncLine).observe(lyric,{childList:true});
    // The Web Audio gain ramp can bypass the media element's volumechange.
    if(volume)new MutationObserver(publisher.request).observe(volume,{attributes:true,attributeFilter:['aria-valuetext']});
  }
  function snapshot() {
    const track=state.tracks[state.current];
    const art=track?RecordArt.artwork(track):'';
    const finish=window.Auxiliary?.finish();
    const timing=MusicSpace.timing();
    const message={
      art,artFallback:track?RecordArt.artwork({id:track.id}):'',
      ...finish,...timing,private:privateNow(),share:share(art),
      title:track?.title||'',artist:track?.artist||'',album:track?.album||'',
      selection:selection(),resolvedTheme:window.Appearance?.resolved||'light',
      reducedMotion:!motionAllowed(),muted:state.muted===true,volume:state.volume??0
    };
    message.revision=JSON.stringify([
      message.selection,message.title,message.artist,message.album,message.resolvedTheme,
      message.reducedMotion,message.muted,message.playing,message.buffering,message.clockRunning,
      message.rate,message.duration,message.volume,message.private,message.share.lyric,epoch,finish,
      message.share.allowCover,message.share.allowLyrics,message.share.allowQueue
    ]);
    return message;
  }
  const publisher=PlaybackClock.publisher({read:snapshot,send:snap=>window.ripple.remoteControlPush(snap)});
  function push(immediate=false){
    if(immediate===true)return publisher.flush();
    publisher.request();
  }
  window.RemoteControlUI={push,owns:key=>key===selection()};
  document.addEventListener('ripple:queue-changed',()=>{
    // Invalidate references immediately. Publish once the synchronous
    // selection (if any) has adopted its queue entry.
    if(!available()||!permissions.allowQueue)return;
    resetQueue();
    push();
  });
  document.addEventListener('ripple:selection-changed',publisher.request);
  for(const event of ['play','playing','pause','waiting','canplay','seeking','seeked','ratechange',
    'loadedmetadata','durationchange','emptied','ended','volumechange']){
    audio.addEventListener(event,publisher.request);
  }
  // Other desktop views may leave the lyric DOM untouched during playback.
  function syncLine(){
    if(available()&&permissions.allowLyrics&&sharedLine!==lyricLine())push();
  }
  audio.addEventListener('timeupdate',syncLine);
  window.addEventListener('ripple:appearance',publisher.request);
  // Event-driven for changes. This check corrects drift and PCM suspension.
  setInterval(publisher.request,2000);
  push(true);

  function revoke(){
    sessionRevision++;
    for(const key of Object.keys(permissions))permissions[key]=by(key).checked=false;
    resetSharing();
    by('remoteQr').replaceChildren();
    by('remoteUrl').textContent='';
    by('remoteShare').hidden=by('remoteCopy').hidden=true;
  }
  function applyStatus(status) {
    if(typeof status?.enabled!=='boolean'||(status.enabled&&!(typeof status.sessionId==='string'&&status.sessionId))){
      throw Error('Missing remote status');
    }
    const nextId=status.enabled?status.sessionId:'';
    if(enabled!==status.enabled||sessionId!==nextId){
      revoke();
      enabled=status.enabled;sessionId=nextId;
      renderAccess();push(true);
    }
    const label=enabled?(status.clients>0?status.clients+' 页在线':'等待连接'):'未开启';
    if(by('remoteStatus').textContent!==label)by('remoteStatus').textContent=label;
    if(enabled&&by('remoteUrl').textContent!==status.url){
      by('remoteQr').innerHTML=status.qr||'';
      by('remoteUrl').textContent=status.url||'';
    }
    const action=enabled?'关闭遥控':'开启遥控';
    if(by('remoteToggle').textContent!==action)by('remoteToggle').textContent=action;
    by('remoteShare').hidden=by('remoteCopy').hidden=!enabled;
  }
  document.addEventListener('DOMContentLoaded', () => {
    const toggle=by('remoteToggle');
    if(!toggle)return;
    setupSharing();
    let operation=0,checking=false,known=false;
    function unavailable(){
      known=false;
      by('remoteStatus').textContent='状态待确认';
      toggle.textContent=sessionId?'重试关闭':'重试检查';
    }
    async function refresh(){
      if(checking||toggle.disabled)return;
      const ticket=operation;
      checking=true;
      if(!known&&!sessionId)toggle.disabled=true;
      try{
        const next=await window.ripple.remoteControlStatus();
        if(ticket===operation){applyStatus(next);known=true;}
      }catch{if(ticket===operation)unavailable();}
      finally{if(ticket===operation){checking=false;toggle.disabled=false;}}
    }
    by('remoteStatus').textContent='正在检查';
    toggle.textContent='检查状态';
    void refresh();
    if(typeof IntersectionObserver==='function'){
      let timer;
      new IntersectionObserver(([entry])=>{
        clearInterval(timer);
        if(!entry.isIntersecting)return;
        void refresh();
        timer=setInterval(()=>{if(!document.hidden&&(enabled||!known))void refresh();},2000);
      }).observe(by('remoteStatus'));
    }
    toggle.addEventListener('click', async () => {
      if(toggle.disabled)return;
      // Keep a failed stop retryable even if the follow-up status query failed.
      if(!known&&!sessionId){await refresh();return;}
      const closing=!!sessionId;
      operation++;checking=false;
      toggle.disabled=true;
      by('remoteStatus').textContent=closing?'正在断开':'正在开启';
      if(closing){
        // Invalidate picks synchronously. Send a final revocation under the
        // still-current session before the main process closes its listener.
        enabled=false;revoke();renderAccess();
        try{push(true);}catch{/* A failed snapshot must not prevent disconnect. */}
      }
      try{
        let next;
        try{
          next=closing?await window.ripple.remoteControlDisable():await window.ripple.remoteControlEnable();
        }catch{next=await window.ripple.remoteControlStatus();}
        applyStatus(next);known=true;
        toast(closing?(enabled?'未能断开，请重试':'手机遥控已关闭')
          :(enabled?'手机遥控已开启，扫码即可连接':'暂时无法开启手机遥控'));
      }catch{
        unavailable();
        toast('未能确认遥控状态，请重试');
      }finally{toggle.disabled=false;}
    });
    by('remoteCopy').addEventListener('click',async()=>{
      const url=by('remoteUrl').textContent;
      if(!enabled||!url)return;
      try{
        await navigator.clipboard.writeText(url);
        if(enabled&&by('remoteUrl').textContent===url)toast('链接已复制');
      }catch{toast('复制失败，可在二维码旁手动复制');}
    });
  });
})();
