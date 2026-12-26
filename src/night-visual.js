/* Night is a multiplier on rendered visuals only. Daytime controls are never rewritten. */
(() => {
  'use strict';
  const key = 'ripple-night-visual-v1';
  const defaults = {automatic:false, start:'22:00', end:'07:00', brightness:65, camera:50, particles:50};
  const valid = time => typeof time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time);
  function normalize(raw) {
    const prefs = {...defaults};
    if (!raw || typeof raw !== 'object') return prefs;
    if (valid(raw.start) && valid(raw.end) && raw.start !== raw.end) {
      prefs.start = raw.start;
      prefs.end = raw.end;
      prefs.automatic = raw.automatic === true;
    }
    for (const name of ['brightness','camera','particles']) {
      if (Number.isFinite(raw[name])) prefs[name] = Math.min(100,Math.max(name === 'brightness' ? 35 : 0,Math.round(raw[name])));
    }
    return prefs;
  }
  function at(now, time) {
    const date = new Date(now);
    const [hours,minutes] = time.split(':').map(Number);
    date.setHours(hours,minutes,0,0);
    return date;
  }
  function schedule(now,prefs) {
    if (!prefs.automatic) return {active:false,next:null};
    const start = at(now,prefs.start), end = at(now,prefs.end);
    const active = start < end ? now >= start && now < end : now >= start || now < end;
    const next = active ? end : start;
    if (+next <= now) next.setDate(next.getDate()+1);
    return {active,next:+next};
  }
  function resolve(now,prefs,override) {
    const plan = schedule(now,prefs);
    const temporary = override && (override.until === null || now < override.until) ? override : null;
    const active = temporary ? temporary.active : plan.active;
    return {active,temporary,next:plan.next,brightness:active ? prefs.brightness/100 : 1,
      camera:active ? prefs.camera/100 : 1,particles:active ? prefs.particles/100 : 1};
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {normalize,schedule,resolve};
    return;
  }
  const get = id => document.getElementById(id);
  const menu = get('nightMenu'), trigger = get('nightQuick'), shade = get('nightShade');
  const automatic = get('nightAutomatic'), start = get('nightStart'), end = get('nightEnd');
  const levels = [...document.querySelectorAll('[data-night-level]')];
  const choices = [...document.querySelectorAll('.night-choice')];
  let prefs;
  try { prefs = normalize(JSON.parse(localStorage.getItem(key))); } catch { prefs = normalize(); }
  let current = resolve(Date.now(),prefs), frame = 0, timer = 0;
  const values = {brightness:current.brightness,camera:current.camera,particles:current.particles};
  const clock = stamp => new Date(stamp).toTimeString().slice(0,5);
  function applyLight() {
    shade.style.setProperty('--night-shade',String(1-values.brightness));
    const stage = get('playerView');
    stage.toggleAttribute('data-night-light',values.brightness < 1);
    if (values.brightness < 1) stage.style.setProperty('--night-light',String(values.brightness));
    else stage.style.removeProperty('--night-light');
  }
  function fade() {
    cancelAnimationFrame(frame);
    const from = {...values}, born = performance.now();
    function tick(now) {
      const t = Math.min(1,Math.max(0,(now-born)/850));
      const eased = t*t*(3-2*t);
      for (const name of Object.keys(values)) {
        values[name] = t === 1 ? current[name] : from[name]+(current[name]-from[name])*eased;
      }
      if (from.brightness !== current.brightness) applyLight();
      frame = t === 1 ? 0 : requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
  }
  function status() {
    const {active,temporary,next} = current;
    if (temporary) {
      const until = temporary.until ? clock(temporary.until)+' 恢复计划' : '退出应用后恢复';
      return (active?'临时夜间':'临时日常')+' · '+until;
    }
    if (!next) return '日常画面 · 自动切换已关闭';
    return (active?'夜间画面 · ':'日常画面 · ')+clock(next)+(active?' 恢复日常':' 开启夜间');
  }
  function paint() {
    const label = status(), {active,temporary} = current;
    trigger.title = '夜间画面快调 · '+label;
    trigger.setAttribute('aria-label', trigger.title);
    trigger.classList.toggle('active',active);
    for (const row of choices) {
      row.querySelector('p').textContent = label;
      row.querySelector('[data-night-toggle]').textContent = active?'恢复日常':'开启夜间';
      row.querySelector('[data-night-follow]').hidden = !temporary || !prefs.automatic;
      row.querySelector('select').hidden = !prefs.automatic;
    }
    for (const input of levels) {
      input.value = prefs[input.dataset.nightLevel];
      input.style.setProperty('--range', ((input.valueAsNumber-input.min)/(input.max-input.min))*100+'%');
      input.previousElementSibling.querySelector('output').value = input.value+'%';
      input.setAttribute('aria-valuetext',input.value+'%');
    }
  }
  function refresh(override = current.temporary) {
    const now = Date.now();
    const previous = current;
    current = resolve(now,prefs,override);
    if (Object.keys(values).some(name => previous[name] !== current[name])) fade();
    paint();
    clearTimeout(timer);
    // A wall-clock recheck handles sleep, local clock corrections and timezone changes.
    if (current.next) timer = setTimeout(()=>refresh(),Math.max(50,Math.min(60000,current.next-now+10)));
  }
  function save() {
    try { localStorage.setItem(key,JSON.stringify(prefs)); }
    catch { warn('无法保存偏好，本次设置仅在退出前有效。'); }
  }
  function warn(text) {
    const warning = get('nightWarning');
    warning.hidden = !text;
    warning.textContent = text;
  }
  function setSchedule() {
    if (!valid(start.value) || !valid(end.value) || start.value === end.value) {
      warn('请填写不同的开始和结束时间。有效时段仍为 '+prefs.start+' 至 '+prefs.end+'。');
      automatic.checked = prefs.automatic;
      return;
    }
    warn('');
    Object.assign(prefs,{automatic:automatic.checked,start:start.value,end:end.value});
    save();
    refresh(null);
  }
  function limit(mode) {
    return mode === 'session' ? null : schedule(Date.now(),prefs).next;
  }
  for (const row of choices) {
    row.innerHTML = '<p role="status"></p><div><button type="button" data-night-toggle></button>'+
      '<select aria-label="临时调整有效期"><option value="next">到下次切换</option><option value="session">到退出应用</option></select>'+
      '<button type="button" data-night-follow>跟随计划</button></div>';
    const select = row.querySelector('select'), toggle = row.querySelector('[data-night-toggle]');
    toggle.onclick = () => refresh(!prefs.automatic && current.active ? null :
      {active:!current.active,until:limit(select.value)});
    row.querySelector('[data-night-follow]').onclick = () => {
      refresh(null);
      toggle.focus({preventScroll:true});
    };
    select.onchange = () => {
      for (const other of choices) other.querySelector('select').value = select.value;
      if (current.temporary) refresh({active:current.active,until:limit(select.value)});
    };
  }
  automatic.checked = prefs.automatic;
  start.value = prefs.start; end.value = prefs.end;
  for (const input of [automatic,start,end]) input.onchange = setSchedule;
  for (const input of levels) {
    input.oninput = () => {
      prefs[input.dataset.nightLevel] = input.valueAsNumber;
      refresh();
    };
    input.onchange = save;
  }
  function place() {
    const bounds = trigger.getBoundingClientRect();
    // The same button can sit at the bottom of the navigation rail.
    SurfaceGeometry.place(menu,bounds,{width:344,edge:12,
      preferred:bounds.top>innerHeight/2?'above':'below'});
  }
  const menuSize=new ResizeObserver(()=>{if(menu.matches(':popover-open'))place()});
  menuSize.observe(menu.querySelector('.night-choice'));
  menu.addEventListener('beforetoggle',event=>{if (event.newState === 'open') place();});
  menu.addEventListener('toggle',event=>{
    if (event.newState === 'open') {
      place();
      menu.querySelector('[data-night-toggle]').focus({preventScroll:true});
    }
  });
  menu.addEventListener('keydown',event=>{
    if (event.key === 'Tab') trapOverlayFocus(event,menu);
    if (event.key === 'Escape' && !menu.querySelector('select:open')) {
      event.preventDefault();
      menu.hidePopover();
      trigger.focus({preventScroll:true});
    }
  });
  get('nightMore').onclick = () => {
    menu.hidePopover();
    UiLayout.openDestination('visual:#nightVisualSettings',{origin:trigger});
  };
  window.addEventListener('resize',()=>{if(menu.matches(':popover-open'))place();});
  for (const name of ['focus','pageshow']) window.addEventListener(name,()=>refresh());
  document.addEventListener('visibilitychange',()=>{if (!document.hidden) refresh();});
  window.NightVisual = Object.freeze({
    get camera(){return values.camera;}, get brightness(){return values.brightness;},
    get particles(){return values.particles;},
    inspect:()=>({...current,...values,temporary:current.temporary&&{...current.temporary},prefs:{...prefs}}),
    refresh:()=>refresh()
  });
  applyLight();
  refresh();
})();
