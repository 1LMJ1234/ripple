(function (root) {
  'use strict';

  function positionAt(snapshot, now = Date.now()) {
    if (!snapshot) return 0;
    const start = Number.isFinite(snapshot.position) ? Math.max(0, snapshot.position) : 0;
    const rate = Number.isFinite(snapshot.rate) && snapshot.rate > 0 ? snapshot.rate : 1;
    const running = snapshot.clockRunning ?? snapshot.playing;
    const elapsed = running && Number.isFinite(snapshot.updatedAt)
      ? Math.max(0, now - snapshot.updatedAt) / 1000 : 0;
    const position = start + elapsed * rate;
    return Number.isFinite(snapshot.duration) && snapshot.duration > 0
      ? Math.min(position, snapshot.duration) : position;
  }

  // The media element can still be playing while the PCM engine is paused,
  // or while the next chunk is missing. Extrapolate only a moving clock.
  function sample({media,engine,hasTrack,wanted,position,duration}){
    const buffered=engine?.bufferState;
    const playing=Boolean(hasTrack&&(buffered?!buffered.paused:!media.paused&&!media.ended));
    const clockRunning=Boolean(playing&&(buffered
      ? engine.context?.state==='running'
      : !media.seeking&&media.readyState>=3));
    return {
      playing,clockRunning,
      buffering:Boolean(hasTrack&&wanted&&!clockRunning&&!media.ended),
      rate:buffered?1:media.playbackRate||1,
      position:hasTrack&&Number.isFinite(position)?Math.max(0,position):0,
      duration:hasTrack&&Number.isFinite(duration)?Math.max(0,duration):0
    };
  }

  // A new occurrence gets a fresh opaque key even when its audio is identical.
  // Read the owner again on delivery, before the next scheduled snapshot.
  function selectionKey(owner,mint){
    let last,token;
    return ()=>{
      const next=owner();
      if(token===undefined||last!==next){last=next;token=mint();}
      return token;
    };
  }
  function publisher({read,send,now=Date.now,defer=queueMicrotask}){
    let queued=false,last=null;
    function flush(){
      queued=false;
      const next=read(),at=now();
      if(last&&next.revision===last.revision&&next.art===last.art&&
          next.share?.cover===last.cover){
        const drift=Math.abs(positionAt(last,at)-next.position);
        if(drift<(next.clockRunning ? .16 : .001)&&(!next.clockRunning||at-last.updatedAt<10000))return false;
      }
      const {revision,...message}=next;
      last={revision,updatedAt:at,position:next.position,rate:next.rate,duration:next.duration,
        clockRunning:next.clockRunning,art:next.art,cover:next.share?.cover};
      send(message);
      return true;
    }
    function request(){
      if(queued)return;
      queued=true;
      defer(()=>{if(queued)flush()});
    }
    return {request,flush};
  }
  const api={positionAt,sample,selectionKey,publisher};
  if (typeof module === 'object' && module.exports) module.exports=api;
  else root.PlaybackClock=api;
})(typeof window === 'object' ? window : globalThis);
