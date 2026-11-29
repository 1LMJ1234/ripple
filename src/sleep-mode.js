(() => {
  'use strict';
  // 睡前模式：一键组合 定时关闭(30分钟) + 细雨白噪(叠加) + 深夜 EQ；再次点击按快照还原。
  const active = { on: false, snapshot: null };

  function snapshot() {
    return {
      noiseEnabled: state.noiseEnabled === true,
      noisePreset: state.noisePreset,
      noiseMode: state.noiseMode,
      eqPreset: state.eqPreset,
      sleep: state.sleep ? JSON.parse(JSON.stringify(state.sleep)) : { mode: 'off', endAt: 0 },
    };
  }

  function sync() {
    document.body.classList.toggle('sleep-mode', active.on);
    document.querySelectorAll('[data-quick-setting="sleepmode"],#sleepModeToggle,#command-sleep-mode').forEach((node) => {
      if (node.matches('[data-quick-setting]')) node.setAttribute('aria-pressed', String(active.on));
      else if (node.id === 'command-sleep-mode') node.setAttribute('aria-selected', String(active.on));
      else node.textContent = active.on ? '关闭睡前模式' : '开启睡前模式';
    });
  }

  function toggle() {
    if (active.on) {
      const snap = active.snapshot;
      if (state.noiseEnabled && !snap.noiseEnabled) stopNoise(true);
      else if (!state.noiseEnabled && snap.noiseEnabled) startNoise();
      if (snap.noiseEnabled) { setNoisePreset(snap.noisePreset); setNoiseMode(snap.noiseMode); }
      setEqPreset(snap.eqPreset);
      setSleepTimer(snap.sleep?.mode === 'time' && snap.sleep.endAt > Date.now() ? String(Math.max(1, Math.round((snap.sleep.endAt - Date.now()) / 60000))) : snap.sleep?.mode === 'end' ? 'end' : '0');
      active.on = false;
      active.snapshot = null;
      toast('已退出睡前模式，声音设置已还原');
    } else {
      active.snapshot = snapshot();
      if (!state.noiseEnabled) { setNoisePreset('rain'); startNoise(); }
      setNoiseMode('mix');
      setEqPreset('sleep');
      setSleepTimer('30');
      active.on = true;
      toast('睡前模式已开启：30 分钟后定时关闭 · 细雨叠加 · 深夜 EQ');
    }
    sync();
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('sleepModeToggle')?.addEventListener('click', toggle);
    sync();
  });

  window.SleepMode = { toggle, inspect: () => ({ on: active.on }) };
})();
