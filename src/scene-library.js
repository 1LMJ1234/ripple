(() => {
  'use strict';
  const STORAGE_KEY = 'ripple-personal-atmospheres';
  const LIMIT = 12;
  const ranges = { intensity: [0, 100], response: [10, 100], glow: [0, 100], density: [30, 160], hue: [0, 360] };
  let entries = [];
  let previous = null;
  let boundLook = null;
  let editingId = '';
  let ready = false;
  let refreshFrame = 0;
  const clamp = (value, min, max, fallback) => Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;

  function normalize(raw) {
    raw = window.ExpansionCatalog.migrate(raw);
    if (!raw || !Object.hasOwn(SCENE_LABELS, raw.scene)
      || !Object.hasOwn(THEMES, raw.theme) || !Object.hasOwn(ATMOSPHERE_LABELS, raw.atmosphere)) return null;
    const result = { scene: raw.scene, theme: raw.theme, atmosphere: raw.atmosphere, tune: {} };
    for (const [key, [min, max]] of Object.entries(ranges)) result[key] = clamp(raw[key], min, max, state[key]);
    for (const scope of [raw.scene, `atm:${raw.atmosphere}`]) {
      result.tune[scope] = {};
      for (const def of TUNE_DEFS[scope] || []) {
        result.tune[scope][def.key] = clamp(raw.tune?.[scope]?.[def.key], def.min, def.max, def.def);
      }
    }
    if (raw.scene === 'cyber') {
      result.cyberCam = ['orbit', 'top', 'low', 'dolly', 'free'].includes(raw.cyberCam) ? raw.cyberCam : 'orbit';
      result.cyberPalette = Object.hasOwn(CYBER_PALETTES, raw.cyberPalette) ? raw.cyberPalette : 'nocturne';
      result.cyberColors = [0, 1, 2].map(i => /^#[0-9a-f]{6}$/i.test(raw.cyberColors?.[i]) ? raw.cyberColors[i] : ['#4a236e', '#ca69b4', '#f5eaff'][i]);
    }
    return result;
  }

  function capture() { return normalize(state); }

  function persist(next) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      entries = next;
      window.ExperienceTools?.schemesChanged();
      if (editingId && !entries.some(entry => entry.id === editingId)) endEdit(false);
      render();
      return true;
    } catch {
      toast('方案未能保存，存储空间不足；请先导出设置或清理缓存后重试');
      return false;
    }
  }

  function render() {
    const list = $('#personalAtmospheres');
    const scrollTop = list.scrollTop;
    list.replaceChildren();
    for (const entry of entries) {
      const row = document.createElement('div');
      row.className = 'personal-atmosphere-row';
      const apply = document.createElement('button');
      apply.type = 'button';
      apply.className = 'personal-atmosphere-apply';
      apply.dataset.atmosphereId = entry.id;
      const swatch = document.createElement('i');
      swatch.setAttribute('aria-hidden', 'true');
      const palette = THEMES[entry.look.theme];
      swatch.style.background = `linear-gradient(135deg, ${palette.accent}, ${palette.accent2})`;
      const text = document.createElement('span');
      const title = document.createElement('strong');
      title.textContent = entry.name;
      const detail = document.createElement('small');
      detail.textContent = `${SCENE_LABELS[entry.look.scene]} · ${ATMOSPHERE_LABELS[entry.look.atmosphere]}`;
      text.append(title, detail);
      apply.append(swatch, text);
      apply.title = `应用「${entry.name}」`;
      apply.addEventListener('click', () => applyEntry(entry));
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'personal-atmosphere-edit';
      edit.textContent = '编辑';
      edit.setAttribute('aria-label', `编辑方案「${entry.name}」`);
      edit.addEventListener('click', () => {
        editingId = entry.id;
        $('#personalAtmosphereName').value = entry.name;
        syncEditor();
        $('#personalAtmosphereName').focus();
        $('#personalAtmosphereName').select();
      });
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'personal-atmosphere-remove';
      remove.textContent = '×';
      remove.setAttribute('aria-label', `删除方案「${entry.name}」`);
      remove.title = '删除方案（可撤销）';
      remove.addEventListener('click', () => {
        const index = entries.indexOf(entry);
        if (!persist(entries.filter(item => item.id !== entry.id))) return;
        toast(`已删除「${entry.name}」`, { actionLabel: '撤销', action: () => {
          if (entries.length >= LIMIT) return toast('方案已满，暂时无法恢复');
          if (entries.some(item => item.id === entry.id)) return;
          const next = [...entries];
          next.splice(Math.min(index, next.length), 0, entry);
          persist(next);
        } });
        ($('#personalAtmospheres button') || $('#personalAtmosphereName')).focus();
      });
      row.append(apply, edit, remove);
      list.append(row);
    }
    $('#personalAtmosphereCount').textContent = `${entries.length} / ${LIMIT}`;
    $('#personalAtmosphereEmpty').hidden = entries.length > 0;
    list.scrollTop = scrollTop;
    syncEditor();
    syncNow();
  }

  function syncEditor() {
    const entry = entries.find(item => item.id === editingId);
    $('#personalAtmosphereEditTools').hidden = !entry;
    $('#savePersonalAtmosphere').textContent = entry ? '保存名称' : '保存当前';
    $('#personalAtmosphereName').setAttribute('aria-label', entry ? '编辑氛围方案名称' : '氛围方案名称');
    $('#personalAtmosphereEditHint').textContent = entry ? `正在编辑「${entry.name}」。更新参数会使用当前画面的搭配。` : '';
    $$('.personal-atmosphere-row').forEach(row => row.classList.toggle('editing', row.querySelector('[data-atmosphere-id]').dataset.atmosphereId === editingId));
  }

  function endEdit(focus = true) {
    editingId = '';
    $('#personalAtmosphereName').value = '';
    syncEditor();
    if (focus) $('#personalAtmosphereName').focus();
  }

  function commitEdit(updateLook = false) {
    const entry = entries.find(item => item.id === editingId);
    if (!entry) return;
    const name = $('#personalAtmosphereName').value.trim().slice(0, 24);
    if (!name) return toast('方案名称不能为空');
    if (entries.some(item => item.id !== entry.id && item.name.toLocaleLowerCase() === name.toLocaleLowerCase())) return toast('这个名字已经使用，请换一个名字');
    const replacement = { ...entry, name, look: updateLook ? capture() : entry.look };
    if (!persist(entries.map(item => item.id === entry.id ? replacement : item))) return;
    endEdit();
    toast(updateLook ? `已更新「${name}」的名称与参数` : `已改名为「${name}」`, { actionLabel: '撤销', action: () => {
      if (!entries.some(item => item.id === entry.id)) return;
      if (persist(entries.map(item => item.id === entry.id ? entry : item))) toast('已恢复修改前的方案');
    } });
  }

  function save() {
    if (editingId) { commitEdit(); return; }
    const input = $('#personalAtmosphereName');
    const name = input.value.trim().slice(0, 24);
    if (!name) { toast('先为这套氛围起个名字'); input.focus(); return; }
    if (entries.length >= LIMIT) return toast('最多保存 12 套方案，请先移除不再使用的方案');
    if (entries.some(entry => entry.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      toast('这个名字已经使用，请换一个名字'); input.focus(); return;
    }
    if (persist([...entries, { id: crypto.randomUUID(), name, look: capture() }])) {
      input.value = '';
      toast(`已保存「${name}」，重启后仍可使用`);
    }
  }

  function writeVisualParameters() {
    for (const key of Object.keys(ranges)) localStorage.setItem(`ripple-${key}`, state[key]);
    localStorage.setItem('ripple-tune', JSON.stringify(state.tune));
    localStorage.setItem('ripple-cyber-cam', state.cyberCam);
    localStorage.setItem('ripple-cyber-palette', state.cyberPalette);
    localStorage.setItem('ripple-cyber-colors', JSON.stringify(state.cyberColors));
  }

  function restore(look, persist = true) {
    const safe = normalize(look);
    if (!safe) return;
    for (const key of Object.keys(ranges)) {
      state[key] = safe[key];
      const input = $(`#${key}`);
      input.value = safe[key];
      $(`#${key}Value`).textContent = `${safe[key]}${key === 'hue' ? '°' : '%'}`;
      syncRange(input);
    }
    for (const [scope, values] of Object.entries(safe.tune)) state.tune[scope] = { ...values };
    if (safe.scene === 'cyber') {
      state.cyberCam = safe.cyberCam;
      state.cyberPalette = safe.cyberPalette;
      state.cyberColors = [...safe.cyberColors];
    }
    if (persist) writeVisualParameters();
    $$('#ambientPresets button').forEach(button => button.classList.remove('active'));
    document.body.classList.toggle('reduced-motion', state.intensity === 0);
    applyTheme(safe.theme, persist);
    applyHue();
    setScene(safe.scene, false, persist);
    setAtmosphere(safe.atmosphere, false, persist);
    renderTunePanel();
    syncToggleButtons();
    scheduleFocusVisibilityCheck();
    syncNow();
  }

  function restoreBoundLook() {
    if (!boundLook) return;
    const { look, tune, cyberCam, cyberPalette, cyberColors } = boundLook;
    boundLook = null;
    Object.assign(state, { tune, cyberCam, cyberPalette, cyberColors });
    window.ExperienceTools.automatic(() => restore(look, false));
  }

  function adoptBoundLook() {
    if (!boundLook) return;
    boundLook = null;
    writeVisualParameters();
    for (const key of ['theme', 'scene', 'atmosphere']) localStorage.setItem(`ripple-${key}`, state[key]);
  }

  function applyEntry(entry, options = {}) {
    if (options.automatic) {
      boundLook ??= { look: capture(), tune: state.tune, cyberCam: state.cyberCam,
        cyberPalette: state.cyberPalette, cyberColors: state.cyberColors };
      state.tune = { ...boundLook.tune };
      restore(entry.look, false);
      return;
    }
    window.ExperienceTools.manualVisual();
    const current = capture();
    if (JSON.stringify(current) === JSON.stringify(entry.look)) {
      toast(`当前已是「${entry.name}」`);
      return;
    }
    previous = current;
    window.ExperienceTools.automatic(() => restore(entry.look));
    toast(`已应用「${entry.name}」${state.wallpaperLayerMode === 'wallpaper' ? '；仅壁纸模式下需开启 Ripple 动效才能看到场景' : ''}`);
  }

  function syncNow() {
    if (!ready) return;
    const current = JSON.stringify(capture());
    $$('#personalAtmospheres [data-atmosphere-id]').forEach(button => {
      const entry = entries.find(item => item.id === button.dataset.atmosphereId);
      button.setAttribute('aria-pressed', String(JSON.stringify(entry?.look) === current));
    });
    $('#restorePreviousAtmosphere').disabled = !previous;
  }

  function sync() {
    if (!ready || refreshFrame) return;
    refreshFrame = requestAnimationFrame(() => { refreshFrame = 0; syncNow(); });
  }

  function filterScenes() {
    if (!ready) return;
    const query = $('#sceneSearch').value.normalize('NFKC').trim().toLocaleLowerCase();
    const terms=query.split(/\s+/u).filter(Boolean);
    const category = $('#sceneCategories')?.dataset.category || '全部';
    let visible = 0, last = null;
    $$('.scene-grid .scene').forEach(button => {
      const item = window.SceneRegistry?.byId.get(button.dataset.scene);
      const searchable=[item?.name,item?.description,item?.words,item?.category,item?.modeOnly?'场景舞台 歌词':'动态背景',button.dataset.scene].join(' ').normalize('NFKC').toLocaleLowerCase();
      const matches=(category==='全部'||item?.category===category)&&terms.every(term=>searchable.includes(term));
      button.hidden = !matches;
      if (matches && (!state.sceneFavoritesOnly || state.sceneFavorites.has(button.dataset.scene))) {
        visible++;last=button;
      }
    });
    window.SceneRegistry?.searchMatch(query&&visible===1?last:null);
    $('#sceneSearchEmpty').hidden = visible > 0 || (state.sceneFavoritesOnly && !state.sceneFavorites.size && !query);
    $('#sceneSearchClear').hidden = !query;
    $('.scene-grid').classList.toggle('searching', !!query);
  }

  function init() {
    const saved = readJson(STORAGE_KEY, []);
    const ids = new Set();
    entries = (Array.isArray(saved) ? saved : []).flatMap(entry => {
      const look = normalize(entry?.look);
      const id = typeof entry?.id === 'string' ? entry.id.trim().slice(0, 80) : '';
      if (!look || !id || ids.has(id) || typeof entry.name !== 'string' || !entry.name.trim()) return [];
      ids.add(id);
      return [{ id, name: entry.name.trim().slice(0, 24), look }];
    }).slice(0, LIMIT);
    ready = true;
    $('#savePersonalAtmosphere').addEventListener('click', save);
    $('#updatePersonalAtmosphere').addEventListener('click', () => commitEdit(true));
    $('#cancelPersonalAtmosphereEdit').addEventListener('click', () => endEdit());
    $('#personalAtmosphereName').addEventListener('keydown', event => {
      if (event.key === 'Escape' && editingId && !event.isComposing) {
        event.preventDefault(); event.stopPropagation(); endEdit(); return;
      }
      if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); save(); }
    });
    $('#restorePreviousAtmosphere').addEventListener('click', () => {
      if (!previous) return;
      const target = previous;
      window.ExperienceTools.manualVisual();
      previous = capture();
      window.ExperienceTools.automatic(() => restore(target));
      toast('已回到切换前的氛围；再次点击可对比两套效果');
    });
    $('#sceneSearch').addEventListener('input', filterScenes);
    $('#sceneSearchClear').addEventListener('click', () => {
      $('#sceneSearch').value = ''; filterScenes(); $('#sceneSearch').focus();
    });
    $('#effectPanel').addEventListener('input', sync);
    $('#effectPanel').addEventListener('click', sync);
    render();
    filterScenes();
  }
  window.SceneLibrary = { init, sync, filterScenes, capture, normalize, restoreBoundLook, adoptBoundLook,
    list: () => entries.map(entry => ({ id: entry.id, name: entry.name })),
    get: id => entries.find(entry => entry.id === id),
    apply: (id, options) => { const entry = entries.find(item => item.id === id); if (entry) applyEntry(entry, options); return Boolean(entry); }
  };
})();
