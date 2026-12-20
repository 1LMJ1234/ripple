(() => {
  'use strict';
  // 倍速播放：transport 按钮循环切换；preservesPitch 保持音调。无缝 PCM 路径不受 rate 影响（按钮提示已注明）。
  const RATES = [1, 1.25, 1.5, 2, 0.75];
  const KEY = 'ripple-playback-rate';
  let index = 0;

  const label = (rate) => `${rate}×`;
  function apply(rate, announce = true) {
    try {
      if(audio.defaultPlaybackRate!==rate)audio.defaultPlaybackRate=rate;
      if(audio.playbackRate!==rate)audio.playbackRate=rate;
      if ('preservesPitch' in audio) audio.preservesPitch = true;
    } catch {}
    const button = document.getElementById('playbackRate');
    if (button) {
      button.textContent = label(rate);
      button.setAttribute('aria-pressed', String(rate !== 1));
    }
    if (announce && rate !== 1) toast(`播放倍速 ${label(rate)}`);
  }

  const live=()=>!!state.tracks[state.current]?.live;
  function sync(){
    const button=document.getElementById('playbackRate');
    if(!button)return;
    button.disabled=live();
    button.title=live()?'电台按直播速度播放':'切换播放倍速，切换电台时保留原设置';
    apply(live()?1:RATES[index],false);
  }
  function cycle() {
    if(live())return;
    index = (index + 1) % RATES.length;
    const rate = RATES[index];
    localStorage.setItem(KEY, String(rate));
    apply(rate);
  }

  document.addEventListener('DOMContentLoaded', () => {
    const button = document.getElementById('playbackRate');
    if (!button) return;
    const saved = Number(localStorage.getItem(KEY));
    index = Math.max(0, RATES.indexOf(Number.isFinite(saved) && RATES.includes(saved) ? saved : 1));
    sync();
    audio.addEventListener('loadedmetadata',sync);
    button.addEventListener('click', cycle);
  });

  window.PlaybackRate = { cycle, sync, inspect: () => ({ rate: Number(audio.playbackRate) || 1 }) };
})();
