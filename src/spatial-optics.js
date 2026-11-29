/* One focal plane for the projected lyric and its optical surroundings. */
(function (root) {
  'use strict';
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  function magnification(depth, focus) {
    return focus / Math.max(.05, depth);
  }

  function defocus(depth, focus, aperture, tolerance = .06) {
    const separation = Math.abs(1 - magnification(depth, focus));
    return clamp((separation - tolerance) * aperture, 0, aperture);
  }

  function lyricPlane(index, pose, strength) {
    const center = pose.from + (pose.to - pose.from) * pose.mix;
    const distance = index - center;
    // Sung lines pass toward the viewer. Unheard lines approach from behind the focal plane.
    const spread = strength * (distance < 0 ? .205 : .43);
    const depth = 1 + Math.tanh(distance * .82) * spread;
    const nearFocus = 1 + Math.sign(distance) * Math.tanh(.55 * .82) * spread;
    const tolerance = Math.abs(1 - magnification(nearFocus, 1));
    return {
      scale: magnification(depth, 1),
      blur: Math.min(7, defocus(depth, 1, 32, tolerance))
    };
  }

  const api = Object.freeze({ magnification, defocus, lyricPlane });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SpatialOptics = api;
})(typeof window === 'undefined' ? globalThis : window);
