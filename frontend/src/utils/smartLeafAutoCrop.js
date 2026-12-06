/**
 * Smart Client-Side Leaf & Label Auto-Recrop Utility
 * Analyzes captured/uploaded farm photos via an offscreen Canvas proxy (<15ms),
 * detects foliage + lesion saliency bounds, applies a generous safety margin,
 * and produces a tighter centered crop while keeping the original photo for 1-tap undo.
 */

const clamp = (val, min, max) => Math.max(min, Math.min(max, val));

const loadFileAsImage = (file) =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });

const computeSaliencyBox = (img, mode = 'leaf') => {
  const natW = img.naturalWidth || img.width || 0;
  const natH = img.naturalHeight || img.height || 0;
  if (natW < 64 || natH < 64) {
    return null;
  }

  const proxyMax = 224;
  const scale = Math.min(1, proxyMax / Math.max(natW, natH));
  const pw = Math.max(32, Math.round(natW * scale));
  const ph = Math.max(32, Math.round(natH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = pw;
  canvas.height = ph;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(img, 0, 0, pw, ph);
  const { data } = ctx.getImageData(0, 0, pw, ph);

  const mask = new Float32Array(pw * ph);
  let totalScore = 0;

  // Estimate border background brightness so sky/white paper borders can be suppressed
  let borderSum = 0;
  let borderCount = 0;
  for (let x = 0; x < pw; x++) {
    for (const y of [0, ph - 1]) {
      const idx = (y * pw + x) * 4;
      borderSum += (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
      borderCount++;
    }
  }
  const avgBorderLuma = borderCount > 0 ? borderSum / borderCount : 128;

  for (let y = 1; y < ph - 1; y++) {
    const ny = (y / ph - 0.5) * 2;
    for (let x = 1; x < pw - 1; x++) {
      const nx = (x / pw - 0.5) * 2;
      const idx = (y * pw + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      // Local gradient magnitude (edges/lesions/printed bottle labels)
      const rightIdx = idx + 4;
      const downIdx = idx + pw * 4;
      const grad =
        Math.abs(r - data[rightIdx]) +
        Math.abs(g - data[rightIdx + 1]) +
        Math.abs(b - data[rightIdx + 2]) +
        Math.abs(r - data[downIdx]) +
        Math.abs(g - data[downIdx + 1]) +
        Math.abs(b - data[downIdx + 2]);

      const centerDistSq = nx * nx + ny * ny;
      const centerPrior = Math.max(0.25, 1.0 - centerDistSq * 0.42);
      let fgScore = 0;

      if (mode === 'bottle') {
        // Printed labels have high sharp text contrast + color saturation near center
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
        const isEdge = grad > 68 ? 1.0 : grad / 68;
        fgScore = (isEdge * 0.72 + sat * 0.28) * centerPrior;
      } else {
        // Botanical mode: chlorophyll green + chlorosis yellow + rust/brown lesion chroma
        const greenDominance = g > r * 1.02 && g > b * 1.04 ? (g - Math.max(r, b) * 0.85) / 80 : 0;
        const yellowChlorosis = r > 105 && g > 95 && b < Math.min(r, g) * 0.78 ? 0.85 : 0;
        const rustLesion = r > 75 && r > b * 1.28 && g < r * 0.92 && g >= b * 0.95 ? 0.75 : 0;
        const edgeFeature = grad > 55 ? Math.min(1, (grad - 55) / 140) * 0.45 : 0;
        const luma = (r + g + b) / 3;
        const skyPenalty = luma > 218 && avgBorderLuma > 180 && g <= r + 8 && b >= g * 0.92 ? 0.25 : 1.0;

        const rawColor = Math.max(greenDominance, yellowChlorosis, rustLesion) + edgeFeature;
        fgScore = Math.min(1.5, rawColor) * centerPrior * skyPenalty;
      }

      mask[y * pw + x] = fgScore;
      totalScore += fgScore;
    }
  }

  const avgScore = totalScore / (pw * ph);
  if (avgScore < 0.04) {
    return null;
  }

  const threshold = Math.max(0.26, avgScore * 1.12);
  let activeCount = 0;
  const colWeights = new Float32Array(pw);
  const rowWeights = new Float32Array(ph);

  for (let y = 1; y < ph - 1; y++) {
    for (let x = 1; x < pw - 1; x++) {
      const s = mask[y * pw + x];
      if (s >= threshold) {
        activeCount++;
        colWeights[x] += s;
        rowWeights[y] += s;
      }
    }
  }

  const coverageRatio = activeCount / (pw * ph);
  // Do not crop if image has virtually no foreground or foreground already fills frame
  if (coverageRatio < 0.045 || coverageRatio > 0.78) {
    return null;
  }

  // Trim 2% outlier density tails on rows & cols to resist isolated background specks
  const findQuantileBounds = (arr, total) => {
    const sum = arr.reduce((a, b) => a + b, 0);
    if (sum <= 0) return [0, total - 1];
    const lowCut = sum * 0.025;
    const highCut = sum * 0.975;
    let acc = 0;
    let minIdx = 0;
    let maxIdx = total - 1;
    for (let i = 0; i < total; i++) {
      acc += arr[i];
      if (acc >= lowCut) {
        minIdx = i;
        break;
      }
    }
    acc = 0;
    for (let i = total - 1; i >= 0; i--) {
      acc += arr[i];
      if (acc >= sum - highCut) {
        maxIdx = i;
        break;
      }
    }
    return [minIdx, Math.max(minIdx + 4, maxIdx)];
  };

  const [px0, px1] = findQuantileBounds(colWeights, pw);
  const [py0, py1] = findQuantileBounds(rowWeights, ph);

  const rawW = (px1 - px0) / pw;
  const rawH = (py1 - py0) / ph;
  const marginX = rawW * (mode === 'bottle' ? 0.12 : 0.16);
  const marginY = rawH * (mode === 'bottle' ? 0.12 : 0.16);

  const normX0 = clamp(px0 / pw - marginX, 0, 0.72);
  const normY0 = clamp(py0 / ph - marginY, 0, 0.72);
  const normX1 = clamp(px1 / pw + marginX, normX0 + 0.34, 1);
  const normY1 = clamp(py1 / ph + marginY, normY0 + 0.34, 1);

  const cropW = normX1 - normX0;
  const cropH = normY1 - normY0;
  const keptAreaRatio = cropW * cropH;
  const backgroundRemovedPercent = Math.round((1 - keptAreaRatio) * 100);

  // Only perform an auto-crop when at least ~15% extraneous border area can be trimmed
  if (backgroundRemovedPercent < 15) {
    return null;
  }

  return {
    x: Math.round(normX0 * natW),
    y: Math.round(normY0 * natH),
    width: Math.max(64, Math.round(cropW * natW)),
    height: Math.max(64, Math.round(cropH * natH)),
    backgroundRemovedPercent,
    sourceWidth: natW,
    sourceHeight: natH,
  };
};

/**
 * Assess basic exposure & sharpness quality metrics quickly for field capture guidance.
 */
export const assessPhotoCaptureQuality = async (file) => {
  if (!file || !file.type?.startsWith('image/')) return null;
  try {
    const img = await loadFileAsImage(file);
    const canvas = document.createElement('canvas');
    const pw = 128;
    const ph = 128;
    canvas.width = pw;
    canvas.height = ph;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, pw, ph);
    const { data } = ctx.getImageData(0, 0, pw, ph);

    let lumaSum = 0;
    let sharpSum = 0;
    let count = 0;
    for (let y = 1; y < ph - 1; y++) {
      for (let x = 1; x < pw - 1; x++) {
        const i = (y * pw + x) * 4;
        const l = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        const lRight = 0.299 * data[i + 4] + 0.587 * data[i + 5] + 0.114 * data[i + 6];
        const lDown = 0.299 * data[i + pw * 4] + 0.587 * data[i + pw * 4 + 1] + 0.114 * data[i + pw * 4 + 2];
        lumaSum += l;
        sharpSum += Math.abs(l - lRight) + Math.abs(l - lDown);
        count++;
      }
    }
    const avgLuma = count > 0 ? lumaSum / count : 128;
    const avgSharpness = count > 0 ? sharpSum / count : 20;
    return {
      avgLuma: Math.round(avgLuma),
      avgSharpness: Math.round(avgSharpness * 10) / 10,
      isTooDark: avgLuma < 36,
      isOverexposed: avgLuma > 236,
      isBlurry: avgSharpness < 6.5,
    };
  } catch {
    return null;
  }
};

export const autoRecropBotanicalImage = async (file, options = {}) => {
  const { mode = 'leaf', maxDimension = 1280, quality = 0.9 } = options;

  if (!file || !['image/jpeg', 'image/png', 'image/webp', 'image/jpg'].includes(file.type)) {
    return { file, wasCropped: false, cropBox: null, backgroundRemovedPercent: 0 };
  }

  try {
    const img = await loadFileAsImage(file);
    const cropBox = computeSaliencyBox(img, mode);
    if (!cropBox) {
      return { file, wasCropped: false, cropBox: null, backgroundRemovedPercent: 0 };
    }

    const scale = Math.min(1, maxDimension / Math.max(cropBox.width, cropBox.height));
    const outW = Math.max(64, Math.round(cropBox.width * scale));
    const outH = Math.max(64, Math.round(cropBox.height * scale));

    const outCanvas = document.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH;
    const outCtx = outCanvas.getContext('2d', { alpha: false });
    if (!outCtx) {
      return { file, wasCropped: false, cropBox: null, backgroundRemovedPercent: 0 };
    }

    outCtx.imageSmoothingEnabled = true;
    outCtx.imageSmoothingQuality = 'high';
    outCtx.drawImage(img, cropBox.x, cropBox.y, cropBox.width, cropBox.height, 0, 0, outW, outH);

    const blob = await new Promise((resolve) => outCanvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob) {
      return { file, wasCropped: false, cropBox: null, backgroundRemovedPercent: 0 };
    }

    const baseName = file.name ? file.name.replace(/\.[^/.]+$/, '') : `leaf_${Date.now()}`;
    const croppedFile = new File([blob], `${baseName}_cropped.jpg`, {
      type: 'image/jpeg',
      lastModified: Date.now(),
    });

    return {
      file: croppedFile,
      wasCropped: true,
      cropBox,
      backgroundRemovedPercent: cropBox.backgroundRemovedPercent,
      dimensions: { width: outW, height: outH },
    };
  } catch {
    return { file, wasCropped: false, cropBox: null, backgroundRemovedPercent: 0 };
  }
};
