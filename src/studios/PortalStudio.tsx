import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Download, RotateCw, ShieldCheck, AlertCircle, Save, RefreshCw } from 'lucide-react';
import { PORTAL_PRESETS, PortalPreset } from '../data/presets';
import { DropZone } from '../components/DropZone';
import {
  applySignatureCleanup,
  compressToTargetKB,
  loadImageFromDataUrl,
  loadImageFromFile,
} from '../utils/canvasEngine';
import { downloadBlob, formatBytes, safeSlug, todayStamp } from '../utils/format';
import { loadVault, saveVault } from '../utils/vault';

interface PortalStudioProps {
  initialFile?: File | null;
  onNotify: (msg: string, tone?: 'ok' | 'info' | 'err') => void;
}

export const PortalStudio: React.FC<PortalStudioProps> = ({ initialFile, onNotify }) => {
  const [presetId, setPresetId] = useState<string>('ssc-photo');
  const basePreset: PortalPreset = useMemo(
    () => PORTAL_PRESETS.find((p) => p.id === presetId) || PORTAL_PRESETS[0],
    [presetId]
  );

  // Editable custom resolution, KB range, mode & format
  const [isCustomMode, setIsCustomMode] = useState<boolean>(false);
  const [customW, setCustomW] = useState<number>(basePreset.widthPx);
  const [customH, setCustomH] = useState<number>(basePreset.heightPx);
  const [customMinKB, setCustomMinKB] = useState<number>(basePreset.minKB);
  const [customMaxKB, setCustomMaxKB] = useState<number>(basePreset.maxKB);
  const [customFormat, setCustomFormat] = useState<'image/jpeg' | 'image/png'>(basePreset.format);
  const [customKind, setCustomKind] = useState<'photo' | 'signature'>(basePreset.kind);

  const preset: PortalPreset = useMemo(
    () =>
      isCustomMode
        ? {
            id: 'custom',
            group: 'Indian Exams',
            name: 'Custom Resolution',
            kind: customKind,
            widthPx: Math.max(40, Math.min(4000, Number(customW) || 400)),
            heightPx: Math.max(40, Math.min(4000, Number(customH) || 400)),
            minKB: Math.max(1, Number(customMinKB) || 5),
            maxKB: Math.max(5, Number(customMaxKB) || 200),
            format: customFormat,
            bgHint: 'Exact custom pixel dimensions & file size target',
            notes: `Custom ${customW}×${customH} px · ${customMinKB}–${customMaxKB} KB`,
            supportsDateStamp: true,
          }
        : {
            ...basePreset,
            widthPx: Math.max(40, Math.min(4000, Number(customW) || basePreset.widthPx)),
            heightPx: Math.max(40, Math.min(4000, Number(customH) || basePreset.heightPx)),
            minKB: Math.max(1, Number(customMinKB) || basePreset.minKB),
            maxKB: Math.max(5, Number(customMaxKB) || basePreset.maxKB),
            format: customFormat,
          },
    [isCustomMode, basePreset, customKind, customW, customH, customMinKB, customMaxKB, customFormat]
  );

  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [zoom, setZoom] = useState<number>(1);
  const [offsetX, setOffsetX] = useState<number>(0);
  const [offsetY, setOffsetY] = useState<number>(0);
  const [rotation, setRotation] = useState<number>(0);
  const [brightness, setBrightness] = useState<number>(100);
  const [contrast, setContrast] = useState<number>(105);
  const [showFaceGuide, setShowFaceGuide] = useState<boolean>(true);

  // Photo Name + Date stamp
  const [addDateStamp, setAddDateStamp] = useState<boolean>(false);
  const [candidateName, setCandidateName] = useState<string>(() => loadVault().fullName || '');
  const [photoDate, setPhotoDate] = useState<string>(() => todayStamp());

  // Signature cleanup controls
  const [sigThreshold, setSigThreshold] = useState<number>(195);
  const [sigInk, setSigInk] = useState<'original' | 'black' | 'blue'>('blue');
  const [sigTransparent, setSigTransparent] = useState<boolean>(false);

  // Output preview state
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [outputBlob, setOutputBlob] = useState<Blob | null>(null);
  const [outputQuality, setOutputQuality] = useState<number>(0.85);
  const [outputNote, setOutputNote] = useState<string>('');
  const [processing, setProcessing] = useState<boolean>(false);

  // Pointer drag state
  const dragRef = useRef<{ active: boolean; sx: number; sy: number; ox: number; oy: number }>({
    active: false,
    sx: 0,
    sy: 0,
    ox: 0,
    oy: 0,
  });

  useEffect(() => {
    if (isCustomMode) return;
    setCustomW(basePreset.widthPx);
    setCustomH(basePreset.heightPx);
    setCustomMinKB(basePreset.minKB);
    setCustomMaxKB(basePreset.maxKB);
    setCustomFormat(basePreset.format);
    setCustomKind(basePreset.kind);
    if (basePreset.kind === 'signature') setAddDateStamp(false);
  }, [basePreset, isCustomMode]);

  useEffect(() => {
    if (initialFile) {
      handleFiles([initialFile]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFile]);

  const handleFiles = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    try {
      const loaded = await loadImageFromFile(file);
      setImg(loaded);
      setFileName(file.name);
      setZoom(1);
      setOffsetX(0);
      setOffsetY(0);
      setRotation(0);
      onNotify(`Loaded ${file.name}`, 'info');
    } catch {
      onNotify('Could not read that image file.', 'err');
    }
  };

  const loadFromVault = async () => {
    const v = loadVault();
    const src = preset.kind === 'signature' ? v.signatureDataUrl : v.photoDataUrl;
    if (!src) {
      onNotify(`No saved ${preset.kind} in Local Vault yet.`, 'info');
      return;
    }
    const loaded = await loadImageFromDataUrl(src);
    setImg(loaded);
    setFileName(`vault_${preset.kind}.png`);
    setZoom(1);
    setOffsetX(0);
    setOffsetY(0);
    setRotation(0);
    onNotify(`Loaded saved ${preset.kind} from Local Vault`, 'ok');
  };

  // Render + binary-search compress on every parameter change (debounced slightly for smoothness)
  useEffect(() => {
    if (!img || !canvasRef.current) {
      setOutputBlob(null);
      return;
    }
    const timer = setTimeout(async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      setProcessing(true);
      try {
        canvas.width = preset.widthPx;
        canvas.height = preset.heightPx;
        const ctx = canvas.getContext('2d')!;
        ctx.save();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const stampH =
          preset.kind === 'photo' && addDateStamp ? Math.max(38, Math.round(canvas.height * 0.14)) : 0;
        const drawH = canvas.height - stampH;

        ctx.filter = `brightness(${brightness}%) contrast(${contrast}%)`;
        const coverScale = Math.max(canvas.width / img.width, drawH / img.height);
        const finalScale = preset.kind === 'signature' ? Math.min(canvas.width / img.width, drawH / img.height) * zoom : coverScale * zoom;

        ctx.translate(canvas.width / 2 + offsetX, drawH / 2 + offsetY);
        ctx.rotate((rotation * Math.PI) / 180);
        ctx.drawImage(
          img,
          (-img.width * finalScale) / 2,
          (-img.height * finalScale) / 2,
          img.width * finalScale,
          img.height * finalScale
        );
        ctx.restore();

        if (preset.kind === 'signature') {
          applySignatureCleanup(ctx, canvas.width, canvas.height, sigThreshold, sigInk, sigTransparent);
        }

        if (stampH > 0) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, canvas.height - stampH, canvas.width, stampH);
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(0, canvas.height - stampH);
          ctx.lineTo(canvas.width, canvas.height - stampH);
          ctx.stroke();

          ctx.fillStyle = '#0f172a';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const nameLine = (candidateName || 'CANDIDATE NAME').toUpperCase();
          const fontSize = Math.max(10, Math.round(stampH * 0.28));
          ctx.font = `700 ${fontSize}px Inter, sans-serif`;
          ctx.fillText(nameLine, canvas.width / 2, canvas.height - stampH * 0.63);
          ctx.font = `600 ${Math.max(9, Math.round(stampH * 0.25))}px "JetBrains Mono", monospace`;
          ctx.fillText(photoDate, canvas.width / 2, canvas.height - stampH * 0.27);
        }

        const mime = preset.kind === 'signature' && sigTransparent ? 'image/png' : preset.format;
        const result = await compressToTargetKB(canvas, mime, preset.minKB, customMaxKB);
        setOutputBlob(result.blob);
        setOutputQuality(result.quality);
        setOutputNote(result.note);
      } finally {
        setProcessing(false);
      }
    }, 80);
    return () => clearTimeout(timer);
  }, [
    img,
    preset,
    zoom,
    offsetX,
    offsetY,
    rotation,
    brightness,
    contrast,
    addDateStamp,
    candidateName,
    photoDate,
    sigThreshold,
    sigInk,
    sigTransparent,
    customMaxKB,
  ]);

  const sizeKB = outputBlob ? outputBlob.size / 1024 : 0;
  const inRange = outputBlob ? sizeKB >= preset.minKB * 0.9 && sizeKB <= customMaxKB : false;
  const underMax = outputBlob ? sizeKB <= customMaxKB : false;

  const exportOutput = () => {
    if (!outputBlob) return;
    const ext = outputBlob.type === 'image/png' ? 'png' : 'jpg';
    const base = safeSlug(candidateName || preset.name);
    const outName = `${base}_${safeSlug(preset.id)}_${Math.round(sizeKB)}KB.${ext}`;
    downloadBlob(outputBlob, outName);
    onNotify(`Downloaded ${outName}`, 'ok');
  };

  const saveToVault = () => {
    if (!canvasRef.current || !img) return;
    const dataUrl = canvasRef.current.toDataURL('image/png');
    saveVault(
      preset.kind === 'signature'
        ? { signatureDataUrl: dataUrl, fullName: candidateName || undefined }
        : { photoDataUrl: dataUrl, fullName: candidateName || undefined }
    );
    onNotify(`Saved ${preset.kind} to Local Browser Vault (offline only)`, 'ok');
  };

  const groupedPresets = useMemo(() => {
    const map: Record<string, PortalPreset[]> = {};
    PORTAL_PRESETS.forEach((p) => {
      map[p.group] = map[p.group] || [];
      map[p.group].push(p);
    });
    return Object.entries(map);
  }, []);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[360px_1fr] gap-5 dp-enter">
      {/* Left Controls */}
      <div className="dp-card p-5 flex flex-col gap-4 h-fit">
        <div>
          <label className="dp-label">Portal / Exam Preset or Custom</label>
          <select
            className="dp-input font-medium"
            value={isCustomMode ? '__custom__' : presetId}
            onChange={(e) => {
              if (e.target.value === '__custom__') {
                setIsCustomMode(true);
              } else {
                setIsCustomMode(false);
                setPresetId(e.target.value);
              }
            }}
          >
            <option value="__custom__">✦ Custom Resolution (Any W × H px &amp; KB)</option>
            {groupedPresets.map(([group, items]) => (
              <optgroup key={group} label={group}>
                {items.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.widthPx}×{p.heightPx}px · {p.minKB}–{p.maxKB}KB)
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <p className="text-[11.5px] mt-1.5" style={{ color: 'var(--dp-muted)' }}>
            {preset.bgHint}
          </p>
        </div>

        {/* Always-editable Custom Resolution & KB Controls */}
        <div className="rounded-xl border p-3 flex flex-col gap-2.5" style={{ borderColor: 'var(--dp-border)', background: 'var(--dp-surface-2)' }}>
          <div className="flex items-center justify-between">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.05em]" style={{ color: 'var(--dp-muted)' }}>
              Resolution (px)
            </span>
            <button
              type="button"
              onClick={() => {
                setIsCustomMode(true);
                setCustomW(customH);
                setCustomH(customW);
              }}
              className="text-[10.5px] font-semibold cursor-pointer hover:underline"
              style={{ color: 'var(--dp-accent)' }}
            >
              ⇄ Swap W/H
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="dp-label !text-[10px]">Width (px)</label>
              <input
                type="number"
                className="dp-input font-mono-num"
                min={40}
                max={4000}
                value={customW}
                onChange={(e) => {
                  setIsCustomMode(true);
                  setCustomW(Math.max(40, Math.min(4000, Number(e.target.value) || 40)));
                }}
              />
            </div>
            <div>
              <label className="dp-label !text-[10px]">Height (px)</label>
              <input
                type="number"
                className="dp-input font-mono-num"
                min={40}
                max={4000}
                value={customH}
                onChange={(e) => {
                  setIsCustomMode(true);
                  setCustomH(Math.max(40, Math.min(4000, Number(e.target.value) || 40)));
                }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="dp-label !text-[10px]">Min KB</label>
              <input
                type="number"
                className="dp-input font-mono-num"
                min={1}
                max={2000}
                value={customMinKB}
                onChange={(e) => setCustomMinKB(Math.max(1, Number(e.target.value) || 1))}
              />
            </div>
            <div>
              <label className="dp-label !text-[10px]">Max KB</label>
              <input
                type="number"
                className="dp-input font-mono-num"
                min={5}
                max={4000}
                value={customMaxKB}
                onChange={(e) => setCustomMaxKB(Math.max(5, Number(e.target.value) || preset.maxKB))}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="dp-label !text-[10px]">Format</label>
              <select
                className="dp-input font-mono-num text-[12px]"
                value={customFormat}
                onChange={(e) => setCustomFormat(e.target.value as 'image/jpeg' | 'image/png')}
              >
                <option value="image/jpeg">JPEG</option>
                <option value="image/png">PNG</option>
              </select>
            </div>
            <div>
              <label className="dp-label !text-[10px]">Mode</label>
              <select
                className="dp-input text-[12px]"
                value={customKind}
                onChange={(e) => {
                  setIsCustomMode(true);
                  setCustomKind(e.target.value as 'photo' | 'signature');
                }}
              >
                <option value="photo">Photo</option>
                <option value="signature">Signature</option>
              </select>
            </div>
          </div>
        </div>

        {img && (
          <>
            <div className="border-t pt-3.5 flex flex-col gap-3" style={{ borderColor: 'var(--dp-border)' }}>
              <div>
                <div className="flex justify-between text-[11.5px] font-semibold mb-1" style={{ color: 'var(--dp-ink-soft)' }}>
                  <span>Zoom</span>
                  <span className="font-mono-num">{zoom.toFixed(2)}×</span>
                </div>
                <input type="range" min={0.5} max={2.8} step={0.02} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="dp-range" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex justify-between text-[11.5px] font-semibold mb-1" style={{ color: 'var(--dp-ink-soft)' }}>
                    <span>Brightness</span>
                    <span className="font-mono-num">{brightness}%</span>
                  </div>
                  <input type="range" min={60} max={160} value={brightness} onChange={(e) => setBrightness(Number(e.target.value))} className="dp-range" />
                </div>
                <div>
                  <div className="flex justify-between text-[11.5px] font-semibold mb-1" style={{ color: 'var(--dp-ink-soft)' }}>
                    <span>Contrast</span>
                    <span className="font-mono-num">{contrast}%</span>
                  </div>
                  <input type="range" min={70} max={180} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} className="dp-range" />
                </div>
              </div>

              <div className="flex gap-2">
                <button type="button" className="dp-btn-secondary flex-1" onClick={() => setRotation((r) => (r + 90) % 360)}>
                  <RotateCw size={14} /> Rotate 90°
                </button>
                <button
                  type="button"
                  className="dp-btn-secondary"
                  onClick={() => {
                    setZoom(1);
                    setOffsetX(0);
                    setOffsetY(0);
                    setRotation(0);
                    setBrightness(100);
                    setContrast(105);
                  }}
                >
                  <RefreshCw size={14} /> Reset
                </button>
              </div>
            </div>

            {preset.kind === 'photo' && (
              <div className="border-t pt-3.5 flex flex-col gap-2.5" style={{ borderColor: 'var(--dp-border)' }}>
                <label className="flex items-center justify-between text-[12.5px] font-semibold cursor-pointer">
                  <span>Show 80% Face-Height Guide</span>
                  <input type="checkbox" checked={showFaceGuide} onChange={(e) => setShowFaceGuide(e.target.checked)} className="accent-blue-700 w-4 h-4" />
                </label>
                <label className="flex items-center justify-between text-[12.5px] font-semibold cursor-pointer">
                  <span>Add Name + Date Strip</span>
                  <input type="checkbox" checked={addDateStamp} onChange={(e) => setAddDateStamp(e.target.checked)} className="accent-blue-700 w-4 h-4" />
                </label>
                {addDateStamp && (
                  <div className="grid grid-cols-2 gap-2">
                    <input className="dp-input text-[12px]" placeholder="Full Name" value={candidateName} onChange={(e) => setCandidateName(e.target.value)} />
                    <input className="dp-input text-[12px] font-mono-num" placeholder="DD-MM-YYYY" value={photoDate} onChange={(e) => setPhotoDate(e.target.value)} />
                  </div>
                )}
              </div>
            )}

            {preset.kind === 'signature' && (
              <div className="border-t pt-3.5 flex flex-col gap-3" style={{ borderColor: 'var(--dp-border)' }}>
                <div>
                  <div className="flex justify-between text-[11.5px] font-semibold mb-1" style={{ color: 'var(--dp-ink-soft)' }}>
                    <span>Paper Shadow Cleanup</span>
                    <span className="font-mono-num">{sigThreshold}</span>
                  </div>
                  <input type="range" min={120} max={240} value={sigThreshold} onChange={(e) => setSigThreshold(Number(e.target.value))} className="dp-range" />
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['blue', 'black', 'original'] as const).map((ink) => (
                    <button
                      key={ink}
                      type="button"
                      onClick={() => setSigInk(ink)}
                      className="rounded-lg py-1.5 text-[12px] font-semibold border cursor-pointer capitalize"
                      style={{
                        background: sigInk === ink ? 'var(--dp-primary)' : 'var(--dp-surface)',
                        color: sigInk === ink ? '#fff' : 'var(--dp-ink-soft)',
                        borderColor: sigInk === ink ? 'var(--dp-primary)' : 'var(--dp-border-strong)',
                      }}
                    >
                      {ink} Ink
                    </button>
                  ))}
                </div>
                <label className="flex items-center justify-between text-[12.5px] font-semibold cursor-pointer">
                  <span>Transparent PNG Background</span>
                  <input type="checkbox" checked={sigTransparent} onChange={(e) => setSigTransparent(e.target.checked)} className="accent-blue-700 w-4 h-4" />
                </label>
              </div>
            )}
          </>
        )}

        <div className="flex flex-col gap-2 pt-2">
          <button type="button" className="dp-btn-secondary w-full" onClick={loadFromVault}>
            Use Saved {preset.kind === 'signature' ? 'Signature' : 'Photo'} from Vault
          </button>
          {img && (
            <button type="button" className="dp-btn-secondary w-full" onClick={saveToVault}>
              <Save size={14} /> Save to Local Vault
            </button>
          )}
        </div>
      </div>

      {/* Right Preview + Live Compliance */}
      <div className="flex flex-col gap-4">
        {!img ? (
          <div className="dp-card p-6">
            <DropZone
              accept="image/*"
              label={`Drop your ${preset.kind === 'signature' ? 'signature photo' : 'portrait photo'} here`}
              sublabel="Supports JPG, PNG, WebP · Processed 100% in browser memory (0 bytes uploaded)"
              onFiles={handleFiles}
            />
          </div>
        ) : (
          <div className="dp-card p-5 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-[16px] font-bold">{preset.name}</h3>
                <p className="text-[12px]" style={{ color: 'var(--dp-muted)' }}>
                  Drag inside the frame to reposition · Source: {fileName}
                </p>
              </div>
              <div className="flex gap-2">
                <label className="dp-btn-secondary cursor-pointer">
                  Replace
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => e.target.files && handleFiles(Array.from(e.target.files))}
                  />
                </label>
                <button type="button" className="dp-btn-primary" onClick={exportOutput} disabled={!outputBlob || processing}>
                  <Download size={15} />
                  {processing ? 'Optimizing…' : `Download (${outputBlob ? formatBytes(outputBlob.size) : '—'})`}
                </button>
              </div>
            </div>

            {/* Interactive Canvas Preview */}
            <div className="drafting-canvas rounded-2xl p-6 flex items-center justify-center relative min-h-[360px] overflow-hidden border" style={{ borderColor: 'var(--dp-border)' }}>
              <div
                className="relative shadow-2xl rounded-sm overflow-hidden cursor-grab active:cursor-grabbing"
                style={{
                  border: '1px solid rgba(15,23,42,0.2)',
                  background: preset.kind === 'signature' && sigTransparent
                    ? 'repeating-conic-gradient(#e2e8f0 0% 25%, transparent 0% 50%) 50% / 14px 14px'
                    : '#fff',
                }}
                onPointerDown={(e) => {
                  dragRef.current = { active: true, sx: e.clientX, sy: e.clientY, ox: offsetX, oy: offsetY };
                  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                }}
                onPointerMove={(e) => {
                  if (!dragRef.current.active) return;
                  setOffsetX(dragRef.current.ox + (e.clientX - dragRef.current.sx));
                  setOffsetY(dragRef.current.oy + (e.clientY - dragRef.current.sy));
                }}
                onPointerUp={() => {
                  dragRef.current.active = false;
                }}
              >
                <canvas
                  ref={canvasRef}
                  className="block max-w-full"
                  style={{
                    width: preset.kind === 'signature' ? 'min(480px, 80vw)' : 'auto',
                    maxHeight: preset.kind === 'signature' ? '220px' : '380px',
                    height: 'auto',
                  }}
                />
                {preset.kind === 'photo' && showFaceGuide && (
                  <div className="pointer-events-none absolute inset-0">
                    {/* Crown & Chin 80% oval guide */}
                    <div
                      className="absolute left-1/2 -translate-x-1/2 rounded-full border-2 border-dashed border-emerald-500/80"
                      style={{ top: '10%', width: '56%', height: addDateStamp ? '62%' : '72%' }}
                    />
                    <div className="absolute left-0 right-0 border-t border-dashed border-blue-500/60" style={{ top: '42%' }} />
                    <span className="absolute top-1.5 right-1.5 text-[9.5px] font-mono-num px-1.5 py-0.5 rounded bg-slate-900/75 text-white">
                      Eye / Face Guide
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Live Compliance Checklist */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl p-3 border flex items-center gap-2.5" style={{ borderColor: 'var(--dp-border)', background: 'var(--dp-surface-2)' }}>
                <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                <div>
                  <div className="text-[11px] font-semibold" style={{ color: 'var(--dp-muted)' }}>Dimensions</div>
                  <div className="text-[13px] font-bold font-mono-num">{preset.widthPx} × {preset.heightPx} px</div>
                </div>
              </div>
              <div className="rounded-xl p-3 border flex items-center gap-2.5" style={{ borderColor: 'var(--dp-border)', background: 'var(--dp-surface-2)' }}>
                {underMax ? (
                  <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle size={18} className="text-amber-600 shrink-0" />
                )}
                <div>
                  <div className="text-[11px] font-semibold" style={{ color: 'var(--dp-muted)' }}>File Size Target ({preset.minKB}–{customMaxKB} KB)</div>
                  <div className={`text-[13px] font-bold font-mono-num ${inRange ? 'text-emerald-600' : underMax ? 'text-blue-600' : 'text-amber-600'}`}>
                    {outputBlob ? formatBytes(outputBlob.size) : '—'} · Q{Math.round(outputQuality * 100)}
                  </div>
                </div>
              </div>
              <div className="rounded-xl p-3 border flex items-center gap-2.5" style={{ borderColor: 'var(--dp-border)', background: 'var(--dp-surface-2)' }}>
                <ShieldCheck size={18} className="text-blue-600 shrink-0" />
                <div>
                  <div className="text-[11px] font-semibold" style={{ color: 'var(--dp-muted)' }}>Status</div>
                  <div className="text-[12px] font-semibold truncate">{outputNote || preset.notes}</div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
