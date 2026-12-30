import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export const MM_TO_PT = 2.834645669;
export const A4_W = 595.28; // 210mm
export const A4_H = 841.89; // 297mm

export async function renderPdfPageToDataUrl(
  pdfBytes: ArrayBuffer | Uint8Array,
  pageNumber: number, // 1-indexed
  scale = 1.35,
  grayscale = false
): Promise<{ dataUrl: string; width: number; height: number }> {
  const copy = pdfBytes instanceof Uint8Array ? pdfBytes.slice() : new Uint8Array(pdfBytes.slice(0));
  const loadingTask = pdfjsLib.getDocument({ data: copy });
  const pdf = await loadingTask.promise;
  const page = await pdf.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;

  if (grayscale) {
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      // Slight ink-saver boost (lift near-white backgrounds to pure white)
      const val = y > 225 ? 255 : Math.max(0, y * 1.04);
      d[i] = val;
      d[i + 1] = val;
      d[i + 2] = val;
    }
    ctx.putImageData(img, 0, 0);
  }

  await pdf.destroy();
  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.9),
    width: canvas.width,
    height: canvas.height,
  };
}

export async function getPdfPageCount(pdfBytes: ArrayBuffer): Promise<number> {
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(pdfBytes.slice(0)) });
  const pdf = await loadingTask.promise;
  const count = pdf.numPages;
  await pdf.destroy();
  return count;
}

export async function embedImageDataUrl(doc: PDFDocument, dataUrl: string) {
  const res = await fetch(dataUrl);
  const bytes = await res.arrayBuffer();
  if (dataUrl.startsWith('data:image/png')) {
    return doc.embedPng(bytes);
  }
  return doc.embedJpg(bytes);
}

/**
 * Draw diagonal repeating anti-misuse security watermark on a PDF page.
 */
export async function applySecurityWatermark(
  doc: PDFDocument,
  text: string,
  opts: { opacity?: number; fontSize?: number; color?: 'slate' | 'red' | 'blue' } = {}
): Promise<void> {
  if (!text.trim()) return;
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const opacity = opts.opacity ?? 0.2;
  const fontSize = opts.fontSize ?? 22;
  const color =
    opts.color === 'red'
      ? rgb(0.76, 0.16, 0.16)
      : opts.color === 'blue'
        ? rgb(0.11, 0.3, 0.72)
        : rgb(0.2, 0.25, 0.35);

  for (const page of doc.getPages()) {
    const { width, height } = page.getSize();
    const stepX = Math.max(210, font.widthOfTextAtSize(text, fontSize) + 56);
    const stepY = 128;
    for (let y = -40; y < height + 120; y += stepY) {
      for (let x = -80; x < width + 140; x += stepX) {
        page.drawText(text, {
          x,
          y,
          size: fontSize,
          font,
          color,
          opacity,
          rotate: degrees(32),
        });
      }
    }
  }
}

/**
 * Create an exact ISO/IEC 7810 ID-1 (85.6 × 54 mm) Front + Back A4 photocopy sheet.
 */
export async function buildIdCardSheetPdf(opts: {
  frontDataUrl?: string;
  backDataUrl?: string;
  layout: 'stacked' | 'side-by-side';
  scalePct: number; // 100 = exact 85.6 × 54 mm
  cutGuides: boolean;
  selfAttestedText?: string;
  watermarkText?: string;
  watermarkOpacity?: number;
  watermarkColor?: 'slate' | 'red' | 'blue';
  title?: string;
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([A4_W, A4_H]);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontReg = await doc.embedFont(StandardFonts.Helvetica);

  const scale = (opts.scalePct || 100) / 100;
  const cardW = 85.6 * MM_TO_PT * scale;
  const cardH = 54.0 * MM_TO_PT * scale;
  const gap = 22;

  if (opts.title?.trim()) {
    page.drawText(opts.title.trim(), {
      x: 42,
      y: A4_H - 48,
      size: 11,
      font,
      color: rgb(0.18, 0.23, 0.34),
    });
  }

  const slots: Array<{ label: string; x: number; y: number; dataUrl?: string }> =
    opts.layout === 'side-by-side'
      ? [
          { label: 'FRONT SIDE', x: (A4_W - cardW * 2 - gap) / 2, y: A4_H / 2 - cardH / 2, dataUrl: opts.frontDataUrl },
          { label: 'BACK SIDE', x: (A4_W - cardW * 2 - gap) / 2 + cardW + gap, y: A4_H / 2 - cardH / 2, dataUrl: opts.backDataUrl },
        ]
      : [
          { label: 'FRONT SIDE', x: (A4_W - cardW) / 2, y: A4_H * 0.56, dataUrl: opts.frontDataUrl },
          { label: 'BACK SIDE', x: (A4_W - cardW) / 2, y: A4_H * 0.56 - cardH - 54, dataUrl: opts.backDataUrl },
        ];

  for (const slot of slots) {
    // Card border / cut guide
    page.drawRectangle({
      x: slot.x,
      y: slot.y,
      width: cardW,
      height: cardH,
      borderColor: rgb(0.62, 0.68, 0.78),
      borderWidth: opts.cutGuides ? 0.9 : 0.4,
      borderDashArray: opts.cutGuides ? [4, 3] : undefined,
      color: rgb(0.98, 0.99, 1),
    });

    if (slot.dataUrl) {
      const img = await embedImageDataUrl(doc, slot.dataUrl);
      const ratio = Math.min(cardW / img.width, cardH / img.height);
      const dw = img.width * ratio;
      const dh = img.height * ratio;
      page.drawImage(img, {
        x: slot.x + (cardW - dw) / 2,
        y: slot.y + (cardH - dh) / 2,
        width: dw,
        height: dh,
      });
    } else {
      page.drawText('Empty Slot', {
        x: slot.x + cardW / 2 - 26,
        y: slot.y + cardH / 2 - 4,
        size: 9,
        font: fontReg,
        color: rgb(0.6, 0.65, 0.72),
      });
    }

    page.drawText(`${slot.label}  ·  ${Math.round(85.6 * scale)} × ${Math.round(54 * scale)} mm`, {
      x: slot.x,
      y: slot.y + cardH + 7,
      size: 7.5,
      font,
      color: rgb(0.45, 0.51, 0.6),
    });
  }

  if (opts.selfAttestedText?.trim()) {
    page.drawText(opts.selfAttestedText.trim(), {
      x: 42,
      y: 44,
      size: 9.5,
      font,
      color: rgb(0.11, 0.3, 0.72),
    });
    page.drawLine({
      start: { x: 42, y: 62 },
      end: { x: 210, y: 62 },
      thickness: 0.8,
      color: rgb(0.45, 0.51, 0.6),
    });
  }

  if (opts.watermarkText?.trim()) {
    await applySecurityWatermark(doc, opts.watermarkText.trim(), {
      opacity: opts.watermarkOpacity ?? 0.22,
      fontSize: 18,
      color: opts.watermarkColor ?? 'blue',
    });
  }

  page.drawText('Generated privately offline by Paperbench — 0 bytes uploaded', {
    x: 42,
    y: 22,
    size: 7,
    font: fontReg,
    color: rgb(0.6, 0.65, 0.72),
  });

  return doc.save();
}

/**
 * Tile Passport Photos on A4 or 4×6 inch paper with cut guides.
 */
export async function buildPassportSheetPdf(opts: {
  photoDataUrl: string;
  paper: 'a4' | '4x6';
  count: number;
  photoWmm: number;
  photoHmm: number;
  gapMm: number;
  cutGuides: boolean;
  labelText?: string;
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const pageW = opts.paper === 'a4' ? A4_W : 6 * 72; // landscape 4x6 (6" wide × 4" tall)
  const pageH = opts.paper === 'a4' ? A4_H : 4 * 72;
  const page = doc.addPage([pageW, pageH]);
  const font = await doc.embedFont(StandardFonts.Helvetica);

  const img = await embedImageDataUrl(doc, opts.photoDataUrl);
  const pw = opts.photoWmm * MM_TO_PT;
  const ph = opts.photoHmm * MM_TO_PT;
  const gap = opts.gapMm * MM_TO_PT;

  const cols = Math.max(1, Math.floor((pageW - 36 + gap) / (pw + gap)));
  const rows = Math.max(1, Math.ceil(opts.count / cols));
  const usedCols = Math.min(cols, opts.count);
  const gridW = usedCols * pw + (usedCols - 1) * gap;
  const gridH = rows * ph + (rows - 1) * gap;
  const startX = Math.max(18, (pageW - gridW) / 2);
  const startY = pageH - Math.max(24, (pageH - gridH) / 2) - ph;

  let drawn = 0;
  for (let r = 0; r < rows && drawn < opts.count; r++) {
    for (let c = 0; c < cols && drawn < opts.count; c++) {
      const x = startX + c * (pw + gap);
      const y = startY - r * (ph + gap);
      if (y < 14) break;
      page.drawImage(img, { x, y, width: pw, height: ph });
      if (opts.cutGuides) {
        page.drawRectangle({
          x,
          y,
          width: pw,
          height: ph,
          borderColor: rgb(0.55, 0.6, 0.68),
          borderWidth: 0.6,
          borderDashArray: [3, 2],
        });
      }
      drawn++;
    }
  }

  if (opts.labelText?.trim()) {
    page.drawText(`${opts.labelText.trim()} · ${drawn} copies (${opts.photoWmm}×${opts.photoHmm} mm)`, {
      x: 20,
      y: 12,
      size: 7.5,
      font,
      color: rgb(0.5, 0.56, 0.64),
    });
  }

  return doc.save();
}

/**
 * N-Up Booklet / Cheat-Sheet PDF Imposer (2, 4, 6, or 8 pages per A4 sheet).
 */
export async function buildNUpPdf(opts: {
  sourceBytes: ArrayBuffer;
  perPage: 2 | 4 | 6 | 8;
  orientation: 'auto' | 'portrait' | 'landscape';
  grayscale: boolean;
  borders: boolean;
  onProgress?: (done: number, total: number) => void;
}): Promise<Uint8Array> {
  const totalPages = await getPdfPageCount(opts.sourceBytes);
  const outDoc = await PDFDocument.create();

  const colsMap: Record<number, [number, number, boolean]> = {
    2: [2, 1, true],
    4: [2, 2, false],
    6: [3, 2, true],
    8: [4, 2, true],
  };
  let [cols, rows, preferLandscape] = colsMap[opts.perPage];
  if (opts.orientation === 'portrait') preferLandscape = false;
  if (opts.orientation === 'landscape') preferLandscape = true;

  const pageW = preferLandscape ? A4_H : A4_W;
  const pageH = preferLandscape ? A4_W : A4_H;
  const margin = 18;
  const gap = 10;
  const cellW = (pageW - margin * 2 - gap * (cols - 1)) / cols;
  const cellH = (pageH - margin * 2 - gap * (rows - 1)) / rows;

  const font = await outDoc.embedFont(StandardFonts.Helvetica);

  for (let i = 0; i < totalPages; i += opts.perPage) {
    const outPage = outDoc.addPage([pageW, pageH]);
    for (let slot = 0; slot < opts.perPage && i + slot < totalPages; slot++) {
      const pageNum = i + slot + 1;
      const rendered = await renderPdfPageToDataUrl(opts.sourceBytes, pageNum, 1.35, opts.grayscale);
      const img = await embedImageDataUrl(outDoc, rendered.dataUrl);
      const col = slot % cols;
      const row = Math.floor(slot / cols);
      const x = margin + col * (cellW + gap);
      const y = pageH - margin - (row + 1) * cellH - row * gap;

      const scale = Math.min(cellW / img.width, cellH / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;

      outPage.drawImage(img, {
        x: x + (cellW - dw) / 2,
        y: y + (cellH - dh) / 2,
        width: dw,
        height: dh,
      });

      if (opts.borders) {
        outPage.drawRectangle({
          x,
          y,
          width: cellW,
          height: cellH,
          borderColor: rgb(0.68, 0.72, 0.78),
          borderWidth: 0.6,
        });
      }

      outPage.drawText(`${pageNum}`, {
        x: x + cellW - 14,
        y: y + 4,
        size: 6.5,
        font,
        color: rgb(0.55, 0.6, 0.68),
      });

      opts.onProgress?.(pageNum, totalPages);
    }
  }

  return outDoc.save();
}

/**
 * Vector printable paper templates (Ruled, Graph, Dot, Cornell, Weekly Planner).
 */
export async function buildPaperTemplatePdf(opts: {
  template: 'ruled' | 'graph' | 'dot' | 'cornell' | 'planner';
  spacingMm: number;
  lineColor: 'slate' | 'blue' | 'sepia';
  title?: string;
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([A4_W, A4_H]);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontReg = await doc.embedFont(StandardFonts.Helvetica);

  const primary =
    opts.lineColor === 'blue'
      ? rgb(0.68, 0.78, 0.93)
      : opts.lineColor === 'sepia'
        ? rgb(0.84, 0.78, 0.68)
        : rgb(0.79, 0.83, 0.89);
  const accent =
    opts.lineColor === 'blue'
      ? rgb(0.18, 0.36, 0.72)
      : opts.lineColor === 'sepia'
        ? rgb(0.58, 0.42, 0.24)
        : rgb(0.28, 0.34, 0.44);

  const step = Math.max(3, opts.spacingMm) * MM_TO_PT;
  const topY = A4_H - 64;

  // Header
  if (opts.title?.trim()) {
    page.drawText(opts.title.trim(), { x: 40, y: A4_H - 42, size: 13, font, color: accent });
    page.drawText('Date: ____ / ____ / 20__', { x: A4_W - 155, y: A4_H - 40, size: 9, font: fontReg, color: accent });
  }
  page.drawLine({ start: { x: 36, y: topY }, end: { x: A4_W - 36, y: topY }, thickness: 1, color: accent });

  if (opts.template === 'ruled') {
    for (let y = topY - step; y > 40; y -= step) {
      page.drawLine({ start: { x: 36, y }, end: { x: A4_W - 36, y }, thickness: 0.55, color: primary });
    }
    page.drawLine({ start: { x: 82, y: topY }, end: { x: 82, y: 40 }, thickness: 0.85, color: rgb(0.88, 0.56, 0.56) });
  } else if (opts.template === 'graph') {
    for (let y = topY; y >= 40; y -= step) {
      page.drawLine({ start: { x: 36, y }, end: { x: A4_W - 36, y }, thickness: 0.45, color: primary });
    }
    for (let x = 36; x <= A4_W - 36; x += step) {
      page.drawLine({ start: { x, y: topY }, end: { x, y: 40 }, thickness: 0.45, color: primary });
    }
  } else if (opts.template === 'dot') {
    for (let y = topY - step; y >= 40; y -= step) {
      for (let x = 42; x <= A4_W - 42; x += step) {
        page.drawCircle({ x, y, size: 0.85, color: accent, opacity: 0.42 });
      }
    }
  } else if (opts.template === 'cornell') {
    const cueX = 185;
    const summaryY = 165;
    for (let y = topY - step; y > summaryY; y -= step) {
      page.drawLine({ start: { x: 36, y }, end: { x: A4_W - 36, y }, thickness: 0.5, color: primary });
    }
    page.drawLine({ start: { x: cueX, y: topY }, end: { x: cueX, y: summaryY }, thickness: 1, color: accent });
    page.drawLine({ start: { x: 36, y: summaryY }, end: { x: A4_W - 36, y: summaryY }, thickness: 1, color: accent });
    page.drawText('CUES & KEYWORDS', { x: 42, y: topY + 6, size: 7.5, font, color: accent });
    page.drawText('NOTES', { x: cueX + 10, y: topY + 6, size: 7.5, font, color: accent });
    page.drawText('SUMMARY', { x: 42, y: summaryY - 16, size: 7.5, font, color: accent });
  } else {
    // Weekly Study / Work Planner
    const days = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY', 'TOP PRIORITIES'];
    const cols = 2;
    const rows = 4;
    const gap = 12;
    const boxW = (A4_W - 72 - gap) / cols;
    const boxH = (topY - 56 - gap * (rows - 1)) / rows;
    days.forEach((label, idx) => {
      const c = idx % cols;
      const r = Math.floor(idx / cols);
      const x = 36 + c * (boxW + gap);
      const y = topY - 12 - (r + 1) * boxH - r * gap;
      page.drawRectangle({ x, y, width: boxW, height: boxH, borderColor: accent, borderWidth: 0.9 });
      page.drawRectangle({ x, y: y + boxH - 22, width: boxW, height: 22, color: rgb(0.93, 0.95, 0.98) });
      page.drawText(label, { x: x + 10, y: y + boxH - 14, size: 8.5, font, color: accent });
      for (let ly = y + boxH - 42; ly > y + 10; ly -= 18) {
        page.drawLine({ start: { x: x + 10, y: ly }, end: { x: x + boxW - 10, y: ly }, thickness: 0.45, color: primary });
      }
    });
  }

  return doc.save();
}

/**
 * Compress a PDF locally toward a target KB limit by re-rendering pages at tuned scale & JPEG quality.
 */
export async function compressPdfToTargetKB(opts: {
  sourceBytes: ArrayBuffer;
  targetKB: number;
  grayscale?: boolean;
  onProgress?: (msg: string) => void;
}): Promise<{ bytes: Uint8Array; finalKB: number; qualityUsed: number; scaleUsed: number }> {
  const totalPages = await getPdfPageCount(opts.sourceBytes);
  const attempts: Array<{ scale: number; quality: number }> = [
    { scale: 1.5, quality: 0.78 },
    { scale: 1.25, quality: 0.65 },
    { scale: 1.1, quality: 0.52 },
    { scale: 0.95, quality: 0.42 },
    { scale: 0.8, quality: 0.34 },
    { scale: 0.68, quality: 0.28 },
  ];

  let bestBytes = new Uint8Array();
  let bestScale = 1.0;
  let bestQuality = 0.5;

  for (const attempt of attempts) {
    opts.onProgress?.(`Trying ${Math.round(attempt.scale * 72)} DPI · Q${Math.round(attempt.quality * 100)}…`);
    const outDoc = await PDFDocument.create();
    for (let p = 1; p <= totalPages; p++) {
      const rendered = await renderPdfPageToDataUrl(opts.sourceBytes, p, attempt.scale, opts.grayscale);
      const imgEl = await new Promise<HTMLImageElement>((res) => {
        const im = new Image();
        im.onload = () => res(im);
        im.src = rendered.dataUrl;
      });
      const cv = document.createElement('canvas');
      cv.width = imgEl.width;
      cv.height = imgEl.height;
      const ctx = cv.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.drawImage(imgEl, 0, 0);
      const jpgUrl = cv.toDataURL('image/jpeg', attempt.quality);
      const embedded = await embedImageDataUrl(outDoc, jpgUrl);
      const page = outDoc.addPage([A4_W, (imgEl.height / imgEl.width) * A4_W]);
      page.drawImage(embedded, { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() });
    }
    const saved = await outDoc.save();
    bestBytes = saved;
    bestScale = attempt.scale;
    bestQuality = attempt.quality;
    if (saved.byteLength / 1024 <= opts.targetKB) {
      break;
    }
  }

  return {
    bytes: bestBytes,
    finalKB: bestBytes.byteLength / 1024,
    qualityUsed: bestQuality,
    scaleUsed: bestScale,
  };
}

/**
 * Stamp page numbers + optional header/footer text across every page of an existing PDF.
 */
export async function stampPdfHeadersFooters(opts: {
  sourceBytes: ArrayBuffer;
  headerText?: string;
  footerText?: string;
  addPageNumbers: boolean;
  position: 'bottom-center' | 'bottom-right' | 'top-right';
  startNumber: number;
  fontSize: number;
}): Promise<Uint8Array> {
  const doc = await PDFDocument.load(opts.sourceBytes.slice(0));
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const total = pages.length;

  pages.forEach((page, idx) => {
    const { width, height } = page.getSize();
    const num = opts.startNumber + idx;
    const size = Math.max(7, Math.min(16, opts.fontSize || 9));
    const color = rgb(0.36, 0.4, 0.48);

    if (opts.headerText?.trim()) {
      page.drawText(opts.headerText.trim(), { x: 28, y: height - 22, size, font, color });
    }
    if (opts.footerText?.trim()) {
      page.drawText(opts.footerText.trim(), { x: 28, y: 16, size, font, color });
    }
    if (opts.addPageNumbers) {
      const label = `Page ${num} of ${opts.startNumber + total - 1}`;
      const tw = font.widthOfTextAtSize(label, size);
      const x =
        opts.position === 'bottom-center'
          ? (width - tw) / 2
          : width - tw - 28;
      const y = opts.position === 'top-right' ? height - 22 : 16;
      page.drawText(label, { x, y, size, font, color });
    }
  });

  return doc.save();
}

/**
 * Generate a crisp A4 4-up or single DL Envelope Address Label PDF.
 */
export async function buildAddressLabelPdf(opts: {
  fromText: string;
  toText: string;
  badgeText?: string;
  mode: 'single' | '4up';
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([A4_W, A4_H]);

  const drawBox = (x: number, y: number, w: number, h: number) => {
    page.drawRectangle({
      x,
      y,
      width: w,
      height: h,
      borderColor: rgb(0.55, 0.6, 0.68),
      borderWidth: 0.9,
      borderDashArray: opts.mode === '4up' ? [4, 3] : undefined,
      color: rgb(1, 1, 1),
    });

    if (opts.badgeText?.trim()) {
      const bText = opts.badgeText.trim().toUpperCase();
      const bw = fontBold.widthOfTextAtSize(bText, 8) + 14;
      page.drawRectangle({ x: x + w - bw - 14, y: y + h - 28, width: bw, height: 16, color: rgb(0.09, 0.12, 0.18) });
      page.drawText(bText, { x: x + w - bw - 7, y: y + h - 23, size: 8, font: fontBold, color: rgb(1, 1, 1) });
    }

    const toLines = opts.toText.split('\n').map((l) => l.trim()).filter(Boolean);
    page.drawText('TO:', { x: x + 22, y: y + h - 38, size: 8.5, font: fontBold, color: rgb(0.4, 0.45, 0.52) });
    let ty = y + h - 56;
    toLines.forEach((line, i) => {
      page.drawText(line.slice(0, 48), {
        x: x + 22,
        y: ty,
        size: i === 0 ? (opts.mode === 'single' ? 14 : 11) : (opts.mode === 'single' ? 11.5 : 9.5),
        font: i === 0 ? fontBold : font,
        color: rgb(0.08, 0.1, 0.15),
      });
      ty -= opts.mode === 'single' ? 17 : 13;
    });

    const fromLines = opts.fromText.split('\n').map((l) => l.trim()).filter(Boolean);
    if (fromLines.length) {
      page.drawLine({ start: { x: x + 22, y: y + 66 }, end: { x: x + w - 22, y: y + 66 }, thickness: 0.6, color: rgb(0.8, 0.83, 0.88) });
      page.drawText('FROM:', { x: x + 22, y: y + 52, size: 7.5, font: fontBold, color: rgb(0.45, 0.5, 0.58) });
      let fy = y + 39;
      fromLines.slice(0, 3).forEach((line) => {
        page.drawText(line.slice(0, 54), { x: x + 22, y: fy, size: 8.5, font, color: rgb(0.28, 0.33, 0.4) });
        fy -= 11;
      });
    }
  };

  if (opts.mode === 'single') {
    drawBox(48, A4_H - 340, A4_W - 96, 265);
  } else {
    const gap = 14;
    const cw = (A4_W - 56 - gap) / 2;
    const ch = 220;
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 2; c++) {
        drawBox(28 + c * (cw + gap), A4_H - 80 - (r + 1) * ch - r * gap, cw, ch);
      }
    }
  }

  return doc.save();
}
