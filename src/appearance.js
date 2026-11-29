(() => {
  'use strict';
  const key = 'ripple-theme-preference';
  const system = matchMedia('(prefers-color-scheme: dark)');
  let preference = localStorage.getItem(key);
  // Old Ripple had only dark ambient palettes. Keep that explicit selection.
  if (!['light','dark','system'].includes(preference)) preference = localStorage.getItem('ripple-theme') ? 'dark' : 'light';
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
    if (!['light','dark','system'].includes(value)) return;
    if (value === preference) return;
    preference = value;
    localStorage.setItem(key, value);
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
  window.Appearance = { set, get preference() { return preference; }, get resolved() { return resolved; } };
  apply();
})();
