import React, { useEffect, useRef, useState } from 'react';
import { Download, FileArchive, RotateCw, Sparkles } from 'lucide-react';
import JSZip from 'jszip';
import { DropZone } from '../components/DropZone';
import {
  applyDocumentFilter,
  canvasToBlob,
  compressToTargetKB,
  loadImageFromFile,
  ScanFilterMode,
} from '../utils/canvasEngine';
import { downloadBlob, formatBytes, safeSlug } from '../utils/format';

interface ScanConvertStudioProps {
  onNotify: (msg: string, tone?: 'ok' | 'info' | 'err') => void;
}

export const ScanConvertStudio: React.FC<ScanConvertStudioProps> = ({ onNotify }) => {
  const [tab, setTab] = useState<'scan' | 'batch'>('scan');

  // Scan Polish
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [filterMode, setFilterMode] = useState<ScanFilterMode>('magic-bw');
  const [brightness, setBrightness] = useState<number>(8);
  const [contrast, setContrast] = useState<number>(28);
  const [bwThreshold, setBwThreshold] = useState<number>(172);
  const [rotation, setRotation] = useState<number>(0);
  const [targetKB, setTargetKB] = useState<number>(150);
  const [outBlob, setOutBlob] = useState<Blob | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Batch converter
  const [batchFiles, setBatchFiles] = useState<File[]>([]);
  const [batchFormat, setBatchFormat] = useState<'image/jpeg' | 'image/png' | 'image/webp'>('image/webp');
  const [batchWidth, setBatchWidth] = useState<number>(1400);
  const [batchQuality, setBatchQuality] = useState<number>(0.82);
  const [busy, setBusy] = useState<boolean>(false);

  const handleScanFile = async (files: File[]) => {
    if (!files[0]) return;
    const loaded = await loadImageFromFile(files[0]);
    setImg(loaded);
    setFileName(files[0].name);
    setRotation(0);
    onNotify(`Loaded ${files[0].name}`, 'info');
  };

  useEffect(() => {
    if (!img || !canvasRef.current) return;
    const timer = setTimeout(async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rotated = rotation % 180 !== 0;
      const maxEdge = 1600;
      const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
      const dw = Math.round(img.width * scale);
      const dh = Math.round(img.height * scale);
      canvas.width = rotated ? dh : dw;
      canvas.height = rotated ? dw : dh;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();
      applyDocumentFilter(ctx, canvas.width, canvas.height, filterMode, brightness, contrast, bwThreshold);
      const res = await compressToTargetKB(canvas, 'image/jpeg', 10, targetKB);
      setOutBlob(res.blob);
    }, 90);
    return () => clearTimeout(timer);
  }, [img, filterMode, brightness, contrast, bwThreshold, rotation, targetKB]);

  const downloadScan = () => {
    if (!outBlob) return;
    downloadBlob(outBlob, `${safeSlug(fileName.replace(/\.[^.]+$/, ''))}_SCANNED_${Math.round(outBlob.size / 1024)}KB.jpg`);
    onNotify('Polished scan downloaded!', 'ok');
  };

  const runBatchZip = async () => {
    if (!batchFiles.length) return;
    setBusy(true);
    try {
      const zip = new JSZip();
      const ext = batchFormat === 'image/png' ? 'png' : batchFormat === 'image/webp' ? 'webp' : 'jpg';
      for (const file of batchFiles) {
        const im = await loadImageFromFile(file);
        const scale = batchWidth > 0 ? Math.min(1, batchWidth / im.width) : 1;
        const cv = document.createElement('canvas');
        cv.width = Math.round(im.width * scale);
        cv.height = Math.round(im.height * scale);
        const ctx = cv.getContext('2d')!;
        if (batchFormat === 'image/jpeg') {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, cv.width, cv.height);
        }
        ctx.drawImage(im, 0, 0, cv.width, cv.height);
        const blob = await canvasToBlob(cv, batchFormat, batchQuality);
        zip.file(`${safeSlug(file.name.replace(/\.[^.]+$/, ''))}.${ext}`, blob);
      }
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      downloadBlob(zipBlob, `Paperbench_Batch_${batchFiles.length}_${ext.toUpperCase()}.zip`);
      onNotify(`Converted ${batchFiles.length} images to ${ext.toUpperCase()} ZIP!`, 'ok');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-5 dp-enter">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setTab('scan')} className={tab === 'scan' ? 'dp-btn-primary' : 'dp-btn-secondary'}>
          <Sparkles size={15} /> Magic Scan Polish
        </button>
        <button type="button" onClick={() => setTab('batch')} className={tab === 'batch' ? 'dp-btn-primary' : 'dp-btn-secondary'}>
          <FileArchive size={15} /> Batch Convert &amp; Resize (ZIP)
        </button>
      </div>

      {tab === 'scan' ? (
        <div className="grid grid-cols-1 xl:grid-cols-[340px_1fr] gap-5">
          <div className="dp-card p-5 flex flex-col gap-4 h-fit">
            <div>
              <label className="dp-label">Document Filter</label>
              <div className="grid grid-cols-2 gap-2">
                {([
                  ['magic-bw', 'Magic B&W'],
                  ['grayscale', 'Grayscale'],
                  ['vivid', 'Vivid Color'],
                  ['original', 'Original'],
                ] as const).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setFilterMode(val)}
                    className="rounded-lg py-2 text-[12px] font-semibold border cursor-pointer"
                    style={{
                      background: filterMode === val ? 'var(--dp-primary)' : 'var(--dp-surface)',
                      color: filterMode === val ? '#fff' : 'var(--dp-ink-soft)',
                      borderColor: filterMode === val ? 'var(--dp-primary)' : 'var(--dp-border-strong)',
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex justify-between text-[11.5px] font-semibold mb-1"><span>Brightness</span><span className="font-mono-num">{brightness}</span></div>
              <input type="range" min={-60} max={80} value={brightness} onChange={(e) => setBrightness(Number(e.target.value))} className="dp-range" />
            </div>

            <div>
              <div className="flex justify-between text-[11.5px] font-semibold mb-1"><span>Contrast</span><span className="font-mono-num">{contrast}</span></div>
              <input type="range" min={-20} max={100} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} className="dp-range" />
            </div>

            {filterMode === 'magic-bw' && (
              <div>
                <div className="flex justify-between text-[11.5px] font-semibold mb-1"><span>Paper Whiteness Cutoff</span><span className="font-mono-num">{bwThreshold}</span></div>
                <input type="range" min={90} max={235} value={bwThreshold} onChange={(e) => setBwThreshold(Number(e.target.value))} className="dp-range" />
              </div>
            )}

            <div>
              <label className="dp-label">Max File Size (KB)</label>
              <input type="number" className="dp-input font-mono-num" min={15} max={2000} value={targetKB} onChange={(e) => setTargetKB(Math.max(15, Number(e.target.value) || 150))} />
            </div>

            <div className="flex gap-2">
              <button type="button" className="dp-btn-secondary flex-1" onClick={() => setRotation((r) => (r + 90) % 360)}>
                <RotateCw size={14} /> Rotate
              </button>
              <button type="button" className="dp-btn-primary flex-1" disabled={!outBlob} onClick={downloadScan}>
                <Download size={14} /> {outBlob ? formatBytes(outBlob.size) : 'Save'}
              </button>
            </div>
          </div>

          <div className="dp-card p-5 flex flex-col gap-4">
            {!img ? (
              <DropZone accept="image/*" label="Drop a shadowed phone photo of notes, receipts, or documents" sublabel="Magic B&W lifts grey paper to razor-sharp white without watermarks" onFiles={handleScanFile} />
            ) : (
              <>
                <div className="flex justify-between items-center">
                  <span className="text-[13px] font-bold truncate">{fileName}</span>
                  <label className="dp-btn-secondary cursor-pointer !min-h-[34px]">
                    Replace
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files && handleScanFile(Array.from(e.target.files))} />
                  </label>
                </div>
                <div className="drafting-canvas rounded-2xl p-4 flex justify-center border" style={{ borderColor: 'var(--dp-border)' }}>
                  <canvas ref={canvasRef} className="max-w-full max-h-[520px] shadow-2xl rounded-sm bg-white" />
                </div>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="dp-card p-5 flex flex-col gap-4">
          <DropZone
            accept="image/*"
            multiple
            label="Drop multiple images (JPG / PNG / WebP) to resize & convert together"
            sublabel="Exports all converted files neatly inside one ZIP archive"
            onFiles={(files) => setBatchFiles((prev) => [...prev, ...files])}
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="dp-label">Target Format</label>
              <select className="dp-input" value={batchFormat} onChange={(e) => setBatchFormat(e.target.value as 'image/jpeg' | 'image/png' | 'image/webp')}>
                <option value="image/webp">WebP (Smallest)</option>
                <option value="image/jpeg">JPEG (Universal)</option>
                <option value="image/png">PNG (Lossless)</option>
              </select>
            </div>
            <div>
              <label className="dp-label">Max Width (px, 0 = original)</label>
              <input type="number" className="dp-input font-mono-num" value={batchWidth} onChange={(e) => setBatchWidth(Math.max(0, Number(e.target.value) || 0))} />
            </div>
            <div>
              <label className="dp-label">Quality ({Math.round(batchQuality * 100)}%)</label>
              <input type="range" min={0.2} max={1} step={0.02} value={batchQuality} onChange={(e) => setBatchQuality(Number(e.target.value))} className="dp-range mt-2" />
            </div>
          </div>
          {batchFiles.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t" style={{ borderColor: 'var(--dp-border)' }}>
              <span className="font-mono-num text-[13px] font-bold">{batchFiles.length} file(s) queued</span>
              <div className="flex gap-2">
                <button type="button" className="dp-btn-secondary" onClick={() => setBatchFiles([])}>Clear</button>
                <button type="button" className="dp-btn-primary" disabled={busy} onClick={runBatchZip}>
                  <FileArchive size={15} /> {busy ? 'Converting…' : 'Convert & Download ZIP'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
