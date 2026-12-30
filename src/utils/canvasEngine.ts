export function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not decode image'));
    };
    img.src = url;
  });
}

export function loadImageFromDataUrl(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image data URL'));
    img.src = src;
  });
}

export function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Canvas export failed'));
      },
      mime,
      quality
    );
  });
}

/**
 * Binary-search JPEG quality so output lands cleanly inside [minKB, maxKB] with max sharpness.
 */
export async function compressToTargetKB(
  canvas: HTMLCanvasElement,
  mime: 'image/jpeg' | 'image/png',
  minKB: number,
  maxKB: number
): Promise<{ blob: Blob; quality: number; note: string }> {
  if (mime === 'image/png') {
    const blob = await canvasToBlob(canvas, 'image/png');
    return { blob, quality: 1, note: blob.size / 1024 <= maxKB ? 'Lossless PNG' : 'PNG exceeds target (switch to JPEG)' };
  }

  let lo = 0.08;
  let hi = 0.98;
  let bestBlob = await canvasToBlob(canvas, mime, 0.85);
  let bestQ = 0.85;

  if (bestBlob.size / 1024 >= minKB && bestBlob.size / 1024 <= maxKB) {
    return { blob: bestBlob, quality: bestQ, note: 'Optimal sharpness inside target range' };
  }

  // Binary search toward the highest quality <= maxKB
  for (let i = 0; i < 9; i++) {
    const mid = (lo + hi) / 2;
    const b = await canvasToBlob(canvas, mime, mid);
    const kb = b.size / 1024;
    if (kb > maxKB) {
      hi = mid;
    } else {
      bestBlob = b;
      bestQ = mid;
      lo = mid;
    }
  }

  const finalKB = bestBlob.size / 1024;
  if (finalKB > maxKB) {
    const fallback = await canvasToBlob(canvas, mime, 0.08);
    return { blob: fallback, quality: 0.08, note: 'Minimum JPEG quality used' };
  }
  if (finalKB < minKB) {
    const top = await canvasToBlob(canvas, mime, 0.98);
    if (top.size / 1024 <= maxKB) {
      return { blob: top, quality: 0.98, note: 'Highest quality selected' };
    }
    return { blob: top.size / 1024 <= maxKB * 1.02 ? top : bestBlob, quality: bestQ, note: 'Clean image is naturally compact (below min KB)' };
  }

  return { blob: bestBlob, quality: bestQ, note: 'Exact KB target achieved' };
}

/**
 * Clean a phone photo of a handwritten ink signature on paper:
 * lifts grey shadows to pure white and sharpens dark ink.
 */
export function applySignatureCleanup(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  threshold = 195,
  inkColor: 'original' | 'black' | 'blue' = 'blue',
  transparentBg = false
): void {
  const imgData = ctx.getImageData(0, 0, width, height);
  const d = imgData.data;

  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    if (lum >= threshold) {
      d[i] = 255;
      d[i + 1] = 255;
      d[i + 2] = 255;
      d[i + 3] = transparentBg ? 0 : 255;
    } else {
      // Smooth ink darkness boost
      const norm = Math.max(0, Math.min(1, lum / threshold));
      const stroke = Math.pow(norm, 1.45);
      if (inkColor === 'black') {
        const v = Math.round(stroke * 95);
        d[i] = v;
        d[i + 1] = v;
        d[i + 2] = v;
      } else if (inkColor === 'blue') {
        d[i] = Math.round(stroke * 40);
        d[i + 1] = Math.round(28 + stroke * 62);
        d[i + 2] = Math.round(135 + stroke * 60);
      } else {
        d[i] = Math.round(d[i] * (0.45 + 0.55 * stroke));
        d[i + 1] = Math.round(d[i + 1] * (0.45 + 0.55 * stroke));
        d[i + 2] = Math.round(d[i + 2] * (0.45 + 0.55 * stroke));
      }
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);
}

export type ScanFilterMode = 'original' | 'magic-bw' | 'grayscale' | 'vivid';

export function applyDocumentFilter(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  mode: ScanFilterMode,
  brightness = 0,
  contrast = 15,
  bwThreshold = 165
): void {
  if (mode === 'original' && brightness === 0 && contrast === 0) return;

  const imgData = ctx.getImageData(0, 0, width, height);
  const d = imgData.data;
  const cFactor = (259 * (contrast + 255)) / (255 * (259 - contrast));

  for (let i = 0; i < d.length; i += 4) {
    let r = d[i] + brightness;
    let g = d[i + 1] + brightness;
    let b = d[i + 2] + brightness;

    r = Math.max(0, Math.min(255, cFactor * (r - 128) + 128));
    g = Math.max(0, Math.min(255, cFactor * (g - 128) + 128));
    b = Math.max(0, Math.min(255, cFactor * (b - 128) + 128));

    if (mode === 'grayscale') {
      const y = 0.299 * r + 0.587 * g + 0.114 * b;
      d[i] = y;
      d[i + 1] = y;
      d[i + 2] = y;
    } else if (mode === 'magic-bw') {
      const y = 0.299 * r + 0.587 * g + 0.114 * b;
      if (y > bwThreshold) {
        d[i] = 255;
        d[i + 1] = 255;
        d[i + 2] = 255;
      } else {
        const dark = Math.max(0, (y / bwThreshold) * 115);
        d[i] = dark;
        d[i + 1] = dark;
        d[i + 2] = dark;
      }
    } else if (mode === 'vivid') {
      const boost = 1.18;
      const avg = (r + g + b) / 3;
      d[i] = Math.max(0, Math.min(255, avg + (r - avg) * boost + 10));
      d[i + 1] = Math.max(0, Math.min(255, avg + (g - avg) * boost + 10));
      d[i + 2] = Math.max(0, Math.min(255, avg + (b - avg) * boost + 10));
    } else {
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
    }
  }
  ctx.putImageData(imgData, 0, 0);
}
