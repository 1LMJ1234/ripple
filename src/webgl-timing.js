(function (root, factory) {
  'use strict';
  const create = factory();
  if (typeof module === 'object' && module.exports) module.exports = create;
  else root.SceneGpuTiming = create();
})(typeof window === 'object' ? window : globalThis, function () {
  'use strict';

  return function create() {
    const measurementInterval = 800;
    const pollInterval = 120;
    const queryTimeout = 2500;
    const sampleLimit = 32;
    let enabled = false, seenPass = false, key = '', now = 0, lastPassAt = 0, nextSample = 0, nextPoll = 0;
    let gl = null, timer = null, label = '', width = 0, height = 0, adapter = null;
    let pending = null, rejected = 0, samples = [];
    let supported = null;

    function release() {
      if (!pending) return;
      const { context, query, target, closed } = pending;
      pending = null;
      try {
        if (!context.isContextLost() && !closed) context.endQuery(target);
        context.deleteQuery(query);
      } catch { /* The draw can outlive its context. */ }
    }

    function resetPass() {
      gl?.canvas?.removeEventListener('webglcontextlost', resetPass);
      release();
      gl = timer = adapter = null;
      label = '';
      width = height = lastPassAt = rejected = 0;
      supported = null;
      samples = [];
      nextSample = now;
    }

    function frame(time, collecting, scope) {
      now = time;
      if (collecting !== enabled || scope !== key || gl?.isContextLost()
        || (gl && now - lastPassAt > queryTimeout)) resetPass();
      enabled = collecting;
      seenPass = false;
      key = scope;
    }

    function poll() {
      if (!pending?.closed || now < nextPoll) return;
      nextPoll = now + pollInterval;
      try {
        if (gl.getParameter(timer.GPU_DISJOINT_EXT) || now - pending.at > queryTimeout) {
          rejected += 1;
          samples = [];
        } else {
          if (!gl.getQueryParameter(pending.query, gl.QUERY_RESULT_AVAILABLE)) return;
          const ns = gl.getQueryParameter(pending.query, gl.QUERY_RESULT);
          if (Number.isFinite(ns) && ns > 0 && ns < queryTimeout * 1e6) {
            samples.push(ns / 1e6);
            if (samples.length > sampleLimit) samples.shift();
          } else rejected += 1;
        }
      } catch { rejected += 1; }
      release();
    }

    function begin(context, segment) {
      if (!enabled || seenPass || !context || context.isContextLost()) return null;
      seenPass = true;
      if (gl !== context || label !== segment || width !== context.drawingBufferWidth || height !== context.drawingBufferHeight) {
        resetPass();
        gl = context;
        label = segment;
        width = gl.drawingBufferWidth;
        height = gl.drawingBufferHeight;
        gl.canvas?.addEventListener('webglcontextlost', resetPass);
        try {
          const debug = gl.getExtension('WEBGL_debug_renderer_info');
          adapter = {
            renderer: gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
            vendor: gl.getParameter(debug?.UNMASKED_VENDOR_WEBGL ?? gl.VENDOR),
            version: gl.getParameter(gl.VERSION)
          };
          timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
        } catch { timer = null; }
        supported = Boolean(timer);
      }
      lastPassAt = now;
      if (!timer) return null;
      poll();
      if (pending || now < nextSample) return null;
      nextSample = now + measurementInterval;
      const target = timer.TIME_ELAPSED_EXT;
      let query;
      try {
        if (gl.getQuery(target, gl.CURRENT_QUERY)) return null;
        query = gl.createQuery();
        if (!query) return null;
        gl.beginQuery(target, query);
        pending = { context: gl, query, target, at: now, closed: false };
        return pending;
      } catch {
        if (query && !gl.isContextLost()) gl.deleteQuery(query);
        rejected += 1;
        return null;
      }
    }

    function end(ticket) {
      if (!ticket || pending !== ticket) return;
      try {
        ticket.context.endQuery(ticket.target);
        ticket.closed = true;
        nextPoll = now + pollInterval;
      } catch {
        rejected += 1;
        release();
      }
    }

    function suspend() {
      resetPass();
      enabled = false;
      key = '';
    }

    function inspect() {
      const sorted = [...samples].sort((a, b) => a - b);
      const percentile = (p) => sorted[Math.floor((sorted.length - 1) * p)] ?? null;
      return { supported, label, pixels: [width, height], adapter,
        samples: samples.length, p50: percentile(.5), p95: percentile(.95),
        pending: Number(Boolean(pending)), rejected };
    }

    return { frame, begin, end, suspend, inspect };
  };
});
