/* A low-resolution blur plate for the queue wall. Pointer motion only moves its aperture. */
(function (root) {
  'use strict';
  const margin = 144;

  function rasterSize(width, height) {
    const scale = Math.min(.5, 768 / (width + 2 * margin), 512 / (height + 2 * margin));
    return {
      scale,
      width: Math.max(1, Math.ceil(width * scale)),
      height: Math.max(1, Math.ceil(height * scale)),
      plateWidth: Math.ceil((width + 2 * margin) * scale),
      plateHeight: Math.ceil((height + 2 * margin) * scale)
    };
  }

  function coverCrop(sourceWidth, sourceHeight, width, height) {
    const scale = Math.max(width / sourceWidth, height / sourceHeight);
    const w = width / scale, h = height / scale;
    return [(sourceWidth - w) / 2, (sourceHeight - h) / 2, w, h];
  }

  function create(layer) {
    const output = layer.getContext('2d');
    if (!output) return null;
    const doc = layer.ownerDocument;
    const source = doc.createElement('canvas');
    const plate = doc.createElement('canvas');
    const aperture = doc.createElement('canvas');
    const capture = source.getContext('2d'), blurred = plate.getContext('2d'), mask = aperture.getContext('2d');
    if (!capture || !blurred || !mask || !('filter' in blurred)) return null;
    let geometry, anchor, invalid = true, strength, tint, maskRadius = -1, bakes = 0, paints = 0;

    function resize(width, height) {
      if (geometry?.cssWidth === width && geometry?.cssHeight === height) return;
      geometry = { ...rasterSize(width, height), cssWidth: width, cssHeight: height };
      layer.width = geometry.width;
      layer.height = geometry.height;
      source.width = plate.width = geometry.plateWidth;
      source.height = plate.height = geometry.plateHeight;
      invalid = true;
    }

    function cover({ rect, image }, ctx) {
      const gap = rect.gap ?? 8;
      const x = rect.x + anchor.x + margin + gap/2;
      const y = rect.y + anchor.y + margin + gap/2;
      const w = rect.width - gap, h = rect.height - gap - (rect.footer || 0);
      if (w <= 0 || h <= 0 || x >= geometry.plateWidth / geometry.scale || y >= geometry.plateHeight / geometry.scale || x + w <= 0 || y + h <= 0) return;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, Math.min(10, w / 2, h / 2));
      if (ctx === capture) {
        ctx.save();
        ctx.clip();
        ctx.fillStyle = tint;
        ctx.fillRect(x, y, w, h);
        if (image?.complete && image.naturalWidth > 0 && image.naturalHeight > 0) {
          ctx.drawImage(image, ...coverCrop(image.naturalWidth, image.naturalHeight, w, h), x, y, w, h);
        }
        ctx.fillStyle = 'rgba(17,22,26,.08)';
        ctx.fillRect(x, y, w, h);
        ctx.restore();
      } else ctx.fill();
    }

    function bake(camera, posters) {
      anchor = { x: camera.x, y: camera.y };
      invalid = false;
      const { scale } = geometry;
      capture.resetTransform();
      capture.clearRect(0, 0, source.width, source.height);
      capture.scale(scale, scale);
      for (const poster of posters) cover(poster, capture);
      blurred.resetTransform();
      blurred.clearRect(0, 0, plate.width, plate.height);
      blurred.filter = `blur(${Math.max(1, strength * scale)}px)`;
      blurred.drawImage(source, 0, 0);
      blurred.filter = 'none';
      // Fill behind feathered edges so sharp artwork cannot leak through the blur.
      blurred.globalCompositeOperation = 'destination-over';
      blurred.scale(scale, scale);
      blurred.fillStyle = tint;
      for (const poster of posters) cover(poster, blurred);
      blurred.globalCompositeOperation = 'source-over';
      bakes++;
    }

    function lens(radius) {
      if (maskRadius === radius) return;
      maskRadius = radius;
      const edge = Math.max(1, Math.ceil(radius * 1.8));
      aperture.width = aperture.height = edge * 2;
      const feather = mask.createRadialGradient(edge, edge, 0, edge, edge, edge);
      feather.addColorStop(.3 / 1.8, '#000');
      feather.addColorStop(.55 / 1.8, 'rgba(0,0,0,.88)');
      feather.addColorStop(1 / 1.8, 'rgba(0,0,0,.50)');
      feather.addColorStop(1, 'rgba(0,0,0,0)');
      mask.fillStyle = feather;
      mask.fillRect(0, 0, aperture.width, aperture.height);
    }

    function paint({ width, height, camera, focus, blur, background, posters }) {
      resize(width, height);
      if (strength !== blur || tint !== background) invalid = true;
      strength = blur;
      tint = background;
      if (invalid || Math.max(Math.abs(camera.x - anchor.x), Math.abs(camera.y - anchor.y)) >= 80) bake(camera, posters);
      const { scale } = geometry;
      lens(Math.round(focus.radius * scale * 2) / 2);
      output.clearRect(0, 0, layer.width, layer.height);
      output.drawImage(plate, (camera.x - anchor.x - margin) * scale, (camera.y - anchor.y - margin) * scale);
      output.globalCompositeOperation = 'destination-out';
      output.drawImage(aperture, focus.x * scale - aperture.width / 2, focus.y * scale - aperture.height / 2);
      output.globalCompositeOperation = 'source-over';
      paints++;
    }

    return {
      paint,
      invalidate() { invalid = true; },
      dispose() { for (const canvas of [layer, source, plate, aperture]) canvas.width = canvas.height = 1; },
      inspect: () => ({ bakes, paints, width: layer.width, height: layer.height, plateWidth: plate.width, plateHeight: plate.height })
    };
  }

  const api = { create, rasterSize, coverCrop };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QueueFocus = api;
})(typeof window === 'object' ? window : globalThis);
