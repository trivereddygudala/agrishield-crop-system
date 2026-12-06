/**
 * Client-Side Progressive Foliar Lesion Heatmap Generator
 * Runs in <30ms via Canvas to compute a JET-style pathology saliency overlay
 * for progressive top-to-bottom scan reveals and offline/Edge AI heatmap fallback.
 */

const loadImage = (src) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });

const jetColor = (v) => {
  // Smooth blue -> cyan -> green -> yellow -> red JET gradient
  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  const fourV = 4 * clamp01(v);
  const r = clamp01(Math.min(fourV - 1.5, -fourV + 4.5));
  const g = clamp01(Math.min(fourV - 0.5, -fourV + 3.5));
  const b = clamp01(Math.min(fourV + 0.5, -fourV + 2.5));
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
};

const boxBlur = (src, w, h, radius = 3) => {
  const tmp = new Float32Array(w * h);
  const dst = new Float32Array(w * h);
  const win = radius * 2 + 1;

  for (let y = 0; y < h; y++) {
    let acc = 0;
    for (let x = -radius; x <= radius; x++) {
      const cx = Math.max(0, Math.min(w - 1, x));
      acc += src[y * w + cx];
    }
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = acc / win;
      const removeX = Math.max(0, Math.min(w - 1, x - radius));
      const addX = Math.max(0, Math.min(w - 1, x + radius + 1));
      acc += src[y * w + addX] - src[y * w + removeX];
    }
  }

  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let y = -radius; y <= radius; y++) {
      const cy = Math.max(0, Math.min(h - 1, y));
      acc += tmp[cy * w + x];
    }
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = acc / win;
      const removeY = Math.max(0, Math.min(h - 1, y - radius));
      const addY = Math.max(0, Math.min(h - 1, y + radius + 1));
      acc += tmp[addY * w + x] - tmp[removeY * w + x];
    }
  }

  return dst;
};

export const generateProgressiveLeafHeatmap = async (imageSource) => {
  if (!imageSource || typeof document === 'undefined') return null;

  try {
    let srcUrl = imageSource;
    let revokeLater = false;
    if (typeof File !== 'undefined' && imageSource instanceof File) {
      srcUrl = URL.createObjectURL(imageSource);
      revokeLater = true;
    }

    const img = await loadImage(srcUrl).finally(() => {
      if (revokeLater) URL.revokeObjectURL(srcUrl);
    });

    const natW = img.naturalWidth || img.width || 224;
    const natH = img.naturalHeight || img.height || 224;
    const scale = Math.min(1, 256 / Math.max(natW, natH));
    const w = Math.max(48, Math.round(natW * scale));
    const h = Math.max(48, Math.round(natH * scale));

    const baseCanvas = document.createElement('canvas');
    baseCanvas.width = w;
    baseCanvas.height = h;
    const baseCtx = baseCanvas.getContext('2d', { willReadFrequently: true });
    if (!baseCtx) return null;

    baseCtx.drawImage(img, 0, 0, w, h);
    const { data } = baseCtx.getImageData(0, 0, w, h);

    const rawHeat = new Float32Array(w * h);

    for (let y = 1; y < h - 1; y++) {
      const ny = (y / h - 0.5) * 2;
      for (let x = 1; x < w - 1; x++) {
        const nx = (x / w - 0.5) * 2;
        const i = (y * w + x) * 4;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];

        // Lesion cues: yellowing halos, brown/rust spots, dark necrosis & sharp lesion textures
        const chlorosis = r > 110 && g > 95 && b < Math.min(r, g) * 0.78 ? (r + g - 2 * b) / 220 : 0;
        const necroticSpot = r > 60 && r > b * 1.25 && g < r * 0.94 ? (r - b) / 145 : 0;
        const greenHealth = g > r * 1.12 && g > b * 1.12 ? (g - Math.max(r, b)) / 180 : 0;

        const rightI = i + 4;
        const downI = i + w * 4;
        const edge =
          (Math.abs(r - data[rightI]) +
            Math.abs(g - data[rightI + 1]) +
            Math.abs(r - data[downI]) +
            Math.abs(g - data[downI + 1])) /
          255;

        const centerBias = Math.max(0.3, 1.0 - 0.35 * (nx * nx + ny * ny));
        const anomaly = Math.max(0, Math.max(chlorosis, necroticSpot) * 0.85 + edge * 0.45 - greenHealth * 0.15);
        rawHeat[y * w + x] = anomaly * centerBias;
      }
    }

    const blurred = boxBlur(boxBlur(rawHeat, w, h, 4), w, h, 3);
    let maxVal = 0.0001;
    let minVal = Infinity;
    for (let k = 0; k < blurred.length; k++) {
      if (blurred[k] > maxVal) maxVal = blurred[k];
      if (blurred[k] < minVal) minVal = blurred[k];
    }
    const span = Math.max(0.0001, maxVal - minVal);

    const overlayCanvas = document.createElement('canvas');
    overlayCanvas.width = w;
    overlayCanvas.height = h;
    const overlayCtx = overlayCanvas.getContext('2d');
    const heatOnlyCanvas = document.createElement('canvas');
    heatOnlyCanvas.width = w;
    heatOnlyCanvas.height = h;
    const heatOnlyCtx = heatOnlyCanvas.getContext('2d');
    if (!overlayCtx || !heatOnlyCtx) return null;

    const blendImg = overlayCtx.createImageData(w, h);
    const heatImg = heatOnlyCtx.createImageData(w, h);

    for (let k = 0; k < w * h; k++) {
      const norm = Math.pow((blurred[k] - minVal) / span, 1.25);
      const [jr, jg, jb] = jetColor(norm);
      const px = k * 4;

      // Pure heatmap layer (transparent on low-attention regions so live overlay looks clean)
      const alpha = norm > 0.16 ? Math.min(205, Math.round(norm * 220)) : Math.round(norm * 55);
      heatImg.data[px] = jr;
      heatImg.data[px + 1] = jg;
      heatImg.data[px + 2] = jb;
      heatImg.data[px + 3] = alpha;

      // Blended 55% leaf + 45% heatmap (matching backend Grad-CAM image format)
      const heatBlend = Math.min(0.55, norm * 0.58 + 0.12);
      blendImg.data[px] = Math.round(data[px] * (1 - heatBlend) + jr * heatBlend);
      blendImg.data[px + 1] = Math.round(data[px + 1] * (1 - heatBlend) + jg * heatBlend);
      blendImg.data[px + 2] = Math.round(data[px + 2] * (1 - heatBlend) + jb * heatBlend);
      blendImg.data[px + 3] = 255;
    }

    heatOnlyCtx.putImageData(heatImg, 0, 0);
    overlayCtx.putImageData(blendImg, 0, 0);

    return {
      heatmapLayerDataUrl: heatOnlyCanvas.toDataURL('image/png'),
      blendedOverlayDataUrl: overlayCanvas.toDataURL('image/jpeg', 0.88),
    };
  } catch {
    return null;
  }
};
