import React, { useState } from 'react';
import { Download, Grid2X2, QrCode } from 'lucide-react';
import QRCode from 'qrcode';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { DropZone } from '../components/DropZone';
import { A4_H, A4_W, buildPassportSheetPdf, embedImageDataUrl } from '../utils/pdfEngine';
import { downloadBytes, safeSlug } from '../utils/format';
import { loadVault } from '../utils/vault';

interface SheetsStudioProps {
  onNotify: (msg: string, tone?: 'ok' | 'info' | 'err') => void;
}

export const SheetsStudio: React.FC<SheetsStudioProps> = ({ onNotify }) => {
  const [tab, setTab] = useState<'passport' | 'qr'>('passport');

  // Passport Photo Sheet
  const [photoUrl, setPhotoUrl] = useState<string>(() => loadVault().photoDataUrl || '');
  const [paper, setPaper] = useState<'a4' | '4x6'>('a4');
  const [count, setCount] = useState<number>(8);
  const [photoWmm, setPhotoWmm] = useState<number>(35);
  const [photoHmm, setPhotoHmm] = useState<number>(45);
  const [gapMm, setGapMm] = useState<number>(4);
  const [cutGuides, setCutGuides] = useState<boolean>(true);
  const [labelText, setLabelText] = useState<string>('Passport Photo Sheet');

  // QR Label Sheet
  const [qrInput, setQrInput] = useState<string>(
    'upi://pay?pa=yourname@upi&pn=Paperbench | Pay via UPI\nhttps://github.com/iHimanshuParihar | GitHub Profile\nWIFI:S:HostelWiFi;T:WPA;P:pass1234;; | Room Wi-Fi'
  );
  const [qrCols, setQrCols] = useState<number>(3);
  const [qrSize, setQrSize] = useState<number>(112);
  const [busy, setBusy] = useState<boolean>(false);

  const handlePhoto = (files: File[]) => {
    const f = files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      setPhotoUrl(String(reader.result));
      onNotify(`Loaded ${f.name}`, 'info');
    };
    reader.readAsDataURL(f);
  };

  const downloadPassportPdf = async () => {
    if (!photoUrl) {
      onNotify('Upload a photo first (or save one in Portal Studio).', 'err');
      return;
    }
    setBusy(true);
    try {
      const bytes = await buildPassportSheetPdf({
        photoDataUrl: photoUrl,
        paper,
        count,
        photoWmm,
        photoHmm,
        gapMm,
        cutGuides,
        labelText,
      });
      downloadBytes(bytes, `${safeSlug(labelText)}_${paper.toUpperCase()}_${count}up.pdf`);
      onNotify(`Downloaded ${count}-photo ${paper.toUpperCase()} print sheet!`, 'ok');
    } catch (e) {
      onNotify(`Failed: ${(e as Error).message}`, 'err');
    } finally {
      setBusy(false);
    }
  };

  const downloadQrSheetPdf = async () => {
    const lines = qrInput
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (!lines.length) {
      onNotify('Enter at least one QR item line.', 'err');
      return;
    }
    setBusy(true);
    try {
      const doc = await PDFDocument.create();
      const font = await doc.embedFont(StandardFonts.HelveticaBold);
      const fontReg = await doc.embedFont(StandardFonts.Helvetica);

      const cols = Math.max(2, Math.min(5, qrCols));
      const margin = 32;
      const gap = 14;
      const cellW = (A4_W - margin * 2 - gap * (cols - 1)) / cols;
      const cellH = Math.max(120, qrSize + 44);
      const rowsPerPage = Math.max(1, Math.floor((A4_H - margin * 2 + gap) / (cellH + gap)));
      const perPage = cols * rowsPerPage;

      for (let i = 0; i < lines.length; i += perPage) {
        const page = doc.addPage([A4_W, A4_H]);
        const slice = lines.slice(i, i + perPage);
        for (let s = 0; s < slice.length; s++) {
          const [rawData, rawLabel] = slice[s].split('|').map((p) => p.trim());
          const data = rawData || slice[s];
          const label = rawLabel || data.slice(0, 26);

          const qrUrl = await QRCode.toDataURL(data, { width: 420, margin: 1, errorCorrectionLevel: 'M' });
          const qrImg = await embedImageDataUrl(doc, qrUrl);

          const c = s % cols;
          const r = Math.floor(s / cols);
          const x = margin + c * (cellW + gap);
          const y = A4_H - margin - (r + 1) * cellH - r * gap;

          page.drawRectangle({
            x,
            y,
            width: cellW,
            height: cellH,
            borderColor: rgb(0.7, 0.75, 0.82),
            borderWidth: 0.7,
            borderDashArray: [3, 2],
            color: rgb(1, 1, 1),
          });

          const drawSize = Math.min(qrSize, cellW - 18, cellH - 38);
          page.drawImage(qrImg, {
            x: x + (cellW - drawSize) / 2,
            y: y + cellH - drawSize - 10,
            width: drawSize,
            height: drawSize,
          });

          const labelShort = label.length > 26 ? `${label.slice(0, 25)}…` : label;
          const tw = font.widthOfTextAtSize(labelShort, 8.5);
          page.drawText(labelShort, {
            x: x + Math.max(6, (cellW - tw) / 2),
            y: y + 18,
            size: 8.5,
            font,
            color: rgb(0.08, 0.12, 0.2),
          });

          const sub = data.length > 28 ? `${data.slice(0, 27)}…` : data;
          const sw = fontReg.widthOfTextAtSize(sub, 6);
          page.drawText(sub, {
            x: x + Math.max(4, (cellW - sw) / 2),
            y: y + 8,
            size: 6,
            font: fontReg,
            color: rgb(0.45, 0.51, 0.6),
          });
        }
      }

      const bytes = await doc.save();
      downloadBytes(bytes, `Paperbench_QR_Sheet_${lines.length}_labels.pdf`);
      onNotify(`Generated A4 QR sheet with ${lines.length} labels!`, 'ok');
    } catch (e) {
      onNotify(`QR export failed: ${(e as Error).message}`, 'err');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-5 dp-enter">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setTab('passport')} className={tab === 'passport' ? 'dp-btn-primary' : 'dp-btn-secondary'}>
          <Grid2X2 size={15} /> Passport Photo Sheet
        </button>
        <button type="button" onClick={() => setTab('qr')} className={tab === 'qr' ? 'dp-btn-primary' : 'dp-btn-secondary'}>
          <QrCode size={15} /> Bulk QR / Sticker Sheet
        </button>
      </div>

      {tab === 'passport' ? (
        <div className="grid grid-cols-1 xl:grid-cols-[360px_1fr] gap-5">
          <div className="dp-card p-5 flex flex-col gap-4 h-fit">
            <div>
              <label className="dp-label">Paper Size</label>
              <div className="grid grid-cols-2 gap-2">
                {(['a4', '4x6'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPaper(p)}
                    className="rounded-lg py-2 text-[12px] font-semibold border cursor-pointer"
                    style={{
                      background: paper === p ? 'var(--dp-primary)' : 'var(--dp-surface)',
                      color: paper === p ? '#fff' : 'var(--dp-ink-soft)',
                      borderColor: paper === p ? 'var(--dp-primary)' : 'var(--dp-border-strong)',
                    }}
                  >
                    {p === 'a4' ? 'A4 (210×297 mm)' : '4×6" Photo Paper'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="dp-label">Number of Photos</label>
              <div className="grid grid-cols-5 gap-1.5">
                {[4, 6, 8, 12, 16].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setCount(n)}
                    className="rounded-lg py-1.5 font-mono-num text-[12px] font-bold border cursor-pointer"
                    style={{
                      background: count === n ? 'var(--dp-primary)' : 'var(--dp-surface)',
                      color: count === n ? '#fff' : 'var(--dp-ink-soft)',
                      borderColor: count === n ? 'var(--dp-primary)' : 'var(--dp-border-strong)',
                    }}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="dp-label">W (mm)</label>
                <input type="number" className="dp-input font-mono-num" value={photoWmm} onChange={(e) => setPhotoWmm(Number(e.target.value) || 35)} />
              </div>
              <div>
                <label className="dp-label">H (mm)</label>
                <input type="number" className="dp-input font-mono-num" value={photoHmm} onChange={(e) => setPhotoHmm(Number(e.target.value) || 45)} />
              </div>
              <div>
                <label className="dp-label">Gap (mm)</label>
                <input type="number" className="dp-input font-mono-num" value={gapMm} onChange={(e) => setGapMm(Math.max(1, Number(e.target.value) || 4))} />
              </div>
            </div>

            <div>
              <label className="dp-label">Preset Sizes</label>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" className="text-[11px] px-2.5 py-1 rounded-md border font-semibold cursor-pointer" style={{ borderColor: 'var(--dp-border)' }} onClick={() => { setPhotoWmm(35); setPhotoHmm(45); }}>India / Schengen (35×45)</button>
                <button type="button" className="text-[11px] px-2.5 py-1 rounded-md border font-semibold cursor-pointer" style={{ borderColor: 'var(--dp-border)' }} onClick={() => { setPhotoWmm(51); setPhotoHmm(51); }}>US Visa (51×51)</button>
                <button type="button" className="text-[11px] px-2.5 py-1 rounded-md border font-semibold cursor-pointer" style={{ borderColor: 'var(--dp-border)' }} onClick={() => { setPhotoWmm(25); setPhotoHmm(35); }}>Stamp Size (25×35)</button>
              </div>
            </div>

            <input className="dp-input" placeholder="Sheet Footer Label" value={labelText} onChange={(e) => setLabelText(e.target.value)} />

            <label className="flex items-center justify-between text-[12.5px] font-semibold cursor-pointer">
              <span>Show Scissor Cut Guides</span>
              <input type="checkbox" checked={cutGuides} onChange={(e) => setCutGuides(e.target.checked)} className="accent-blue-700 w-4 h-4" />
            </label>

            <button type="button" className="dp-btn-primary w-full" onClick={downloadPassportPdf} disabled={busy || !photoUrl}>
              <Download size={15} /> {busy ? 'Generating…' : `Download ${paper.toUpperCase()} Print PDF`}
            </button>
          </div>

          <div className="dp-card p-5 flex flex-col gap-4">
            <DropZone accept="image/*" compact label={photoUrl ? 'Replace Passport Photo' : 'Upload Passport Photo'} sublabel="Auto-uses your Local Vault photo if saved" onFiles={handlePhoto} />
            <div className="drafting-canvas rounded-2xl p-6 flex items-center justify-center border min-h-[340px]" style={{ borderColor: 'var(--dp-border)' }}>
              <div
                className="bg-white shadow-xl rounded-sm p-4 grid gap-2 place-items-center"
                style={{
                  width: paper === 'a4' ? '300px' : '380px',
                  aspectRatio: paper === 'a4' ? '210 / 297' : '6 / 4',
                  gridTemplateColumns: `repeat(${paper === '4x6' ? Math.min(4, count) : count >= 12 ? 4 : Math.min(4, count)}, minmax(0, 1fr))`,
                  alignContent: 'center',
                }}
              >
                {Array.from({ length: count }).map((_, i) => (
                  <div
                    key={i}
                    className={`w-full overflow-hidden bg-slate-100 flex items-center justify-center ${cutGuides ? 'border border-dashed border-slate-400' : ''}`}
                    style={{ aspectRatio: `${photoWmm} / ${photoHmm}` }}
                  >
                    {photoUrl ? (
                      <img src={photoUrl} alt="copy" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-[9px] text-slate-400 font-mono-num">{i + 1}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-[440px_1fr] gap-5">
          <div className="dp-card p-5 flex flex-col gap-4">
            <div>
              <label className="dp-label">QR Entries (one per line: <code>data | optional label</code>)</label>
              <textarea
                rows={9}
                className="dp-input font-mono-num text-[12px] leading-relaxed"
                value={qrInput}
                onChange={(e) => setQrInput(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="dp-label">Columns per A4 Row</label>
                <input type="number" min={2} max={5} className="dp-input font-mono-num" value={qrCols} onChange={(e) => setQrCols(Number(e.target.value) || 3)} />
              </div>
              <div>
                <label className="dp-label">QR Size (pt)</label>
                <input type="number" min={64} max={160} className="dp-input font-mono-num" value={qrSize} onChange={(e) => setQrSize(Number(e.target.value) || 112)} />
              </div>
            </div>
            <button type="button" className="dp-btn-primary w-full" onClick={downloadQrSheetPdf} disabled={busy}>
              <Download size={15} /> {busy ? 'Rendering QR PDF…' : 'Generate A4 QR Sticker Sheet'}
            </button>
          </div>

          <div className="dp-card p-5 flex flex-col gap-3">
            <h3 className="text-[15px] font-bold">Instant Label Preview</h3>
            <p className="text-[12px]" style={{ color: 'var(--dp-muted)' }}>
              Great for UPI payment stands, hostel/event badges, book tags, Wi-Fi guest cards, and office inventory labels.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-2">
              {qrInput
                .split('\n')
                .map((l) => l.trim())
                .filter(Boolean)
                .slice(0, 9)
                .map((line, i) => {
                  const [data, label] = line.split('|').map((p) => p.trim());
                  return (
                    <div key={i} className="rounded-xl p-3 border border-dashed flex flex-col items-center text-center gap-1.5" style={{ borderColor: 'var(--dp-border-strong)', background: 'var(--dp-surface-2)' }}>
                      <div className="w-12 h-12 rounded-lg flex items-center justify-center" style={{ background: 'var(--dp-primary-soft)', color: 'var(--dp-primary)' }}>
                        <QrCode size={26} />
                      </div>
                      <strong className="text-[12px] truncate w-full">{label || data.slice(0, 20)}</strong>
                      <small className="text-[10px] font-mono-num truncate w-full" style={{ color: 'var(--dp-muted)' }}>{data}</small>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
