import React, { useRef, useState } from 'react';
import { Download, Eraser, PenTool, ShieldCheck, Stamp, Trash2, ChevronLeft, ChevronRight } from 'lucide-react';
import { PDFDocument } from 'pdf-lib';
import { STAMP_PRESETS } from '../data/presets';
import { DropZone } from '../components/DropZone';
import { embedImageDataUrl, getPdfPageCount, renderPdfPageToDataUrl } from '../utils/pdfEngine';
import { downloadBytes, readableDate, safeSlug } from '../utils/format';
import { loadVault } from '../utils/vault';

interface RedactBox {
  id: string;
  page: number;
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  kind: 'redact' | 'signature' | 'stamp';
  label?: string;
}

interface RedactSignStudioProps {
  onNotify: (msg: string, tone?: 'ok' | 'info' | 'err') => void;
}

export const RedactSignStudio: React.FC<RedactSignStudioProps> = ({ onNotify }) => {
  const [pdfBytes, setPdfBytes] = useState<ArrayBuffer | null>(null);
  const [pdfName, setPdfName] = useState<string>('');
  const [totalPages, setTotalPages] = useState<number>(0);
  const [pageNum, setPageNum] = useState<number>(1);
  const [pageImg, setPageImg] = useState<string>('');

  const [tool, setTool] = useState<'redact' | 'signature' | 'stamp'>('redact');
  const [selectedStamp, setSelectedStamp] = useState<string>('SELF-ATTESTED');
  const [sigDataUrl, setSigDataUrl] = useState<string>(() => loadVault().signatureDataUrl || '');
  const [boxes, setBoxes] = useState<RedactBox[]>([]);
  const [busy, setBusy] = useState<boolean>(false);

  // Draw-signature modal pad
  const [padOpen, setPadOpen] = useState<boolean>(false);
  const padRef = useRef<HTMLCanvasElement>(null);
  const padDrawing = useRef(false);

  // Drawing redaction rectangle on page overlay
  const overlayRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<{ sx: number; sy: number; cx: number; cy: number } | null>(null);

  const loadPage = async (buf: ArrayBuffer, num: number) => {
    const { dataUrl } = await renderPdfPageToDataUrl(buf, num, 1.5);
    setPageImg(dataUrl);
  };

  const handlePdf = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setBusy(true);
    try {
      const buf = await file.arrayBuffer();
      const count = await getPdfPageCount(buf);
      setPdfBytes(buf);
      setPdfName(file.name);
      setTotalPages(count);
      setPageNum(1);
      setBoxes([]);
      await loadPage(buf, 1);
      onNotify(`Loaded ${file.name} (${count} page${count > 1 ? 's' : ''})`, 'ok');
    } catch (e) {
      onNotify(`Failed to open PDF: ${(e as Error).message}`, 'err');
    } finally {
      setBusy(false);
    }
  };

  const goPage = async (next: number) => {
    if (!pdfBytes || next < 1 || next > totalPages) return;
    setPageNum(next);
    await loadPage(pdfBytes, next);
  };

  const getPct = (e: React.PointerEvent) => {
    const rect = overlayRef.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)),
      y: Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100)),
    };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (!overlayRef.current) return;
    const pt = getPct(e);
    if (tool === 'redact') {
      setDraft({ sx: pt.x, sy: pt.y, cx: pt.x, cy: pt.y });
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } else if (tool === 'signature') {
      if (!sigDataUrl) {
        setPadOpen(true);
        return;
      }
      setBoxes((prev) => [
        ...prev,
        { id: `b-${Date.now()}`, page: pageNum, xPct: Math.max(0, pt.x - 11), yPct: Math.max(0, pt.y - 4), wPct: 22, hPct: 8, kind: 'signature' },
      ]);
      onNotify('Signature placed on page', 'info');
    } else {
      setBoxes((prev) => [
        ...prev,
        { id: `b-${Date.now()}`, page: pageNum, xPct: Math.max(0, pt.x - 12), yPct: Math.max(0, pt.y - 3), wPct: 24, hPct: 6, kind: 'stamp', label: selectedStamp },
      ]);
      onNotify(`Placed "${selectedStamp}" stamp`, 'info');
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!draft) return;
    const pt = getPct(e);
    setDraft((prev) => (prev ? { ...prev, cx: pt.x, cy: pt.y } : null));
  };

  const onPointerUp = () => {
    if (!draft) return;
    const xPct = Math.min(draft.sx, draft.cx);
    const yPct = Math.min(draft.sy, draft.cy);
    const wPct = Math.abs(draft.cx - draft.sx);
    const hPct = Math.abs(draft.cy - draft.sy);
    setDraft(null);
    if (wPct > 1.5 && hPct > 1) {
      setBoxes((prev) => [
        ...prev,
        { id: `b-${Date.now()}`, page: pageNum, xPct, yPct, wPct, hPct, kind: 'redact' },
      ]);
    }
  };

  const saveDrawnSignature = () => {
    if (!padRef.current) return;
    setSigDataUrl(padRef.current.toDataURL('image/png'));
    setPadOpen(false);
    setTool('signature');
    onNotify('Signature captured — click anywhere on the PDF to place it!', 'ok');
  };

  const exportFlattenedPdf = async () => {
    if (!pdfBytes) return;
    setBusy(true);
    try {
      const outDoc = await PDFDocument.create();
      const loadedSig = sigDataUrl ? await new Promise<HTMLImageElement>((res) => {
        const i = new Image();
        i.onload = () => res(i);
        i.src = sigDataUrl;
      }) : null;

      for (let p = 1; p <= totalPages; p++) {
        // Render page to high-DPI canvas and permanently burn black boxes / signature / stamp into pixels!
        const { dataUrl, width, height } = await renderPdfPageToDataUrl(pdfBytes, p, 2.0);
        const bgImg = await new Promise<HTMLImageElement>((res) => {
          const i = new Image();
          i.onload = () => res(i);
          i.src = dataUrl;
        });

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(bgImg, 0, 0, width, height);

        const pageBoxes = boxes.filter((b) => b.page === p);
        for (const box of pageBoxes) {
          const bx = (box.xPct / 100) * width;
          const by = (box.yPct / 100) * height;
          const bw = (box.wPct / 100) * width;
          const bh = (box.hPct / 100) * height;

          if (box.kind === 'redact') {
            ctx.fillStyle = '#000000';
            ctx.fillRect(bx, by, bw, bh);
          } else if (box.kind === 'signature' && loadedSig) {
            ctx.drawImage(loadedSig, bx, by, bw, bh);
          } else if (box.kind === 'stamp') {
            ctx.save();
            ctx.strokeStyle = '#1d4ed8';
            ctx.lineWidth = Math.max(2, width * 0.003);
            ctx.strokeRect(bx, by, bw, bh);
            ctx.fillStyle = 'rgba(29, 78, 216, 0.08)';
            ctx.fillRect(bx, by, bw, bh);
            ctx.fillStyle = '#1d4ed8';
            ctx.font = `800 ${Math.max(12, Math.round(bh * 0.34))}px Inter, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(box.label || 'SELF-ATTESTED', bx + bw / 2, by + bh * 0.38);
            ctx.font = `600 ${Math.max(9, Math.round(bh * 0.22))}px "JetBrains Mono", monospace`;
            ctx.fillText(readableDate(), bx + bw / 2, by + bh * 0.72);
            ctx.restore();
          }
        }

        const flattenedJpg = canvas.toDataURL('image/jpeg', 0.92);
        const embedded = await embedImageDataUrl(outDoc, flattenedJpg);
        const page = outDoc.addPage([width / 2, height / 2]);
        page.drawImage(embedded, { x: 0, y: 0, width: width / 2, height: height / 2 });
      }

      const bytes = await outDoc.save();
      downloadBytes(bytes, `${safeSlug(pdfName.replace(/\.pdf$/i, ''))}_REDACTED_SIGNED.pdf`);
      onNotify('Exported permanently flattened, redacted & signed PDF!', 'ok');
    } catch (e) {
      onNotify(`Export failed: ${(e as Error).message}`, 'err');
    } finally {
      setBusy(false);
    }
  };

  const currentBoxes = boxes.filter((b) => b.page === pageNum);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[330px_1fr] gap-5 dp-enter">
      {/* Tools Panel */}
      <div className="dp-card p-5 flex flex-col gap-4 h-fit">
        <div className="rounded-xl p-3 border text-[12px] flex items-start gap-2" style={{ background: 'rgba(5,150,105,0.08)', borderColor: 'rgba(5,150,105,0.3)' }}>
          <ShieldCheck size={16} className="text-emerald-600 shrink-0 mt-0.5" />
          <span>
            <strong>True Redaction:</strong> Export permanently rasterizes pages into flat pixels — redacted Aadhaar/PAN/salary text can <em>never</em> be copied or recovered.
          </span>
        </div>

        <div className="flex flex-col gap-2">
          <label className="dp-label">Active Tool</label>
          <button type="button" onClick={() => setTool('redact')} className={tool === 'redact' ? 'dp-btn-primary w-full justify-start' : 'dp-btn-secondary w-full justify-start'}>
            <Eraser size={15} /> Draw Black-Box Redact
          </button>
          <button type="button" onClick={() => setTool('signature')} className={tool === 'signature' ? 'dp-btn-primary w-full justify-start' : 'dp-btn-secondary w-full justify-start'}>
            <PenTool size={15} /> Place Signature
          </button>
          <button type="button" onClick={() => setTool('stamp')} className={tool === 'stamp' ? 'dp-btn-primary w-full justify-start' : 'dp-btn-secondary w-full justify-start'}>
            <Stamp size={15} /> Place Official Stamp
          </button>
        </div>

        {tool === 'signature' && (
          <div className="border-t pt-3 flex flex-col gap-2" style={{ borderColor: 'var(--dp-border)' }}>
            <button type="button" className="dp-btn-secondary w-full" onClick={() => setPadOpen(true)}>
              {sigDataUrl ? 'Redraw Signature' : 'Draw Signature'}
            </button>
            {sigDataUrl && (
              <div className="rounded-lg border p-2 bg-white flex justify-center">
                <img src={sigDataUrl} alt="Saved signature" className="max-h-14 object-contain" />
              </div>
            )}
          </div>
        )}

        {tool === 'stamp' && (
          <div className="border-t pt-3 flex flex-wrap gap-1.5" style={{ borderColor: 'var(--dp-border)' }}>
            {STAMP_PRESETS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSelectedStamp(s)}
                className="text-[10.5px] px-2.5 py-1 rounded-md border font-bold cursor-pointer"
                style={{
                  background: selectedStamp === s ? 'var(--dp-primary)' : 'var(--dp-surface-2)',
                  color: selectedStamp === s ? '#fff' : 'var(--dp-ink-soft)',
                  borderColor: selectedStamp === s ? 'var(--dp-primary)' : 'var(--dp-border)',
                }}
              >
                {s}
              </button>
            ))}
          </div>
        )}

        <div className="border-t pt-3 flex flex-col gap-2" style={{ borderColor: 'var(--dp-border)' }}>
          <div className="flex items-center justify-between text-[12px] font-semibold">
            <span>Edits on this PDF</span>
            <span className="font-mono-num">{boxes.length}</span>
          </div>
          {boxes.length > 0 && (
            <button type="button" className="dp-btn-secondary w-full text-rose-600" onClick={() => setBoxes((prev) => prev.filter((b) => b.page !== pageNum))}>
              <Trash2 size={14} /> Clear Page {pageNum} Marks
            </button>
          )}
          <button type="button" className="dp-btn-primary w-full" onClick={exportFlattenedPdf} disabled={!pdfBytes || busy}>
            <Download size={15} /> {busy ? 'Flattening PDF…' : 'Export Flattened PDF'}
          </button>
        </div>
      </div>

      {/* Right Interactive PDF Page */}
      <div className="dp-card p-5 flex flex-col gap-4">
        {!pdfBytes ? (
          <DropZone
            accept="application/pdf"
            label="Drop any PDF to permanently redact numbers or add signature"
            sublabel="Bank statements, Aadhaar, offer letters, contracts · 0 bytes uploaded"
            onFiles={handlePdf}
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[13px] font-bold truncate max-w-[300px]">{pdfName}</div>
              <div className="flex items-center gap-2">
                <button type="button" className="dp-btn-secondary !min-h-[32px] !px-2.5" disabled={pageNum <= 1} onClick={() => goPage(pageNum - 1)}><ChevronLeft size={15} /></button>
                <span className="font-mono-num text-[12.5px] font-bold">Page {pageNum} / {totalPages}</span>
                <button type="button" className="dp-btn-secondary !min-h-[32px] !px-2.5" disabled={pageNum >= totalPages} onClick={() => goPage(pageNum + 1)}><ChevronRight size={15} /></button>
              </div>
            </div>

            <div className="drafting-canvas rounded-2xl p-4 flex justify-center overflow-auto border" style={{ borderColor: 'var(--dp-border)' }}>
              <div
                ref={overlayRef}
                className="relative shadow-2xl select-none cursor-crosshair bg-white max-w-full"
                style={{ touchAction: 'none' }}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
              >
                {pageImg && <img src={pageImg} alt="PDF page" className="block max-w-full h-auto pointer-events-none" draggable={false} />}

                {currentBoxes.map((b) => (
                  <div
                    key={b.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      setBoxes((prev) => prev.filter((x) => x.id !== b.id));
                    }}
                    title="Click to remove"
                    className="absolute cursor-pointer"
                    style={{
                      left: `${b.xPct}%`,
                      top: `${b.yPct}%`,
                      width: `${b.wPct}%`,
                      height: `${b.hPct}%`,
                    }}
                  >
                    {b.kind === 'redact' && <div className="w-full h-full bg-black border border-rose-500/40" />}
                    {b.kind === 'signature' && sigDataUrl && <img src={sigDataUrl} alt="sig" className="w-full h-full object-contain pointer-events-none" />}
                    {b.kind === 'stamp' && (
                      <div className="w-full h-full border-2 border-blue-700 bg-blue-600/10 flex flex-col items-center justify-center text-blue-800 leading-tight">
                        <span className="text-[10px] font-extrabold">{b.label}</span>
                        <span className="text-[8px] font-mono-num">{readableDate()}</span>
                      </div>
                    )}
                  </div>
                ))}

                {draft && (
                  <div
                    className="pointer-events-none absolute bg-black/75 border border-dashed border-white"
                    style={{
                      left: `${Math.min(draft.sx, draft.cx)}%`,
                      top: `${Math.min(draft.sy, draft.cy)}%`,
                      width: `${Math.abs(draft.cx - draft.sx)}%`,
                      height: `${Math.abs(draft.cy - draft.sy)}%`,
                    }}
                  />
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Signature Drawing Modal */}
      {padOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setPadOpen(false)}>
          <div className="dp-card p-5 max-w-md w-full flex flex-col gap-3" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-[16px] font-bold">Draw Your Signature</h3>
            <canvas
              ref={padRef}
              width={420}
              height={160}
              className="w-full rounded-xl border bg-white cursor-crosshair touch-none"
              style={{ borderColor: 'var(--dp-border-strong)' }}
              onPointerDown={(e) => {
                padDrawing.current = true;
                const ctx = padRef.current!.getContext('2d')!;
                const r = padRef.current!.getBoundingClientRect();
                ctx.beginPath();
                ctx.strokeStyle = '#1e3a8a';
                ctx.lineWidth = 3;
                ctx.lineCap = 'round';
                ctx.moveTo(((e.clientX - r.left) / r.width) * 420, ((e.clientY - r.top) / r.height) * 160);
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (!padDrawing.current) return;
                const ctx = padRef.current!.getContext('2d')!;
                const r = padRef.current!.getBoundingClientRect();
                ctx.lineTo(((e.clientX - r.left) / r.width) * 420, ((e.clientY - r.top) / r.height) * 160);
                ctx.stroke();
              }}
              onPointerUp={() => {
                padDrawing.current = false;
              }}
            />
            <div className="flex justify-between">
              <button
                type="button"
                className="dp-btn-secondary"
                onClick={() => padRef.current?.getContext('2d')?.clearRect(0, 0, 420, 160)}
              >
                Clear
              </button>
              <div className="flex gap-2">
                <button type="button" className="dp-btn-secondary" onClick={() => setPadOpen(false)}>Cancel</button>
                <button type="button" className="dp-btn-primary" onClick={saveDrawnSignature}>Use Signature</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
