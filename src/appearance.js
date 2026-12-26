(() => {
  'use strict';
  const key = 'ripple-theme-preference';
  const paletteKey = 'ripple-theme';
  const system = matchMedia('(prefers-color-scheme: dark)');
  const valid = value => ['light','dark','system'].includes(value);
  const saved = localStorage.getItem(key);
  // Old Ripple only had dark palettes. Do not write this fallback on
  // startup. A first-run user's default light UI has no saved palette yet.
  let preference = valid(saved) ? saved : localStorage.getItem(paletteKey) ? 'dark' : 'light';
  function savePalette(value) {
    // The first palette chosen on a new profile must not turn that profile
    // into a legacy dark-only profile on the next launch.
    if (preference === 'light' && localStorage.getItem(key) !== preference) localStorage.setItem(key, preference);
    localStorage.setItem(paletteKey, value);
  }
  let resolved = 'light';
  function apply() {
    resolved = preference === 'system' ? (system.matches ? 'dark' : 'light') : preference;
    document.documentElement.dataset.theme = resolved;
    document.documentElement.style.colorScheme = resolved;
    document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', resolved);
    document.querySelectorAll('[data-appearance]').forEach(b => {
      b.classList.toggle('active', b.dataset.appearance === preference);
      b.setAttribute('aria-pressed', String(b.dataset.appearance === preference));
    });
    dispatchEvent(new CustomEvent('ripple:appearance', { detail: { themePreference: preference, resolvedTheme: resolved } }));
  }
  function set(value) {
    if (!valid(value)) return;
    // Clicking the initial choice still makes it an explicit preference.
    if (localStorage.getItem(key) !== value) localStorage.setItem(key, value);
    if (value === preference) return;
    preference = value;
    apply();
    window.ripple?.appearanceSave?.(value);
    // 主题切换：光尘从被选中的那颗外观按钮散开，颜色取新主题里的强调色。
    window.ParticleMotes?.burstAt(
      document.querySelector(`[data-appearance="${value}"]`) || document.querySelector('[data-appearance]'),
      'theme'
    );
  }
  system.addEventListener('change', () => { if (preference === 'system') apply(); });
  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-appearance]').forEach(b => b.addEventListener('click', () => set(b.dataset.appearance)));
    apply();
    window.ripple?.appearanceSave?.(preference);
  });
  window.Appearance = { set, savePalette, get preference() { return preference; }, get resolved() { return resolved; } };
  apply();
})();
