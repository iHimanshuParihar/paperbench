import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Download,
  FileArchive,
  FilePlus2,
  Image as ImageIcon,
  LayoutGrid,
  RotateCw,
  Trash2,
} from 'lucide-react';
import JSZip from 'jszip';
import { PDFDocument, degrees } from 'pdf-lib';
import { DropZone } from '../components/DropZone';
import { A4_H, A4_W, buildNUpPdf, embedImageDataUrl, getPdfPageCount, renderPdfPageToDataUrl } from '../utils/pdfEngine';
import { downloadBlob, downloadBytes } from '../utils/format';

interface ManagedPage {
  uid: string;
  sourceIdx: number;
  pageNum: number; // 1-indexed inside source
  thumb: string;
  rotation: number;
  fileName: string;
}

interface PdfWorkbenchStudioProps {
  initialFile?: File | null;
  onNotify: (msg: string, tone?: 'ok' | 'info' | 'err') => void;
}

export const PdfWorkbenchStudio: React.FC<PdfWorkbenchStudioProps> = ({ initialFile, onNotify }) => {
  const [tab, setTab] = useState<'workbench' | 'nup' | 'images-to-pdf'>('workbench');

  // Workbench state
  const [sources, setSources] = useState<ArrayBuffer[]>([]);
  const [pages, setPages] = useState<ManagedPage[]>([]);
  const [splitRange, setSplitRange] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [progress, setProgress] = useState<string>('');

  // N-Up state
  const [nupFile, setNupFile] = useState<File | null>(null);
  const [nupPerPage, setNupPerPage] = useState<2 | 4 | 6 | 8>(4);
  const [nupOrientation, setNupOrientation] = useState<'auto' | 'portrait' | 'landscape'>('auto');
  const [nupGrayscale, setNupGrayscale] = useState<boolean>(true);
  const [nupBorders, setNupBorders] = useState<boolean>(true);

  // Images -> PDF
  const [imgFiles, setImgFiles] = useState<File[]>([]);
  const [imgMargin, setImgMargin] = useState<number>(18);

  const loadPdfFiles = async (files: File[]) => {
    const pdfs = files.filter((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
    if (!pdfs.length) {
      onNotify('Please select PDF files.', 'err');
      return;
    }
    setLoading(true);
    try {
      const nextSources = [...sources];
      const nextPages = [...pages];
      for (const file of pdfs) {
        setProgress(`Reading ${file.name}…`);
        const buf = await file.arrayBuffer();
        const sIdx = nextSources.length;
        nextSources.push(buf);
        const total = await getPdfPageCount(buf);
        for (let p = 1; p <= total; p++) {
          setProgress(`Rendering ${file.name} (${p}/${total})…`);
          const { dataUrl } = await renderPdfPageToDataUrl(buf, p, 0.55);
          nextPages.push({
            uid: `${sIdx}-${p}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            sourceIdx: sIdx,
            pageNum: p,
            thumb: dataUrl,
            rotation: 0,
            fileName: file.name,
          });
        }
      }
      setSources(nextSources);
      setPages(nextPages);
      onNotify(`Loaded ${pdfs.length} PDF(s) — ${nextPages.length} total pages`, 'ok');
    } catch (e) {
      onNotify(`Error loading PDF: ${(e as Error).message}`, 'err');
    } finally {
      setLoading(false);
      setProgress('');
    }
  };

  React.useEffect(() => {
    if (initialFile && (initialFile.type === 'application/pdf' || initialFile.name.endsWith('.pdf'))) {
      loadPdfFiles([initialFile]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFile]);

  const movePage = (idx: number, dir: -1 | 1) => {
    const next = [...pages];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    setPages(next);
  };

  const rotatePage = (idx: number) => {
    setPages((prev) => prev.map((p, i) => (i === idx ? { ...p, rotation: (p.rotation + 90) % 360 } : p)));
  };

  const removePage = (idx: number) => {
    setPages((prev) => prev.filter((_, i) => i !== idx));
  };

  const parseRangeIndices = (raw: string, max: number): number[] => {
    if (!raw.trim()) return Array.from({ length: max }, (_, i) => i);
    const out: number[] = [];
    raw.split(',').forEach((part) => {
      const m = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
      if (!m) return;
      const start = Math.max(1, Number(m[1]));
      const end = m[2] ? Math.min(max, Number(m[2])) : start;
      for (let i = start; i <= end; i++) {
        if (i >= 1 && i <= max) out.push(i - 1);
      }
    });
    return out.length ? out : Array.from({ length: max }, (_, i) => i);
  };

  const exportMergedPdf = async () => {
    if (!pages.length) return;
    setLoading(true);
    setProgress('Exporting PDF…');
    try {
      const outDoc = await PDFDocument.create();
      const loadedCache = new Map<number, PDFDocument>();
      const indices = parseRangeIndices(splitRange, pages.length);

      for (const idx of indices) {
        const p = pages[idx];
        let srcDoc = loadedCache.get(p.sourceIdx);
        if (!srcDoc) {
          srcDoc = await PDFDocument.load(sources[p.sourceIdx]);
          loadedCache.set(p.sourceIdx, srcDoc);
        }
        const [copied] = await outDoc.copyPages(srcDoc, [p.pageNum - 1]);
        if (p.rotation) {
          const cur = copied.getRotation().angle;
          copied.setRotation(degrees((cur + p.rotation) % 360));
        }
        outDoc.addPage(copied);
      }

      const bytes = await outDoc.save();
      downloadBytes(bytes, splitRange.trim() ? 'Paperbench_Extracted.pdf' : 'Paperbench_Merged.pdf');
      onNotify(`Exported ${indices.length} page(s)!`, 'ok');
    } catch (e) {
      onNotify(`Export failed: ${(e as Error).message}`, 'err');
    } finally {
      setLoading(false);
      setProgress('');
    }
  };

  const exportPagesAsZip = async () => {
    if (!pages.length) return;
    setLoading(true);
    try {
      const zip = new JSZip();
      for (let i = 0; i < pages.length; i++) {
        const p = pages[i];
        setProgress(`Exporting PNG ${i + 1}/${pages.length}…`);
        const { dataUrl } = await renderPdfPageToDataUrl(sources[p.sourceIdx], p.pageNum, 1.8);
        const base64 = dataUrl.split(',')[1];
        zip.file(`page_${String(i + 1).padStart(2, '0')}.jpg`, base64, { base64: true });
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      downloadBlob(blob, 'Paperbench_PDF_Pages.zip');
      onNotify(`Exported ${pages.length} high-res images as ZIP!`, 'ok');
    } finally {
      setLoading(false);
      setProgress('');
    }
  };

  const runNUp = async () => {
    if (!nupFile) {
      onNotify('Upload a PDF file first.', 'err');
      return;
    }
    setLoading(true);
    try {
      const buf = await nupFile.arrayBuffer();
      const bytes = await buildNUpPdf({
        sourceBytes: buf,
        perPage: nupPerPage,
        orientation: nupOrientation,
        grayscale: nupGrayscale,
        borders: nupBorders,
        onProgress: (done, total) => setProgress(`Imposing page ${done}/${total}…`),
      });
      downloadBytes(bytes, `${nupFile.name.replace(/\.pdf$/i, '')}_${nupPerPage}up_A4.pdf`);
      onNotify(`Created ${nupPerPage}-up cheat-sheet PDF!`, 'ok');
    } catch (e) {
      onNotify(`N-Up failed: ${(e as Error).message}`, 'err');
    } finally {
      setLoading(false);
      setProgress('');
    }
  };

  const runImagesToPdf = async () => {
    if (!imgFiles.length) return;
    setLoading(true);
    try {
      const doc = await PDFDocument.create();
      for (let i = 0; i < imgFiles.length; i++) {
        const file = imgFiles[i];
        setProgress(`Embedding image ${i + 1}/${imgFiles.length}…`);
        const dataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.readAsDataURL(file);
        });
        // Convert WebP or PNG safely via canvas to crisp JPEG
        const imgEl = await new Promise<HTMLImageElement>((resolve) => {
          const im = new Image();
          im.onload = () => resolve(im);
          im.src = dataUrl;
        });
        const cv = document.createElement('canvas');
        cv.width = imgEl.width;
        cv.height = imgEl.height;
        const ctx = cv.getContext('2d')!;
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, cv.width, cv.height);
        ctx.drawImage(imgEl, 0, 0);
        const jpgUrl = cv.toDataURL('image/jpeg', 0.9);
        const embedded = await embedImageDataUrl(doc, jpgUrl);
        const page = doc.addPage([A4_W, A4_H]);
        const maxW = A4_W - imgMargin * 2;
        const maxH = A4_H - imgMargin * 2;
        const scale = Math.min(maxW / embedded.width, maxH / embedded.height);
        const dw = embedded.width * scale;
        const dh = embedded.height * scale;
        page.drawImage(embedded, {
          x: (A4_W - dw) / 2,
          y: (A4_H - dh) / 2,
          width: dw,
          height: dh,
        });
      }
      const bytes = await doc.save();
      downloadBytes(bytes, `Paperbench_Images_${imgFiles.length}_pages.pdf`);
      onNotify(`Combined ${imgFiles.length} images into one A4 PDF!`, 'ok');
    } finally {
      setLoading(false);
      setProgress('');
    }
  };

  return (
    <div className="flex flex-col gap-5 dp-enter">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setTab('workbench')} className={tab === 'workbench' ? 'dp-btn-primary' : 'dp-btn-secondary'}>
          <FilePlus2 size={15} /> Merge / Split / Reorder
        </button>
        <button type="button" onClick={() => setTab('nup')} className={tab === 'nup' ? 'dp-btn-primary' : 'dp-btn-secondary'}>
          <LayoutGrid size={15} /> N-Up Booklet &amp; Cheat-Sheet
        </button>
        <button type="button" onClick={() => setTab('images-to-pdf')} className={tab === 'images-to-pdf' ? 'dp-btn-primary' : 'dp-btn-secondary'}>
          <ImageIcon size={15} /> Images → A4 PDF
        </button>
      </div>

      {loading && (
        <div className="dp-card px-4 py-3 text-[13px] font-semibold flex items-center gap-2" style={{ color: 'var(--dp-primary)', background: 'var(--dp-primary-soft)' }}>
          <span className="inline-block w-2 h-2 rounded-full bg-blue-600 animate-ping" />
          {progress || 'Processing locally…'}
        </div>
      )}

      {tab === 'workbench' && (
        <div className="flex flex-col gap-4">
          <div className="dp-card p-5 flex flex-col gap-4">
            <DropZone accept="application/pdf" multiple compact label="Drop one or more PDFs to merge, split, reorder, or rotate" sublabel="Add extra PDFs anytime to append their pages" onFiles={loadPdfFiles} />

            {pages.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t" style={{ borderColor: 'var(--dp-border)' }}>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[12.5px] font-bold font-mono-num">{pages.length} pages</span>
                  <input
                    className="dp-input font-mono-num text-[12px]"
                    style={{ width: '210px' }}
                    placeholder="Extract range e.g. 1-3, 5"
                    value={splitRange}
                    onChange={(e) => setSplitRange(e.target.value)}
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="dp-btn-secondary" onClick={() => { setPages([]); setSources([]); }}>
                    <Trash2 size={14} /> Clear
                  </button>
                  <button type="button" className="dp-btn-secondary" onClick={exportPagesAsZip} disabled={loading}>
                    <FileArchive size={14} /> Export JPG ZIP
                  </button>
                  <button type="button" className="dp-btn-primary" onClick={exportMergedPdf} disabled={loading}>
                    <Download size={15} /> {splitRange.trim() ? 'Download Selected Range' : 'Download Merged PDF'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {pages.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
              {pages.map((p, idx) => (
                <div key={p.uid} className="dp-card p-2.5 flex flex-col gap-2">
                  <div className="drafting-canvas rounded-lg overflow-hidden aspect-[3/4] flex items-center justify-center border" style={{ borderColor: 'var(--dp-border)' }}>
                    <img
                      src={p.thumb}
                      alt={`Page ${idx + 1}`}
                      className="max-w-full max-h-full object-contain transition-transform"
                      style={{ transform: `rotate(${p.rotation}deg)` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-mono-num">
                    <span className="font-bold">#{idx + 1}</span>
                    <span className="truncate max-w-[100px]" style={{ color: 'var(--dp-muted)' }}>{p.fileName}</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    <button type="button" title="Move left" disabled={idx === 0} onClick={() => movePage(idx, -1)} className="rounded-md py-1 border flex justify-center cursor-pointer disabled:opacity-30" style={{ borderColor: 'var(--dp-border)' }}><ArrowLeft size={13} /></button>
                    <button type="button" title="Move right" disabled={idx === pages.length - 1} onClick={() => movePage(idx, 1)} className="rounded-md py-1 border flex justify-center cursor-pointer disabled:opacity-30" style={{ borderColor: 'var(--dp-border)' }}><ArrowRight size={13} /></button>
                    <button type="button" title="Rotate 90°" onClick={() => rotatePage(idx)} className="rounded-md py-1 border flex justify-center cursor-pointer" style={{ borderColor: 'var(--dp-border)' }}><RotateCw size={13} /></button>
                    <button type="button" title="Delete" onClick={() => removePage(idx)} className="rounded-md py-1 border flex justify-center cursor-pointer text-rose-600" style={{ borderColor: 'var(--dp-border)' }}><Trash2 size={13} /></button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'nup' && (
        <div className="grid grid-cols-1 xl:grid-cols-[380px_1fr] gap-5">
          <div className="dp-card p-5 flex flex-col gap-4 h-fit">
            <div>
              <label className="dp-label">Pages per A4 Sheet (Cut print cost up to 75%!)</label>
              <div className="grid grid-cols-4 gap-2">
                {([2, 4, 6, 8] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setNupPerPage(n)}
                    className="rounded-lg py-2 font-mono-num text-[13px] font-bold border cursor-pointer"
                    style={{
                      background: nupPerPage === n ? 'var(--dp-primary)' : 'var(--dp-surface)',
                      color: nupPerPage === n ? '#fff' : 'var(--dp-ink-soft)',
                      borderColor: nupPerPage === n ? 'var(--dp-primary)' : 'var(--dp-border-strong)',
                    }}
                  >
                    {n}-Up
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="dp-label">Orientation</label>
              <select className="dp-input" value={nupOrientation} onChange={(e) => setNupOrientation(e.target.value as 'auto' | 'portrait' | 'landscape')}>
                <option value="auto">Auto (Optimal fit)</option>
                <option value="landscape">Landscape A4</option>
                <option value="portrait">Portrait A4</option>
              </select>
            </div>

            <label className="flex items-center justify-between text-[12.5px] font-semibold cursor-pointer">
              <span>Ink-Saver Grayscale Mode</span>
              <input type="checkbox" checked={nupGrayscale} onChange={(e) => setNupGrayscale(e.target.checked)} className="accent-blue-700 w-4 h-4" />
            </label>
            <label className="flex items-center justify-between text-[12.5px] font-semibold cursor-pointer">
              <span>Draw Cell Borders</span>
              <input type="checkbox" checked={nupBorders} onChange={(e) => setNupBorders(e.target.checked)} className="accent-blue-700 w-4 h-4" />
            </label>

            <button type="button" className="dp-btn-primary w-full" onClick={runNUp} disabled={!nupFile || loading}>
              <Download size={15} /> {loading ? 'Imposing PDF…' : `Generate ${nupPerPage}-Up A4 PDF`}
            </button>
          </div>

          <div className="dp-card p-5 flex flex-col gap-4">
            <DropZone
              accept="application/pdf"
              label={nupFile ? `Loaded: ${nupFile.name}` : 'Drop lecture slides, syllabus, or multi-page PDF'}
              sublabel="Packs 2–8 pages per A4 sheet locally for cheap revision printing"
              onFiles={(files) => {
                if (files[0]) {
                  setNupFile(files[0]);
                  onNotify(`Ready to impose ${files[0].name}`, 'info');
                }
              }}
            />
            <div className="drafting-canvas rounded-2xl p-6 flex items-center justify-center border" style={{ borderColor: 'var(--dp-border)' }}>
              <div
                className="bg-white shadow-xl rounded-sm p-3 grid gap-2"
                style={{
                  width: nupPerPage === 4 && nupOrientation !== 'landscape' ? '240px' : '340px',
                  aspectRatio: nupPerPage === 4 && nupOrientation !== 'landscape' ? '210 / 297' : '297 / 210',
                  gridTemplateColumns: `repeat(${nupPerPage === 8 ? 4 : nupPerPage === 6 ? 3 : 2}, 1fr)`,
                }}
              >
                {Array.from({ length: nupPerPage }).map((_, i) => (
                  <div
                    key={i}
                    className={`rounded-sm flex items-center justify-center font-mono-num text-[11px] font-bold ${nupBorders ? 'border border-slate-300' : ''} ${nupGrayscale ? 'bg-slate-100 text-slate-600' : 'bg-blue-50 text-blue-700'}`}
                  >
                    Page {i + 1}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'images-to-pdf' && (
        <div className="dp-card p-5 flex flex-col gap-4">
          <DropZone
            accept="image/*"
            multiple
            label="Drop photos of notes, assignments, mark sheets, or receipts"
            sublabel="Combines all selected images cleanly into one crisp A4 PDF"
            onFiles={(files) => setImgFiles((prev) => [...prev, ...files])}
          />
          {imgFiles.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t" style={{ borderColor: 'var(--dp-border)' }}>
              <div className="flex items-center gap-3">
                <span className="text-[13px] font-bold font-mono-num">{imgFiles.length} image(s)</span>
                <label className="text-[12px] font-semibold flex items-center gap-2">
                  Margin (pt)
                  <input type="number" className="dp-input font-mono-num text-[12px]" style={{ width: '74px' }} value={imgMargin} onChange={(e) => setImgMargin(Math.max(0, Number(e.target.value) || 0))} />
                </label>
              </div>
              <div className="flex gap-2">
                <button type="button" className="dp-btn-secondary" onClick={() => setImgFiles([])}>Clear</button>
                <button type="button" className="dp-btn-primary" onClick={runImagesToPdf} disabled={loading}>
                  <Download size={15} /> Export A4 PDF
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
