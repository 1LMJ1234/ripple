(() => {
  'use strict';
  // Sleep is a temporary listening session. Keep the normal EQ, mix and
  // previous timer off the write path even if the app exits unexpectedly.
  let previous = null;
  function snapshot() {
    return {
      noiseEnabled: state.noiseEnabled === true,
      mix: AmbientMixer.snapshot(),
      noiseMode: state.noiseMode,
      eq: Equalizer.snapshot(),
      sleep: state.sleep ? JSON.parse(JSON.stringify(state.sleep)) : { mode:'off', endAt:0 }
    };
  }
  function sync() {
    const active = !!previous;
    document.body.classList.toggle('sleep-mode', active);
    document.querySelectorAll('[data-quick-setting="sleepmode"],#sleepModeToggle,#command-sleep-mode').forEach(node => {
      if (node.matches('[data-quick-setting]')) node.setAttribute('aria-pressed', String(active));
      else if (node.id === 'command-sleep-mode') node.setAttribute('aria-selected', String(active));
      else node.textContent = active ? '关闭睡前模式' : '开启睡前模式';
    });
  }
  function leave({manual=false, keepAmbience=false}={}) {
    if (!previous) return;
    const snap = previous;
    previous = null;
    try {
      if (keepAmbience && state.noiseEnabled) {
        // The user asked to keep this exact sound playing. The mix editor
        // returns to the pre-sleep selection when they stop the ambience.
        AmbientMixer.restoreOnStop(snap.mix,snap.noiseMode);
      } else {
        if (state.noiseEnabled && (!manual || !snap.noiseEnabled)) {
          AmbientMixer.stop(manual,!manual);
        }
        AmbientMixer.apply(snap.mix);
        AmbientMixer.setMode(snap.noiseMode);
        if (manual && !state.noiseEnabled && snap.noiseEnabled) void startNoise();
      }
    } finally {
      try {Equalizer.restore(snap.eq,{record:false});}
      finally {state.sleepModeActive = false;}
    }
    // Only the explicit toggle may bring back a previous timer or audio.
    if (manual) ListeningTimer.restore(snap.sleep);
    sync();
  }
  function toggle() {
    if (previous) {
      leave({manual:true});
      toast('已退出睡前模式，声音设置已还原');
      return;
    }
    previous = snapshot();
    state.sleepModeActive = true;
    try {
      if (!state.noiseEnabled) {setNoisePreset('rain');void startNoise();}
      setNoiseMode('mix');
      Equalizer.select('sleep',{record:false});
      setSleepTimer('30',{scope:'all'});
    } catch (error) {
      leave({manual:true});
      throw error;
    }
    toast('睡前模式已开启，30 分钟后停止 · 环境声叠加 · 深夜 EQ');
    sync();
  }
  document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('sleepModeToggle')?.addEventListener('click',toggle);
    sync();
  });
  window.addEventListener('pagehide', () => leave());
  window.SleepMode = {toggle, finish:keepAmbience=>leave({keepAmbience}), inspect:()=>({on:!!previous})};
})();
