(async () => {
  const checks = [], samples = {}, rendererErrors = [];
  const assert = (value, message) => { if (!value) throw Error(message); checks.push(message); };
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const $ = selector => document.querySelector(selector);
  const onError = event => rendererErrors.push(event.message || String(event.reason));
  window.addEventListener('error', onError); window.addEventListener('unhandledrejection', onError);
  const originalHidden = Object.getOwnPropertyDescriptor(document, 'hidden');
  let visibilityOverridden = false;
  function sample(id) {
    const node = $('#' + id), trigger = $(id === 'noiseMenu' ? '#noiseQuick' : '#sleepTimer');
    const anchor = trigger.getBoundingClientRect(), r = node.getBoundingClientRect();
    const edge = 16, ceiling = 68, gap = 10;
    const expectedLeft = Math.max(edge, Math.min(anchor.right - r.width, innerWidth - r.width - edge));
    const expectedTop = Math.max(ceiling, Math.min(node.dataset.placement === 'above' ? anchor.top - r.height - gap : anchor.bottom + gap, innerHeight - r.height - edge));
    return { x: r.x, y: r.y, width: r.width, height: r.height, anchorX: anchor.x, anchorY: anchor.y, right: r.right, bottom: r.bottom, dx: Math.abs(r.x - expectedLeft), dy: Math.abs(r.y - expectedTop), open: !node.hidden && node.matches(':popover-open'), pending: UiTransportMenus.status().pending };
  }
  async function sampleFrames(id, duration = 590) {
    // Give the mutation observer a turn to enqueue its positioning callback
    // ahead of this observer. Subsequent samples read the same rendered frame.
    await wait(0);
    const result = [], started = performance.now();
    do { await nextFrame(); result.push(sample(id)); } while (performance.now() - started < duration);
    return result;
  }
  function verifyFollow(values, label, requireTravel = true) {
    assert(values.length >= 3 && values.every(value => value.open), label + ': menu stays open throughout movement');
    // The menu's deliberate entrance translate is at most 3 CSS pixels.
    const tolerance = 1 / devicePixelRatio + .55;
    assert(values.every(value => value.dx <= tolerance && value.dy <= 3 + tolerance), label + ': popup follows its current trigger within native pixel rounding and entrance motion');
    assert(values.every(value => value.x >= 15 && value.right <= innerWidth - 15 && value.y >= 67 && value.bottom <= innerHeight - 15), label + ': menu remains inside viewport');
    if (requireTravel) assert(Math.max(...values.map(value => value.anchorY)) - Math.min(...values.map(value => value.anchorY)) > 3 || Math.max(...values.map(value => value.anchorX)) - Math.min(...values.map(value => value.anchorX)) > 3, label + ': check covers actual moving controls');
  }
  try {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
    state.autoHide = false; state.comfortMotion = false; state.intensity = 85; syncComfortMotion();
    closePanel(); closePlayQueue(); UiTransportMenus.dismiss(false); setFocusHidden(false);
    switchView('player', { transition: false }); setMode('immersive');
    await wait(750);
    assert(motionAllowed(), 'native renderer allows the mode animation under test');

    setMode('lite'); await wait(55); $('#noiseMenu').hidden = false;
    samples.openDuring = await sampleFrames('noiseMenu');
    verifyFollow(samples.openDuring, 'open white noise during mode switch');
    await wait(150);
    assert(!UiTransportMenus.status().pending, 'static white noise menu leaves no positioning RAF');

    setMode('immersive');
    samples.outbound = await sampleFrames('noiseMenu', 95);
    setMode('lite');
    samples.return = await sampleFrames('noiseMenu');
    verifyFollow(samples.outbound, 'outbound mode movement'); verifyFollow(samples.return, 'interrupted return movement');
    await wait(150);
    assert(!UiTransportMenus.status().pending && UiMotion.status().active === 0, 'reversal releases positioning and mode animations');

    UiTransportMenus.dismiss(false); $('#sleepMenu').hidden = false; await wait(200);
    setMode('immersive'); samples.timer = await sampleFrames('sleepMenu');
    verifyFollow(samples.timer, 'sleep timer mode movement');
    await wait(150); assert(!UiTransportMenus.status().pending, 'static timer leaves no positioning RAF');

    const materials = {};
    for (const material of ['default', 'frosted', 'liquid']) {
      applyMaterial(material); await wait(380); materials[material] = sample('sleepMenu');
      assert(materials[material].open && !UiTransportMenus.status().pending, material + ': timer remains open and positioning settles');
    }
    for (const material of ['frosted', 'liquid']) assert(['x','y','width','height','anchorX','anchorY'].every(key => Math.abs(materials[material][key] - materials.default[key]) <= 1 / devicePixelRatio + .1), material + ': glass changes no menu or trigger geometry');
    samples.materials = materials;

    setMode('lite'); await wait(65);
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); visibilityOverridden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    assert(!UiTransportMenus.status().pending, 'simulated hidden renderer cancels pending positioning immediately');
    await wait(100);
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
    samples.visibilityResume = await sampleFrames('sleepMenu', 220);
    verifyFollow(samples.visibilityResume, 'visibility resume', false);
    await wait(200); assert(!UiTransportMenus.status().pending, 'resumed static menu releases positioning RAF');
    if (originalHidden) Object.defineProperty(document, 'hidden', originalHidden); else delete document.hidden;
    visibilityOverridden = false; document.dispatchEvent(new Event('visibilitychange'));

    UiTransportMenus.dismiss(false); await nextFrame();
    assert(!UiTransportMenus.menuOpen() && !UiTransportMenus.status().pending && UiTransportMenus.inspect().every(menu => !menu.open && menu.hidden), 'dismissal clears top layers and pending work');
    assert(rendererErrors.length === 0, 'no renderer errors or unhandled rejections during popover regression');
    return { ok: true, checks, samples, rendererErrors, conditions: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio, native: true, visibilityTest: 'simulated document hidden property and visibilitychange in native renderer' } };
  } catch (error) { return { ok: false, checks, samples, rendererErrors, error: error.stack }; }
  finally {
    if (visibilityOverridden) { if (originalHidden) Object.defineProperty(document, 'hidden', originalHidden); else delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); }
    UiTransportMenus.dismiss(false);
    window.removeEventListener('error', onError); window.removeEventListener('unhandledrejection', onError);
  }
})()
