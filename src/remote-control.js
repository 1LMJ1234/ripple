(() => {
  'use strict';
  // 手机遥控渲染端：向主进程推送快照、执行遥控命令、设置界面。
  if (!window.ripple?.remoteControlPush) return;

  let sharedQueue=null,queueRevision=-1;
  const selection=PlaybackClock.selectionKey(
    ()=>state.trackSelectionGeneration+'|'+Number(privateNow()),()=>crypto.randomUUID()
  );
  // Permissions are intentionally session-local. A remembered connection
  // never grants access to queue items, lyrics or artwork after a restart.
  const permissions={allowQueue:false,allowCover:false,allowLyrics:false};
  let enabled=false,epoch=0,items=new Map(),queueKey='',remoteArt='',imageUrl='',previousPrivate;
  const privateNow=()=>window.ExperienceTools?.privateMode()===true;
  const available=()=>enabled&&!privateNow();
  function resetSharing(){
    epoch++;items.clear();queueKey='';remoteArt='';imageUrl='';sharedQueue=null;
  }
  function thumbnail(url){
    if(!url){imageUrl='';remoteArt='';return;}
    if(imageUrl===url)return;
    imageUrl=url;remoteArt='';
    const image=new Image();
    image.onload=()=>{
      if(imageUrl!==url||!available()||!permissions.allowCover)return;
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
  function share(art){
    if(!available())return;
    const data={...permissions};
    if(permissions.allowLyrics)data.lyric=state.lyrics[lyricIndexAt(MusicSpace.clock()-ListeningTools.offset()/1000)]?.text||'';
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
  function syncPrivacy(){
    const active=privateNow();
    if(active===previousPrivate)return;
    previousPrivate=active;resetSharing();
    const note=document.getElementById('remoteAccessNote');
    const group=document.getElementById('remoteAccess');
    if(group)group.disabled=active;
    if(note)note.textContent=active?'私密听歌已开启，手机只保留基础控制。':'关闭遥控后，原链接失效，重新连接需要扫码。';
    push(true);
  }
  function setupSharing(){
    const anchor=document.getElementById('remoteShare');
    anchor.insertAdjacentHTML('beforebegin','<fieldset id="remoteAccess"><legend>允许手机查看</legend>'+
      [['allowCover','专辑封面'],['allowLyrics','当前歌词'],['allowQueue','待播队列与点歌']].map(([key,label])=>
        '<label><input type="checkbox" id="'+key+'"><span class="ps-label">'+label+'</span></label>').join('')+
      '</fieldset><small class="setting-note" id="remoteAccessNote"></small>');
    for(const key of Object.keys(permissions)){
      const input=document.getElementById(key);
      input.checked=false;
      input.onchange=()=>{
        if(privateNow()){input.checked=permissions[key];return;}
        permissions[key]=input.checked;resetSharing();push(true);
      };
    }
    syncPrivacy();
    document.addEventListener('ripple:privacy-changed',syncPrivacy);
    const lyric=document.getElementById('focusLyricMain');
    if(lyric)new MutationObserver(()=>{if(available()&&permissions.allowLyrics)push();}).observe(lyric,{childList:true});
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
      message.rate,message.duration,message.volume,message.private,message.share?.lyric,epoch,finish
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
    items.clear();queueKey='';sharedQueue=null;
    push();
  });
  document.addEventListener('ripple:selection-changed',publisher.request);
  for(const event of ['play','playing','pause','waiting','canplay','seeking','seeked','ratechange',
    'loadedmetadata','durationchange','emptied','ended','volumechange']){
    audio.addEventListener(event,publisher.request);
  }
  window.addEventListener('ripple:appearance',publisher.request);
  // Event-driven for changes. This check corrects drift and PCM suspension.
  setInterval(publisher.request,2000);
  push(true);

  function applyStatus(status) {
    if (!status) return;
    if(!status.enabled){
      for(const key of Object.keys(permissions)){permissions[key]=false;document.getElementById(key).checked=false;}
      document.getElementById('remoteQr').replaceChildren();
      document.getElementById('remoteUrl').textContent='';
    }
    enabled=!!status.enabled;resetSharing();push(true);
    document.getElementById('remoteStatus').textContent = status.enabled ? '已开启' : '未开启';
    document.getElementById('remoteToggle').textContent = status.enabled ? '关闭遥控' : '开启遥控';
    document.getElementById('remoteShare').hidden = !status.enabled;
    document.getElementById('remoteCopy').hidden = !status.enabled;
    if (status.enabled) {
      document.getElementById('remoteQr').innerHTML = status.qr || '';
      document.getElementById('remoteUrl').textContent = status.url || '';
    }
  }
  document.addEventListener('DOMContentLoaded', () => {
    const toggle = document.getElementById('remoteToggle');
    if (!toggle) return;
    setupSharing();
    void window.ripple.remoteControlStatus?.().then(applyStatus).catch(() => {});
    toggle.addEventListener('click', async () => {
      toggle.disabled=true;
      try{
        const current=await window.ripple.remoteControlStatus();
        if(current.enabled){enabled=false;resetSharing();push(true);}
        const next=current.enabled?await window.ripple.remoteControlDisable():await window.ripple.remoteControlEnable();
        applyStatus(next);
        toast(next.enabled?'手机遥控已开启，扫码即可连接':current.enabled?'手机遥控已关闭':'暂时无法开启手机遥控');
      }catch{toast('连接状态暂时不可用');}
      finally{toggle.disabled=false;}
    });
    document.getElementById('remoteCopy').addEventListener('click', async () => {
      const status = await window.ripple.remoteControlStatus();
      if (!status?.url) return;
      try { await navigator.clipboard.writeText(status.url); toast('链接已复制'); }
      catch { toast(`复制失败，链接：${status.url}`); }
    });
  });
})();
