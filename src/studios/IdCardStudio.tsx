import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, CreditCard, Download, FileText, ShieldAlert } from 'lucide-react';
import { PDFDocument } from 'pdf-lib';
import { WATERMARK_TEMPLATES } from '../data/presets';
import { DropZone } from '../components/DropZone';
import {
  applySecurityWatermark,
  buildIdCardSheetPdf,
  getPdfPageCount,
  renderPdfPageToDataUrl,
} from '../utils/pdfEngine';
import { downloadBytes, readableDate, safeSlug } from '../utils/format';
import { loadVault, saveVault } from '../utils/vault';

interface IdCardStudioProps {
  onNotify: (msg: string, tone?: 'ok' | 'info' | 'err') => void;
}

export const IdCardStudio: React.FC<IdCardStudioProps> = ({ onNotify }) => {
  const [mode, setMode] = useState<'id' | 'watermark-pdf'>('id');

  // ID Card Front/Back
  const [frontUrl, setFrontUrl] = useState<string>('');
  const [backUrl, setBackUrl] = useState<string>('');
  const [layout, setLayout] = useState<'stacked' | 'side-by-side'>('stacked');
  const [scalePct, setScalePct] = useState<number>(100);
  const [cutGuides, setCutGuides] = useState<boolean>(true);
  const [cardTitle, setCardTitle] = useState<string>('Aadhaar / ID Verification Copy');
  const [selfAttested, setSelfAttested] = useState<boolean>(true);
  const [watermarkText, setWatermarkText] = useState<string>(
    () => loadVault().watermarkText || `FOR VERIFICATION ONLY · ${readableDate()}`
  );
  const [wmOpacity, setWmOpacity] = useState<number>(0.22);
  const [wmColor, setWmColor] = useState<'blue' | 'red' | 'slate'>('blue');
  const [wmFontSize, setWmFontSize] = useState<number>(20);
  const [busy, setBusy] = useState<boolean>(false);

  // Watermark existing PDF + live page preview
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfBytes, setPdfBytes] = useState<ArrayBuffer | null>(null);
  const [pdfPageCount, setPdfPageCount] = useState<number>(0);
  const [pdfPageNum, setPdfPageNum] = useState<number>(1);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string>('');
  const [renderingPreview, setRenderingPreview] = useState<boolean>(false);

  const fileToDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

  const handleFront = async (files: File[]) => {
    if (!files[0]) return;
    setFrontUrl(await fileToDataUrl(files[0]));
    onNotify('Front side loaded', 'info');
  };

  const handleBack = async (files: File[]) => {
    if (!files[0]) return;
    setBackUrl(await fileToDataUrl(files[0]));
    onNotify('Back side loaded', 'info');
  };

  const generateIdPdf = async () => {
    if (!frontUrl && !backUrl) {
      onNotify('Upload at least the Front or Back image first.', 'err');
      return;
    }
    setBusy(true);
    try {
      saveVault({ watermarkText });
      const bytes = await buildIdCardSheetPdf({
        frontDataUrl: frontUrl || undefined,
        backDataUrl: backUrl || undefined,
        layout,
        scalePct,
        cutGuides,
        title: cardTitle,
        selfAttestedText: selfAttested ? `Self-Attested Signature  ·  Date: ${readableDate()}` : undefined,
        watermarkText,
        watermarkOpacity: wmOpacity,
        watermarkColor: wmColor,
      });
      downloadBytes(bytes, `${safeSlug(cardTitle)}_A4_ID_Sheet.pdf`);
      onNotify('Protected A4 ID Card sheet downloaded!', 'ok');
    } catch (e) {
      onNotify(`Failed to generate PDF: ${(e as Error).message}`, 'err');
    } finally {
      setBusy(false);
    }
  };

  const loadPdfPreview = async (file: File) => {
    setRenderingPreview(true);
    try {
      const buf = await file.arrayBuffer();
      const count = await getPdfPageCount(buf);
      setPdfFile(file);
      setPdfBytes(buf);
      setPdfPageCount(count);
      setPdfPageNum(1);
      const rendered = await renderPdfPageToDataUrl(buf, 1, 1.4);
      setPdfPreviewUrl(rendered.dataUrl);
      onNotify(`Loaded ${file.name} (${count} page${count > 1 ? 's' : ''})`, 'ok');
    } catch (e) {
      onNotify(`Could not preview PDF: ${(e as Error).message}`, 'err');
    } finally {
      setRenderingPreview(false);
    }
  };

  const changePdfPreviewPage = async (next: number) => {
    if (!pdfBytes || next < 1 || next > pdfPageCount) return;
    setRenderingPreview(true);
    try {
      setPdfPageNum(next);
      const rendered = await renderPdfPageToDataUrl(pdfBytes, next, 1.4);
      setPdfPreviewUrl(rendered.dataUrl);
    } finally {
      setRenderingPreview(false);
    }
  };

  const watermarkExistingPdf = async () => {
    if (!pdfBytes || !pdfFile) {
      onNotify('Upload a PDF file first.', 'err');
      return;
    }
    setBusy(true);
    try {
      const doc = await PDFDocument.load(pdfBytes.slice(0));
      await applySecurityWatermark(doc, watermarkText, {
        opacity: wmOpacity,
        fontSize: wmFontSize,
        color: wmColor,
      });
      const bytes = await doc.save();
      downloadBytes(bytes, `${safeSlug(pdfFile.name.replace(/\.pdf$/i, ''))}_PROTECTED.pdf`);
      onNotify('Watermarked PDF downloaded!', 'ok');
    } catch (e) {
      onNotify(`Failed to watermark PDF: ${(e as Error).message}`, 'err');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-5 dp-enter">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setMode('id')}
          className={mode === 'id' ? 'dp-btn-primary' : 'dp-btn-secondary'}
        >
          <CreditCard size={15} /> ID Card Front + Back (A4)
        </button>
        <button
          type="button"
          onClick={() => setMode('watermark-pdf')}
          className={mode === 'watermark-pdf' ? 'dp-btn-primary' : 'dp-btn-secondary'}
        >
          <FileText size={15} /> Watermark Existing PDF
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[380px_1fr] gap-5">
        {/* Controls */}
        <div className="dp-card p-5 flex flex-col gap-4 h-fit">
          <div className="rounded-xl p-3 border flex items-start gap-2.5 text-[12px]" style={{ background: 'rgba(217,119,6,0.08)', borderColor: 'rgba(217,119,6,0.3)', color: 'var(--dp-ink)' }}>
            <ShieldAlert size={16} className="text-amber-600 shrink-0 mt-0.5" />
            <span>
              <strong>Anti-Misuse Shield:</strong> Purpose-locked diagonal watermarks prevent leaked ID photocopies from being reused elsewhere.
            </span>
          </div>

          {mode === 'id' && (
            <>
              <div>
                <label className="dp-label">Sheet Heading</label>
                <input className="dp-input" value={cardTitle} onChange={(e) => setCardTitle(e.target.value)} />
              </div>

              <div className="grid grid-cols-2 gap-2">
                {(['stacked', 'side-by-side'] as const).map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => setLayout(l)}
                    className="rounded-lg py-2 text-[12px] font-semibold border cursor-pointer capitalize"
                    style={{
                      background: layout === l ? 'var(--dp-primary)' : 'var(--dp-surface)',
                      color: layout === l ? '#fff' : 'var(--dp-ink-soft)',
                      borderColor: layout === l ? 'var(--dp-primary)' : 'var(--dp-border-strong)',
                    }}
                  >
                    {l.replace('-', ' ')}
                  </button>
                ))}
              </div>

              <div>
                <div className="flex justify-between text-[11.5px] font-semibold mb-1" style={{ color: 'var(--dp-ink-soft)' }}>
                  <span>Card Size (100% = ISO 85.6×54 mm)</span>
                  <span className="font-mono-num">{scalePct}%</span>
                </div>
                <input type="range" min={80} max={140} value={scalePct} onChange={(e) => setScalePct(Number(e.target.value))} className="dp-range" />
              </div>

              <label className="flex items-center justify-between text-[12.5px] font-semibold cursor-pointer">
                <span>Show Dashed Cut Guides</span>
                <input type="checkbox" checked={cutGuides} onChange={(e) => setCutGuides(e.target.checked)} className="accent-blue-700 w-4 h-4" />
              </label>
              <label className="flex items-center justify-between text-[12.5px] font-semibold cursor-pointer">
                <span>Include Self-Attested Sign Line</span>
                <input type="checkbox" checked={selfAttested} onChange={(e) => setSelfAttested(e.target.checked)} className="accent-blue-700 w-4 h-4" />
              </label>
            </>
          )}

          <div className="border-t pt-3.5 flex flex-col gap-3" style={{ borderColor: 'var(--dp-border)' }}>
            <div>
              <label className="dp-label">Security Watermark Text</label>
              <input
                className="dp-input"
                value={watermarkText}
                onChange={(e) => setWatermarkText(e.target.value)}
                placeholder="e.g. FOR HDFC LOAN KYC ONLY"
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {WATERMARK_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl}
                    type="button"
                    onClick={() => setWatermarkText(`${tpl} · ${readableDate()}`)}
                    className="text-[10.5px] px-2 py-1 rounded-md border font-semibold cursor-pointer"
                    style={{ borderColor: 'var(--dp-border)', background: 'var(--dp-surface-2)', color: 'var(--dp-ink-soft)' }}
                  >
                    {tpl}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex justify-between text-[11.5px] font-semibold mb-1" style={{ color: 'var(--dp-ink-soft)' }}>
                  <span>Opacity</span>
                  <span className="font-mono-num">{Math.round(wmOpacity * 100)}%</span>
                </div>
                <input type="range" min={0.08} max={0.5} step={0.02} value={wmOpacity} onChange={(e) => setWmOpacity(Number(e.target.value))} className="dp-range" />
              </div>
              <div>
                <label className="dp-label">Ink Color</label>
                <div className="grid grid-cols-3 gap-1">
                  {(['blue', 'red', 'slate'] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setWmColor(c)}
                      className="rounded-md py-1.5 text-[11px] font-semibold border cursor-pointer capitalize"
                      style={{
                        background: wmColor === c ? 'var(--dp-primary)' : 'var(--dp-surface)',
                        color: wmColor === c ? '#fff' : 'var(--dp-ink-soft)',
                        borderColor: wmColor === c ? 'var(--dp-primary)' : 'var(--dp-border-strong)',
                      }}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <div className="flex justify-between text-[11.5px] font-semibold mb-1" style={{ color: 'var(--dp-ink-soft)' }}>
                <span>Watermark Font Size</span>
                <span className="font-mono-num">{wmFontSize} pt</span>
              </div>
              <input type="range" min={10} max={34} value={wmFontSize} onChange={(e) => setWmFontSize(Number(e.target.value))} className="dp-range" />
            </div>
          </div>

          <button
            type="button"
            className="dp-btn-primary w-full"
            disabled={busy || (mode === 'id' ? !frontUrl && !backUrl : !pdfFile)}
            onClick={mode === 'id' ? generateIdPdf : watermarkExistingPdf}
          >
            <Download size={15} />
            {busy ? 'Building PDF…' : mode === 'id' ? 'Download Protected A4 PDF' : 'Download Watermarked PDF'}
          </button>
        </div>

        {/* Right Live Upload & A4 Preview */}
        <div className="dp-card p-5 flex flex-col gap-4">
          {mode === 'id' ? (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <DropZone accept="image/*" compact label={frontUrl ? 'Replace Front Side' : 'Upload Front Side'} sublabel="Aadhaar / PAN / College ID" onFiles={handleFront} />
                <DropZone accept="image/*" compact label={backUrl ? 'Replace Back Side' : 'Upload Back Side'} sublabel="Address / QR back side" onFiles={handleBack} />
              </div>

              {/* A4 Sheet Live Preview */}
              <div className="drafting-canvas rounded-2xl p-6 flex items-center justify-center border" style={{ borderColor: 'var(--dp-border)' }}>
                <div
                  className="bg-white shadow-xl rounded-sm relative overflow-hidden p-5 flex flex-col justify-between"
                  style={{ width: '340px', aspectRatio: '210 / 297', color: '#0f172a' }}
                >
                  <div className="text-[9px] font-bold text-slate-600">{cardTitle || 'ID Verification Copy'}</div>

                  <div className={`flex ${layout === 'side-by-side' ? 'flex-row gap-2' : 'flex-col gap-4'} items-center justify-center my-auto relative z-10`}>
                    {[
                      { label: 'FRONT', url: frontUrl },
                      { label: 'BACK', url: backUrl },
                    ].map((slot) => (
                      <div key={slot.label} className="flex flex-col items-start">
                        <span className="text-[6.5px] font-bold tracking-wider text-slate-400 mb-0.5">
                          {slot.label} · {Math.round(85.6 * scalePct / 100)}×{Math.round(54 * scalePct / 100)}mm
                        </span>
                        <div
                          className={`rounded-sm overflow-hidden flex items-center justify-center bg-slate-50 ${cutGuides ? 'border border-dashed border-slate-400' : 'border border-slate-200'}`}
                          style={{
                            width: layout === 'side-by-side' ? `${140 * scalePct / 100}px` : `${190 * scalePct / 100}px`,
                            aspectRatio: '85.6 / 54',
                            maxWidth: layout === 'side-by-side' ? '145px' : '270px',
                          }}
                        >
                          {slot.url ? (
                            <img src={slot.url} alt={slot.label} className="w-full h-full object-contain" />
                          ) : (
                            <span className="text-[8px] text-slate-400">Empty</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {watermarkText && (
                    <div
                      className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-7 -rotate-30 z-20 overflow-hidden"
                      style={{
                        opacity: wmOpacity,
                        color: wmColor === 'red' ? '#b91c1c' : wmColor === 'blue' ? '#1d4ed8' : '#334155',
                      }}
                    >
                      {[0, 1, 2, 3, 4].map((i) => (
                        <div key={i} className="text-[11px] font-extrabold whitespace-nowrap tracking-wider">
                          {watermarkText} &nbsp;&nbsp;&nbsp; {watermarkText}
                        </div>
                      ))}
                    </div>
                  )}

                  {selfAttested && (
                    <div className="text-[7px] font-bold text-blue-700 border-t border-slate-400 pt-1 w-44">
                      Self-Attested Signature · {readableDate()}
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-4">
              <DropZone
                accept="application/pdf"
                compact={Boolean(pdfPreviewUrl)}
                label={pdfFile ? `Replace: ${pdfFile.name}` : 'Drop any PDF to stamp diagonal security watermarks'}
                sublabel="Live page-by-page watermark preview · 0 bytes uploaded"
                onFiles={(files) => {
                  if (files[0]) loadPdfPreview(files[0]);
                }}
              />

              {pdfPreviewUrl && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[12.5px] font-semibold" style={{ color: 'var(--dp-ink-soft)' }}>
                      Live Preview {renderingPreview ? '· Rendering…' : ''}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        className="dp-btn-secondary !min-h-[30px] !px-2"
                        disabled={pdfPageNum <= 1 || renderingPreview}
                        onClick={() => changePdfPreviewPage(pdfPageNum - 1)}
                      >
                        <ChevronLeft size={14} />
                      </button>
                      <span className="font-mono-num text-[12px] font-semibold">
                        Page {pdfPageNum} / {pdfPageCount}
                      </span>
                      <button
                        type="button"
                        className="dp-btn-secondary !min-h-[30px] !px-2"
                        disabled={pdfPageNum >= pdfPageCount || renderingPreview}
                        onClick={() => changePdfPreviewPage(pdfPageNum + 1)}
                      >
                        <ChevronRight size={14} />
                      </button>
                    </div>
                  </div>

                  <div className="drafting-canvas rounded-2xl p-5 flex items-center justify-center border overflow-auto" style={{ borderColor: 'var(--dp-border)' }}>
                    <div className="relative bg-white shadow-2xl rounded-sm overflow-hidden max-w-[520px] w-full">
                      <img src={pdfPreviewUrl} alt={`PDF page ${pdfPageNum}`} className="block w-full h-auto" />
                      {watermarkText && (
                        <div
                          className="pointer-events-none absolute inset-0 flex flex-col items-center justify-around overflow-hidden"
                          style={{
                            opacity: wmOpacity,
                            color: wmColor === 'red' ? '#b91c1c' : wmColor === 'blue' ? '#1d4ed8' : '#334155',
                          }}
                        >
                          {[0, 1, 2, 3, 4, 5].map((row) => (
                            <div
                              key={row}
                              className="whitespace-nowrap font-extrabold tracking-wide -rotate-30"
                              style={{ fontSize: `${Math.max(10, Math.round(wmFontSize * 0.72))}px` }}
                            >
                              {watermarkText} &nbsp;&nbsp;&nbsp;&nbsp; {watermarkText} &nbsp;&nbsp;&nbsp;&nbsp; {watermarkText}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
