import React, { useEffect, useState } from 'react';
import { Contact, Download, Hash, Mail, Minimize2 } from 'lucide-react';
import QRCode from 'qrcode';
import { DropZone } from '../components/DropZone';
import {
  buildAddressLabelPdf,
  compressPdfToTargetKB,
  stampPdfHeadersFooters,
} from '../utils/pdfEngine';
import { downloadBlob, downloadBytes, formatBytes, safeSlug } from '../utils/format';

interface UtilitiesStudioProps {
  onNotify: (msg: string, tone?: 'ok' | 'info' | 'err') => void;
}

export const UtilitiesStudio: React.FC<UtilitiesStudioProps> = ({ onNotify }) => {
  const [tab, setTab] = useState<'compress' | 'stamp' | 'qr' | 'address'>('compress');

  // PDF Compress
  const [compFile, setCompFile] = useState<File | null>(null);
  const [compTargetKB, setCompTargetKB] = useState<number>(300);
  const [compGrayscale, setCompGrayscale] = useState<boolean>(false);
  const [compResult, setCompResult] = useState<{ bytes: Uint8Array; origKB: number; finalKB: number; q: number } | null>(null);
  const [compProgress, setCompProgress] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);

  // Page Numbers & Header/Footer
  const [stampFile, setStampFile] = useState<File | null>(null);
  const [headerText, setHeaderText] = useState<string>('');
  const [footerText, setFooterText] = useState<string>('Confidential');
  const [addPageNums, setAddPageNums] = useState<boolean>(true);
  const [numPos, setNumPos] = useState<'bottom-center' | 'bottom-right' | 'top-right'>('bottom-right');
  const [startNum, setStartNum] = useState<number>(1);
  const [numSize, setNumSize] = useState<number>(9);

  // Single UPI / vCard QR Generator
  const [qrMode, setQrMode] = useState<'upi' | 'vcard'>('upi');
  const [upiId, setUpiId] = useState<string>('yourname@okaxis');
  const [upiName, setUpiName] = useState<string>('Your Name');
  const [upiAmount, setUpiAmount] = useState<string>('');
  const [upiNote, setUpiNote] = useState<string>('');
  const [vcName, setVcName] = useState<string>('Himanshu Parihar');
  const [vcPhone, setVcPhone] = useState<string>('+91 ');
  const [vcEmail, setVcEmail] = useState<string>('hello@example.com');
  const [vcOrg, setVcOrg] = useState<string>('');
  const [vcUrl, setVcUrl] = useState<string>('https://github.com/iHimanshuParihar');
  const [qrPreview, setQrPreview] = useState<string>('');

  // Address / Envelope Label Printer
  const [addrTo, setAddrTo] = useState<string>('Admission Office\nABC University, Sector 12\nPune, Maharashtra 411001\nPIN: 411001');
  const [addrFrom, setAddrFrom] = useState<string>('Your Full Name\n42 Street Name, Area\nCity — 411045 | +91 98XXX XXXXX');
  const [addrBadge, setAddrBadge] = useState<string>('SPEED POST');
  const [addrMode, setAddrMode] = useState<'single' | '4up'>('single');

  const qrPayload =
    qrMode === 'upi'
      ? `upi://pay?pa=${encodeURIComponent(upiId.trim())}&pn=${encodeURIComponent(upiName.trim())}${upiAmount.trim() ? `&am=${encodeURIComponent(upiAmount.trim())}` : ''}${upiNote.trim() ? `&tn=${encodeURIComponent(upiNote.trim())}` : ''}&cu=INR`
      : [
          'BEGIN:VCARD',
          'VERSION:3.0',
          `FN:${vcName.trim()}`,
          vcOrg.trim() ? `ORG:${vcOrg.trim()}` : '',
          vcPhone.trim() ? `TEL:${vcPhone.trim()}` : '',
          vcEmail.trim() ? `EMAIL:${vcEmail.trim()}` : '',
          vcUrl.trim() ? `URL:${vcUrl.trim()}` : '',
          'END:VCARD',
        ]
          .filter(Boolean)
          .join('\n');

  useEffect(() => {
    QRCode.toDataURL(qrPayload || 'https://example.com', { width: 480, margin: 2 })
      .then(setQrPreview)
      .catch(() => setQrPreview(''));
  }, [qrPayload]);

  const runCompress = async () => {
    if (!compFile) return;
    setBusy(true);
    setCompResult(null);
    try {
      const buf = await compFile.arrayBuffer();
      const origKB = buf.byteLength / 1024;
      const res = await compressPdfToTargetKB({
        sourceBytes: buf,
        targetKB: compTargetKB,
        grayscale: compGrayscale,
        onProgress: setCompProgress,
      });
      setCompResult({ bytes: res.bytes, origKB, finalKB: res.finalKB, q: res.qualityUsed });
      downloadBytes(res.bytes, `${safeSlug(compFile.name.replace(/\.pdf$/i, ''))}_${Math.round(res.finalKB)}KB.pdf`);
      onNotify(`Compressed ${Math.round(origKB)} KB → ${Math.round(res.finalKB)} KB!`, 'ok');
    } catch (e) {
      onNotify(`Compression failed: ${(e as Error).message}`, 'err');
    } finally {
      setBusy(false);
      setCompProgress('');
    }
  };

  const runStamp = async () => {
    if (!stampFile) return;
    setBusy(true);
    try {
      const buf = await stampFile.arrayBuffer();
      const bytes = await stampPdfHeadersFooters({
        sourceBytes: buf,
        headerText,
        footerText,
        addPageNumbers: addPageNums,
        position: numPos,
        startNumber: Math.max(1, Number(startNum) || 1),
        fontSize: numSize,
      });
      downloadBytes(bytes, `${safeSlug(stampFile.name.replace(/\.pdf$/i, ''))}_NUMBERED.pdf`);
      onNotify('Stamped headers, footers & page numbers!', 'ok');
    } catch (e) {
      onNotify(`Stamping failed: ${(e as Error).message}`, 'err');
    } finally {
      setBusy(false);
    }
  };

  const downloadQrPng = async () => {
    if (!qrPreview) return;
    const res = await fetch(qrPreview);
    const blob = await res.blob();
    downloadBlob(blob, `${safeSlug(qrMode === 'upi' ? `UPI_${upiName}` : `vCard_${vcName}`)}.png`);
    onNotify('Downloaded high-resolution QR PNG!', 'ok');
  };

  const runAddressPdf = async () => {
    setBusy(true);
    try {
      const bytes = await buildAddressLabelPdf({
        fromText: addrFrom,
        toText: addrTo,
        badgeText: addrBadge,
        mode: addrMode,
      });
      downloadBytes(bytes, `Paperbench_Address_Label_${addrMode}.pdf`);
      onNotify('Downloaded print-ready address label PDF!', 'ok');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-5 dp-enter">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setTab('compress')} className={tab === 'compress' ? 'dp-btn-primary' : 'dp-btn-secondary'}>
          <Minimize2 size={14} /> PDF Compressor
        </button>
        <button type="button" onClick={() => setTab('stamp')} className={tab === 'stamp' ? 'dp-btn-primary' : 'dp-btn-secondary'}>
          <Hash size={14} /> Page Numbers &amp; Footer
        </button>
        <button type="button" onClick={() => setTab('qr')} className={tab === 'qr' ? 'dp-btn-primary' : 'dp-btn-secondary'}>
          <Contact size={14} /> UPI / vCard QR
        </button>
        <button type="button" onClick={() => setTab('address')} className={tab === 'address' ? 'dp-btn-primary' : 'dp-btn-secondary'}>
          <Mail size={14} /> Envelope &amp; Labels
        </button>
      </div>

      {tab === 'compress' && (
        <div className="grid grid-cols-1 xl:grid-cols-[360px_1fr] gap-5">
          <div className="dp-card p-5 flex flex-col gap-4 h-fit">
            <div>
              <label className="dp-label">Target Max Size (KB)</label>
              <input type="number" className="dp-input font-mono-num" min={40} max={5000} value={compTargetKB} onChange={(e) => setCompTargetKB(Math.max(40, Number(e.target.value) || 300))} />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {[100, 200, 300, 500, 1024].map((kb) => (
                  <button key={kb} type="button" onClick={() => setCompTargetKB(kb)} className="text-[11px] font-mono-num px-2 py-1 rounded-md border font-semibold cursor-pointer" style={{ borderColor: 'var(--dp-border)', background: 'var(--dp-surface-2)' }}>
                    &lt;{kb >= 1024 ? '1 MB' : `${kb} KB`}
                  </button>
                ))}
              </div>
            </div>
            <label className="flex items-center justify-between text-[12.5px] font-semibold cursor-pointer">
              <span>Grayscale Ink-Saver Compression</span>
              <input type="checkbox" checked={compGrayscale} onChange={(e) => setCompGrayscale(e.target.checked)} className="accent-blue-700 w-4 h-4" />
            </label>
            <button type="button" className="dp-btn-primary w-full" disabled={!compFile || busy} onClick={runCompress}>
              <Download size={14} /> {busy ? compProgress || 'Compressing…' : 'Compress & Download PDF'}
            </button>
          </div>
          <div className="dp-card p-5 flex flex-col gap-4">
            <DropZone
              accept="application/pdf"
              label={compFile ? `Selected: ${compFile.name} (${formatBytes(compFile.size)})` : 'Drop a large PDF to compress to an exact KB target'}
              sublabel="Ideal for job portals, university submissions, and government uploads"
              onFiles={(files) => {
                if (files[0]) {
                  setCompFile(files[0]);
                  setCompResult(null);
                }
              }}
            />
            {compResult && (
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl p-3 border" style={{ borderColor: 'var(--dp-border)', background: 'var(--dp-surface-2)' }}>
                  <div className="dp-label !mb-0.5">Original</div>
                  <div className="font-mono-num text-[15px] font-bold">{Math.round(compResult.origKB)} KB</div>
                </div>
                <div className="rounded-xl p-3 border" style={{ borderColor: 'var(--dp-border)', background: 'var(--dp-surface-2)' }}>
                  <div className="dp-label !mb-0.5">Compressed</div>
                  <div className="font-mono-num text-[15px] font-bold text-emerald-600">{Math.round(compResult.finalKB)} KB</div>
                </div>
                <div className="rounded-xl p-3 border" style={{ borderColor: 'var(--dp-border)', background: 'var(--dp-surface-2)' }}>
                  <div className="dp-label !mb-0.5">Saved</div>
                  <div className="font-mono-num text-[15px] font-bold">
                    {Math.max(0, Math.round(((compResult.origKB - compResult.finalKB) / compResult.origKB) * 100))}%
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'stamp' && (
        <div className="grid grid-cols-1 xl:grid-cols-[380px_1fr] gap-5">
          <div className="dp-card p-5 flex flex-col gap-3.5 h-fit">
            <div>
              <label className="dp-label">Header Text (Optional)</label>
              <input className="dp-input" placeholder="e.g. Project Report — 2026" value={headerText} onChange={(e) => setHeaderText(e.target.value)} />
            </div>
            <div>
              <label className="dp-label">Footer Text (Optional)</label>
              <input className="dp-input" placeholder="e.g. Confidential" value={footerText} onChange={(e) => setFooterText(e.target.value)} />
            </div>
            <label className="flex items-center justify-between text-[12.5px] font-semibold cursor-pointer">
              <span>Add Page X of Y Numbers</span>
              <input type="checkbox" checked={addPageNums} onChange={(e) => setAddPageNums(e.target.checked)} className="accent-blue-700 w-4 h-4" />
            </label>
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="dp-label">Number Position</label>
                <select className="dp-input text-[12px]" value={numPos} onChange={(e) => setNumPos(e.target.value as 'bottom-center' | 'bottom-right' | 'top-right')}>
                  <option value="bottom-right">Bottom Right</option>
                  <option value="bottom-center">Bottom Center</option>
                  <option value="top-right">Top Right</option>
                </select>
              </div>
              <div>
                <label className="dp-label">Start #</label>
                <input type="number" className="dp-input font-mono-num" min={1} value={startNum} onChange={(e) => setStartNum(Math.max(1, Number(e.target.value) || 1))} />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-[11.5px] font-semibold mb-1"><span>Font Size</span><span className="font-mono-num">{numSize} pt</span></div>
              <input type="range" min={7} max={14} value={numSize} onChange={(e) => setNumSize(Number(e.target.value))} className="dp-range" />
            </div>
            <button type="button" className="dp-btn-primary w-full" disabled={!stampFile || busy} onClick={runStamp}>
              <Download size={14} /> {busy ? 'Stamping…' : 'Stamp & Download PDF'}
            </button>
          </div>
          <div className="dp-card p-5">
            <DropZone
              accept="application/pdf"
              label={stampFile ? `Selected: ${stampFile.name}` : 'Drop any PDF to stamp page numbers, headers, or footers'}
              sublabel="Great for resumes, theses, project reports & legal packets"
              onFiles={(files) => files[0] && setStampFile(files[0])}
            />
          </div>
        </div>
      )}

      {tab === 'qr' && (
        <div className="grid grid-cols-1 xl:grid-cols-[400px_1fr] gap-5">
          <div className="dp-card p-5 flex flex-col gap-3.5 h-fit">
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setQrMode('upi')} className={qrMode === 'upi' ? 'dp-btn-primary' : 'dp-btn-secondary'}>UPI Payment QR</button>
              <button type="button" onClick={() => setQrMode('vcard')} className={qrMode === 'vcard' ? 'dp-btn-primary' : 'dp-btn-secondary'}>Contact vCard</button>
            </div>
            {qrMode === 'upi' ? (
              <>
                <div><label className="dp-label">UPI ID</label><input className="dp-input font-mono-num" value={upiId} onChange={(e) => setUpiId(e.target.value)} /></div>
                <div><label className="dp-label">Payee Name</label><input className="dp-input" value={upiName} onChange={(e) => setUpiName(e.target.value)} /></div>
                <div className="grid grid-cols-2 gap-2">
                  <div><label className="dp-label">Amount (₹ opt.)</label><input className="dp-input font-mono-num" placeholder="e.g. 500" value={upiAmount} onChange={(e) => setUpiAmount(e.target.value)} /></div>
                  <div><label className="dp-label">Note (opt.)</label><input className="dp-input" placeholder="Rent / Trip" value={upiNote} onChange={(e) => setUpiNote(e.target.value)} /></div>
                </div>
              </>
            ) : (
              <>
                <div><label className="dp-label">Full Name</label><input className="dp-input" value={vcName} onChange={(e) => setVcName(e.target.value)} /></div>
                <div><label className="dp-label">Phone</label><input className="dp-input font-mono-num" value={vcPhone} onChange={(e) => setVcPhone(e.target.value)} /></div>
                <div><label className="dp-label">Email</label><input className="dp-input" value={vcEmail} onChange={(e) => setVcEmail(e.target.value)} /></div>
                <div><label className="dp-label">Company / College</label><input className="dp-input" value={vcOrg} onChange={(e) => setVcOrg(e.target.value)} /></div>
                <div><label className="dp-label">Website / LinkedIn</label><input className="dp-input" value={vcUrl} onChange={(e) => setVcUrl(e.target.value)} /></div>
              </>
            )}
            <button type="button" className="dp-btn-primary w-full" onClick={downloadQrPng} disabled={!qrPreview}>
              <Download size={14} /> Download Crisp QR PNG
            </button>
          </div>

          <div className="dp-card p-6 drafting-canvas flex flex-col items-center justify-center gap-3">
            {qrPreview && (
              <div className="bg-white p-5 rounded-2xl shadow-lg border flex flex-col items-center gap-2 text-slate-900">
                <img src={qrPreview} alt="QR Code" className="w-56 h-56" />
                <div className="text-[14px] font-bold">{qrMode === 'upi' ? upiName : vcName}</div>
                <div className="text-[11px] font-mono-num text-slate-500">
                  {qrMode === 'upi' ? `${upiId}${upiAmount ? ` · ₹${upiAmount}` : ''}` : vcPhone || vcEmail}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'address' && (
        <div className="grid grid-cols-1 xl:grid-cols-[400px_1fr] gap-5">
          <div className="dp-card p-5 flex flex-col gap-3.5 h-fit">
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setAddrMode('single')} className={addrMode === 'single' ? 'dp-btn-primary' : 'dp-btn-secondary'}>Single Envelope</button>
              <button type="button" onClick={() => setAddrMode('4up')} className={addrMode === '4up' ? 'dp-btn-primary' : 'dp-btn-secondary'}>4-Up Sticker Sheet</button>
            </div>
            <div><label className="dp-label">To (Recipient Address)</label><textarea rows={4} className="dp-input text-[12.5px]" value={addrTo} onChange={(e) => setAddrTo(e.target.value)} /></div>
            <div><label className="dp-label">From (Sender Address)</label><textarea rows={3} className="dp-input text-[12.5px]" value={addrFrom} onChange={(e) => setAddrFrom(e.target.value)} /></div>
            <div><label className="dp-label">Dispatch Tag (Optional)</label><input className="dp-input" placeholder="SPEED POST / CONFIDENTIAL" value={addrBadge} onChange={(e) => setAddrBadge(e.target.value)} /></div>
            <button type="button" className="dp-btn-primary w-full" onClick={runAddressPdf} disabled={busy}>
              <Download size={14} /> Download Address Label PDF
            </button>
          </div>
          <div className="dp-card p-6 drafting-canvas flex items-center justify-center">
            <div className="bg-white shadow-xl rounded-sm p-6 border border-dashed border-slate-400 text-slate-900 max-w-md w-full flex flex-col justify-between gap-6">
              <div className="flex justify-between items-start gap-2">
                <span className="text-[10px] font-bold tracking-wider text-slate-400">TO:</span>
                {addrBadge && <span className="text-[9px] font-bold uppercase px-2 py-0.5 bg-slate-900 text-white rounded-sm">{addrBadge}</span>}
              </div>
              <pre className="font-sans text-[13px] whitespace-pre-wrap leading-relaxed font-medium -mt-4">{addrTo}</pre>
              <div className="pt-3 border-t border-slate-200">
                <span className="text-[9px] font-bold tracking-wider text-slate-400 block mb-1">FROM:</span>
                <pre className="font-sans text-[11px] whitespace-pre-wrap text-slate-600 leading-snug">{addrFrom}</pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
