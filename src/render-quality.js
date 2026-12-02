(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RenderQuality = api;
})(typeof window === 'object' ? window : globalThis, function () {
  'use strict';

  const budgets = Object.freeze([
    Object.freeze({ detail: 0, effects: 0 }),
    Object.freeze({ detail: 1, effects: 0 }),
    Object.freeze({ detail: 1, effects: 1 }),
    Object.freeze({ detail: 2, effects: 1 }),
    Object.freeze({ detail: 2, effects: 2 })
  ]);
  const defaultStep = 2;
  const maxRecords = 96;
  const expiryMs = 7 * 24 * 60 * 60 * 1000;
  const retryDelayMs = 90000;

  function scope(scene, width, height, dpr, fps, atmosphere, material, reduced) {
    if (!scene || !(width > 0 && height > 0 && dpr > 0 && fps > 0)) return '';
    return [scene, Math.floor(width), Math.floor(height), dpr.toFixed(3), fps,
      atmosphere, material, Number(reduced)].join('|');
  }

  function valid(record, epoch) {
    return record && Number.isInteger(record.step) && budgets[record.step]
      && Number.isFinite(record.checkedAt) && record.checkedAt > 0 && record.checkedAt <= epoch && epoch - record.checkedAt < expiryMs
      && Number.isFinite(record.retryAfter) && record.retryAfter >= 0
      && record.retryAfter <= record.checkedAt + retryDelayMs;
  }

  function create({ saved = [], epoch = Date.now(), write = () => {} } = {}) {
    const entries = Array.isArray(saved) ? saved : [];
    const records = new Map(entries.filter((entry) => Array.isArray(entry) && typeof entry[0] === 'string'
      && entry[0].length > 0 && entry[0].length <= 180 && valid(entry[1], epoch))
      .sort((a, b) => a[1].checkedAt - b[1].checkedAt).slice(-maxRecords));
    let key = '', step = defaultStep, restored = false, retryAfter = 0;
    let slow = 0, steady = 0, changedAt = 0;

    function reset() { slow = steady = 0; }

    function enter(nextKey, now, utc) {
      if (nextKey === key) return false;
      key = nextKey;
      const record = records.get(key);
      restored = Boolean(valid(record, utc));
      step = restored ? record.step : defaultStep;
      retryAfter = restored ? record.retryAfter : 0;
      changedAt = now;
      reset();
      return true;
    }

    function save(utc) {
      for (const [name, record] of records) if (!valid(record, utc)) records.delete(name);
      while (records.size > maxRecords) records.delete(records.keys().next().value);
      write([...records]);
    }

    function observe(fps, target, now, utc, lateFrames = 0) {
      if (!key || !Number.isFinite(fps) || !(target > 0)) { reset(); return ''; }
      slow = fps < target * .82 || lateFrames >= .18 ? slow + 1 : 0;
      steady = fps >= target * .94 && lateFrames <= .06 ? steady + 1 : 0;
      if (slow >= 2 && step > 0 && now - changedAt >= 2400) {
        step -= 1;
        changedAt = now;
        retryAfter = utc + retryDelayMs;
        if (records.get(key)?.step > step) {
          records.delete(key);
          save(utc);
        }
        reset();
        return 'lower';
      }
      if (steady >= 12 && step < budgets.length - 1 && now - changedAt >= 12000 && utc >= retryAfter) {
        step += 1;
        changedAt = now;
        reset();
        return 'raise';
      }
      const record = records.get(key);
      if (steady >= 5 && (record?.step !== step || !valid(record, utc) || utc - record.checkedAt >= 3600000)) {
        records.delete(key);
        records.set(key, { step, checkedAt: utc, retryAfter });
        save(utc);
        return 'learned';
      }
      return '';
    }

    return { enter, observe, reset, inspect: () => ({ ...budgets[step], key, restored, records: records.size }) };
  }

  return { create, scope };
});
