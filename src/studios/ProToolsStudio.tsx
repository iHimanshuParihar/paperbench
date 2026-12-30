import React, { useState } from 'react';
import {
  Award,
  ChevronLeft,
  ChevronRight,
  Download,
  FileArchive,
  GitCompare,
  Plus,
  Receipt,
  ShieldOff,
  Trash2,
} from 'lucide-react';
import JSZip from 'jszip';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { DropZone } from '../components/DropZone';
import { A4_H, A4_W, getPdfPageCount, renderPdfPageToDataUrl } from '../utils/pdfEngine';
import { downloadBlob, downloadBytes, readableDate, safeSlug } from '../utils/format';

interface ProToolsStudioProps {
  onNotify: (msg: string, tone?: 'ok' | 'info' | 'err') => void;
}

interface InvoiceItem {
  desc: string;
  qty: number;
  rate: number;
}

async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export const ProToolsStudio: React.FC<ProToolsStudioProps> = ({ onNotify }) => {
  const [tab, setTab] = useState<'compare' | 'metadata' | 'certs' | 'invoice'>('compare');
  const [busy, setBusy] = useState<boolean>(false);

  // ===== 1. Visual PDF Compare (Pixel-Diff) =====
  const [v1Buf, setV1Buf] = useState<ArrayBuffer | null>(null);
  const [v2Buf, setV2Buf] = useState<ArrayBuffer | null>(null);
  const [v1Name, setV1Name] = useState('');
  const [v2Name, setV2Name] = useState('');
  const [v1Hash, setV1Hash] = useState('');
  const [v2Hash, setV2Hash] = useState('');
  const [cmpPage, setCmpPage] = useState(1);
  const [cmpMaxPages, setCmpMaxPages] = useState(0);
  const [v1Img, setV1Img] = useState('');
  const [v2Img, setV2Img] = useState('');
  const [diffImg, setDiffImg] = useState('');
  const [diffPct, setDiffPct] = useState<number | null>(null);

  // ===== 2. Metadata Inspector & Scrubber =====
  const [metaFile, setMetaFile] = useState<File | null>(null);
  const [metaBuf, setMetaBuf] = useState<ArrayBuffer | null>(null);
  const [metaInfo, setMetaInfo] = useState<Array<{ key: string; value: string }>>([]);
  const [metaHash, setMetaHash] = useState('');

  // ===== 3. Bulk Certificate Generator (CSV -> ZIP of PDFs) =====
  const [certOrg, setCertOrg] = useState('Nalanda Tech Symposium 2026');
  const [certHeading, setCertHeading] = useState('CERTIFICATE OF ACHIEVEMENT');
  const [certSubtitle, setCertSubtitle] = useState('This certificate is proudly presented to');
  const [certSignatory, setCertSignatory] = useState('Program Director');
  const [certCsv, setCertCsv] = useState(
    'Aarav Kulkarni, Full-Stack Track Winner, 30 Dec 2026\nAnanya Sharma, Best UI/UX Design, 30 Dec 2026\nVihaan Deshmukh, Hackathon Finalist, 30 Dec 2026'
  );

  // ===== 4. GST Tax Invoice Generator =====
  const [invNo, setInvNo] = useState('INV-2026-042');
  const [invFrom, setInvFrom] = useState('Your Studio / Name\nPune, Maharashtra\nGSTIN: 27ABCDE1234F1Z5');
  const [invTo, setInvTo] = useState('Acme Solutions Pvt Ltd\nMumbai, Maharashtra\nGSTIN: 27XYZAB5678G1Z9');
  const [taxMode, setTaxMode] = useState<'intra' | 'inter' | 'none'>('intra');
  const [gstRate, setGstRate] = useState(18);
  const [invNotes, setInvNotes] = useState('Payment via UPI: yourname@okaxis · Due within 15 days.');
  const [items, setItems] = useState<InvoiceItem[]>([
    { desc: 'UI/UX Design & Prototype', qty: 1, rate: 25000 },
    { desc: 'Frontend Implementation (React)', qty: 1, rate: 35000 },
  ]);

  // ----- Compare Handlers -----
  const renderDiffPage = async (bufA: ArrayBuffer, bufB: ArrayBuffer, page: number) => {
    const aCount = await getPdfPageCount(bufA);
    const bCount = await getPdfPageCount(bufB);
    setCmpMaxPages(Math.max(aCount, bCount));

    const rA = page <= aCount ? await renderPdfPageToDataUrl(bufA, page, 1.15) : null;
    const rB = page <= bCount ? await renderPdfPageToDataUrl(bufB, page, 1.15) : null;
    setV1Img(rA?.dataUrl || '');
    setV2Img(rB?.dataUrl || '');

    if (!rA || !rB) {
      setDiffImg('');
      setDiffPct(100);
      return;
    }

    const load = (src: string) =>
      new Promise<HTMLImageElement>((res) => {
        const i = new Image();
        i.onload = () => res(i);
        i.src = src;
      });
    const [imgA, imgB] = await Promise.all([load(rA.dataUrl), load(rB.dataUrl)]);
    const w = Math.max(imgA.width, imgB.width);
    const h = Math.max(imgA.height, imgB.height);

    const cA = document.createElement('canvas');
    const cB = document.createElement('canvas');
    const cD = document.createElement('canvas');
    cA.width = cB.width = cD.width = w;
    cA.height = cB.height = cD.height = h;
    const ctxA = cA.getContext('2d')!;
    const ctxB = cB.getContext('2d')!;
    const ctxD = cD.getContext('2d')!;
    ctxA.fillStyle = ctxB.fillStyle = '#ffffff';
    ctxA.fillRect(0, 0, w, h);
    ctxB.fillRect(0, 0, w, h);
    ctxA.drawImage(imgA, 0, 0);
    ctxB.drawImage(imgB, 0, 0);

    const dA = ctxA.getImageData(0, 0, w, h).data;
    const dB = ctxB.getImageData(0, 0, w, h).data;
    const out = ctxD.createImageData(w, h);
    let changed = 0;

    for (let i = 0; i < dA.length; i += 4) {
      const dr = Math.abs(dA[i] - dB[i]);
      const dg = Math.abs(dA[i + 1] - dB[i + 1]);
      const db = Math.abs(dA[i + 2] - dB[i + 2]);
      if (dr + dg + db > 45) {
        out.data[i] = 225;
        out.data[i + 1] = 29;
        out.data[i + 2] = 72;
        out.data[i + 3] = 255;
        changed++;
      } else {
        const grey = Math.round((dB[i] + dB[i + 1] + dB[i + 2]) / 3);
        const faded = Math.min(255, Math.round(grey + (255 - grey) * 0.55));
        out.data[i] = faded;
        out.data[i + 1] = faded;
        out.data[i + 2] = faded;
        out.data[i + 3] = 255;
      }
    }
    ctxD.putImageData(out, 0, 0);
    setDiffImg(cD.toDataURL('image/png'));
    setDiffPct(Number(((changed / (w * h)) * 100).toFixed(2)));
  };

  const loadCompareFile = async (file: File, side: 1 | 2) => {
    setBusy(true);
    try {
      const buf = await file.arrayBuffer();
      const hex = await sha256Hex(buf);
      if (side === 1) {
        setV1Buf(buf);
        setV1Name(file.name);
        setV1Hash(hex);
        if (v2Buf) {
          setCmpPage(1);
          await renderDiffPage(buf, v2Buf, 1);
        }
      } else {
        setV2Buf(buf);
        setV2Name(file.name);
        setV2Hash(hex);
        if (v1Buf) {
          setCmpPage(1);
          await renderDiffPage(v1Buf, buf, 1);
        }
      }
      onNotify(`Loaded v${side}: ${file.name}`, 'info');
    } finally {
      setBusy(false);
    }
  };

  const stepComparePage = async (next: number) => {
    if (!v1Buf || !v2Buf || next < 1 || next > cmpMaxPages) return;
    setCmpPage(next);
    await renderDiffPage(v1Buf, v2Buf, next);
  };

  // ----- Metadata Scrubber -----
  const loadMetaFile = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    const buf = await f.arrayBuffer();
    const doc = await PDFDocument.load(buf.slice(0));
    const hash = await sha256Hex(buf);
    setMetaFile(f);
    setMetaBuf(buf);
    setMetaHash(hash);
    setMetaInfo([
      { key: 'Title', value: doc.getTitle() || '(empty)' },
      { key: 'Author', value: doc.getAuthor() || '(empty)' },
      { key: 'Subject', value: doc.getSubject() || '(empty)' },
      { key: 'Creator', value: doc.getCreator() || '(empty)' },
      { key: 'Producer', value: doc.getProducer() || '(empty)' },
      { key: 'Keywords', value: doc.getKeywords() || '(empty)' },
      { key: 'Pages', value: String(doc.getPageCount()) },
    ]);
    onNotify(`Inspected metadata for ${f.name}`, 'info');
  };

  const scrubMetadata = async () => {
    if (!metaBuf || !metaFile) return;
    setBusy(true);
    try {
      const doc = await PDFDocument.load(metaBuf.slice(0));
      doc.setTitle('');
      doc.setAuthor('');
      doc.setSubject('');
      doc.setCreator('');
      doc.setProducer('');
      doc.setKeywords([]);
      const clean = await doc.save();
      downloadBytes(clean, `${safeSlug(metaFile.name.replace(/\.pdf$/i, ''))}_CLEAN_META.pdf`);
      onNotify('All hidden PDF metadata stripped & clean copy downloaded!', 'ok');
    } finally {
      setBusy(false);
    }
  };

  // ----- Bulk Certificates -----
  const generateCertZip = async () => {
    const rows = certCsv.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!rows.length) {
      onNotify('Add at least one recipient line.', 'err');
      return;
    }
    setBusy(true);
    try {
      const zip = new JSZip();
      for (const row of rows) {
        const [rawName, rawReason, rawDate] = row.split(',').map((p) => p.trim());
        const name = rawName || 'Recipient';
        const reason = rawReason || 'Outstanding Contribution';
        const date = rawDate || readableDate();

        const doc = await PDFDocument.create();
        const page = doc.addPage([A4_H, A4_W]); // landscape A4
        const fontB = await doc.embedFont(StandardFonts.TimesRomanBold);
        const fontI = await doc.embedFont(StandardFonts.TimesRomanItalic);
        const fontSans = await doc.embedFont(StandardFonts.HelveticaBold);
        const fontReg = await doc.embedFont(StandardFonts.Helvetica);

        // Luxury border
        page.drawRectangle({ x: 24, y: 24, width: A4_H - 48, height: A4_W - 48, borderColor: rgb(0.11, 0.2, 0.4), borderWidth: 3 });
        page.drawRectangle({ x: 32, y: 32, width: A4_H - 64, height: A4_W - 64, borderColor: rgb(0.76, 0.59, 0.18), borderWidth: 1 });

        const orgW = fontSans.widthOfTextAtSize(certOrg.toUpperCase(), 11);
        page.drawText(certOrg.toUpperCase(), { x: (A4_H - orgW) / 2, y: A4_W - 92, size: 11, font: fontSans, color: rgb(0.72, 0.54, 0.14) });

        const headW = fontB.widthOfTextAtSize(certHeading, 28);
        page.drawText(certHeading, { x: (A4_H - headW) / 2, y: A4_W - 148, size: 28, font: fontB, color: rgb(0.09, 0.15, 0.3) });

        const subW = fontI.widthOfTextAtSize(certSubtitle, 15);
        page.drawText(certSubtitle, { x: (A4_H - subW) / 2, y: A4_W - 210, size: 15, font: fontI, color: rgb(0.32, 0.37, 0.46) });

        const nameW = fontB.widthOfTextAtSize(name, 40);
        page.drawText(name, { x: (A4_H - nameW) / 2, y: A4_W - 278, size: 40, font: fontB, color: rgb(0.08, 0.12, 0.22) });
        page.drawLine({ start: { x: A4_H / 2 - 180, y: A4_W - 292 }, end: { x: A4_H / 2 + 180, y: A4_W - 292 }, thickness: 1, color: rgb(0.76, 0.59, 0.18) });

        const reasonW = fontReg.widthOfTextAtSize(reason, 14);
        page.drawText(reason, { x: (A4_H - reasonW) / 2, y: A4_W - 332, size: 14, font: fontReg, color: rgb(0.24, 0.29, 0.38) });

        page.drawText(`Issued on ${date}`, { x: 84, y: 88, size: 10.5, font: fontReg, color: rgb(0.32, 0.37, 0.46) });
        page.drawLine({ start: { x: A4_H - 250, y: 106 }, end: { x: A4_H - 84, y: 106 }, thickness: 0.9, color: rgb(0.32, 0.37, 0.46) });
        page.drawText(certSignatory, { x: A4_H - 210, y: 88, size: 10.5, font: fontSans, color: rgb(0.11, 0.2, 0.4) });

        const pdfBytes = await doc.save();
        zip.file(`${safeSlug(name)}_Certificate.pdf`, pdfBytes);
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      downloadBlob(blob, `${safeSlug(certOrg)}_Certificates_${rows.length}.zip`);
      onNotify(`Generated ${rows.length} personalized certificates inside ZIP!`, 'ok');
    } finally {
      setBusy(false);
    }
  };

  // ----- GST Invoice Math & PDF -----
  const subtotal = items.reduce((s, it) => s + (Number(it.qty) || 0) * (Number(it.rate) || 0), 0);
  const taxAmt = taxMode === 'none' ? 0 : (subtotal * gstRate) / 100;
  const grandTotal = subtotal + taxAmt;

  const downloadInvoicePdf = async () => {
    setBusy(true);
    try {
      const doc = await PDFDocument.create();
      const page = doc.addPage([A4_W, A4_H]);
      const fontB = await doc.embedFont(StandardFonts.HelveticaBold);
      const font = await doc.embedFont(StandardFonts.Helvetica);

      page.drawRectangle({ x: 0, y: A4_H - 108, width: A4_W, height: 108, color: rgb(0.09, 0.11, 0.16) });
      page.drawText('TAX INVOICE', { x: 40, y: A4_H - 54, size: 22, font: fontB, color: rgb(1, 1, 1) });
      page.drawText(`#${invNo}  ·  Issued ${readableDate()}`, { x: 40, y: A4_H - 76, size: 10, font, color: rgb(0.75, 0.8, 0.88) });

      let fy = A4_H - 144;
      page.drawText('FROM', { x: 40, y: fy, size: 8, font: fontB, color: rgb(0.45, 0.5, 0.58) });
      page.drawText('BILL TO', { x: 310, y: fy, size: 8, font: fontB, color: rgb(0.45, 0.5, 0.58) });
      fy -= 16;
      invFrom.split('\n').forEach((l, i) => page.drawText(l, { x: 40, y: fy - i * 14, size: 10, font: i === 0 ? fontB : font, color: rgb(0.1, 0.12, 0.18) }));
      invTo.split('\n').forEach((l, i) => page.drawText(l, { x: 310, y: fy - i * 14, size: 10, font: i === 0 ? fontB : font, color: rgb(0.1, 0.12, 0.18) }));

      const tableTop = A4_H - 256;
      page.drawRectangle({ x: 40, y: tableTop, width: A4_W - 80, height: 26, color: rgb(0.94, 0.95, 0.97) });
      page.drawText('DESCRIPTION', { x: 50, y: tableTop + 9, size: 8.5, font: fontB, color: rgb(0.3, 0.35, 0.44) });
      page.drawText('QTY', { x: 345, y: tableTop + 9, size: 8.5, font: fontB, color: rgb(0.3, 0.35, 0.44) });
      page.drawText('RATE (INR)', { x: 405, y: tableTop + 9, size: 8.5, font: fontB, color: rgb(0.3, 0.35, 0.44) });
      page.drawText('AMOUNT', { x: 492, y: tableTop + 9, size: 8.5, font: fontB, color: rgb(0.3, 0.35, 0.44) });

      let ry = tableTop - 24;
      items.forEach((it) => {
        const amt = (Number(it.qty) || 0) * (Number(it.rate) || 0);
        page.drawText(it.desc || 'Item', { x: 50, y: ry, size: 10, font, color: rgb(0.1, 0.12, 0.18) });
        page.drawText(String(it.qty), { x: 348, y: ry, size: 10, font, color: rgb(0.1, 0.12, 0.18) });
        page.drawText(Number(it.rate).toLocaleString('en-IN'), { x: 408, y: ry, size: 10, font, color: rgb(0.1, 0.12, 0.18) });
        page.drawText(amt.toLocaleString('en-IN'), { x: 492, y: ry, size: 10, font: fontB, color: rgb(0.1, 0.12, 0.18) });
        page.drawLine({ start: { x: 40, y: ry - 10 }, end: { x: A4_W - 40, y: ry - 10 }, thickness: 0.5, color: rgb(0.88, 0.9, 0.94) });
        ry -= 28;
      });

      const sumY = ry - 20;
      page.drawText('Subtotal:', { x: 390, y: sumY, size: 10, font, color: rgb(0.35, 0.4, 0.48) });
      page.drawText(`INR ${subtotal.toLocaleString('en-IN')}`, { x: 472, y: sumY, size: 10, font: fontB });

      let nextY = sumY - 18;
      if (taxMode === 'intra') {
        page.drawText(`CGST (${gstRate / 2}%):`, { x: 390, y: nextY, size: 9.5, font, color: rgb(0.35, 0.4, 0.48) });
        page.drawText(`INR ${(taxAmt / 2).toLocaleString('en-IN')}`, { x: 472, y: nextY, size: 9.5, font });
        nextY -= 16;
        page.drawText(`SGST (${gstRate / 2}%):`, { x: 390, y: nextY, size: 9.5, font, color: rgb(0.35, 0.4, 0.48) });
        page.drawText(`INR ${(taxAmt / 2).toLocaleString('en-IN')}`, { x: 472, y: nextY, size: 9.5, font });
        nextY -= 20;
      } else if (taxMode === 'inter') {
        page.drawText(`IGST (${gstRate}%):`, { x: 390, y: nextY, size: 9.5, font, color: rgb(0.35, 0.4, 0.48) });
        page.drawText(`INR ${taxAmt.toLocaleString('en-IN')}`, { x: 472, y: nextY, size: 9.5, font });
        nextY -= 20;
      }

      page.drawRectangle({ x: 378, y: nextY - 8, width: A4_W - 418, height: 28, color: rgb(0.09, 0.11, 0.16) });
      page.drawText('TOTAL DUE:', { x: 390, y: nextY + 2, size: 10, font: fontB, color: rgb(1, 1, 1) });
      page.drawText(`INR ${Math.round(grandTotal).toLocaleString('en-IN')}`, { x: 468, y: nextY + 2, size: 11, font: fontB, color: rgb(1, 1, 1) });

      if (invNotes.trim()) {
        page.drawText('PAYMENT NOTES', { x: 40, y: 84, size: 8, font: fontB, color: rgb(0.45, 0.5, 0.58) });
        page.drawText(invNotes.trim(), { x: 40, y: 68, size: 9.5, font, color: rgb(0.25, 0.3, 0.38) });
      }

      downloadBytes(await doc.save(), `${safeSlug(invNo)}_GST_Invoice.pdf`);
      onNotify(`Downloaded GST Invoice #${invNo}!`, 'ok');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-5 dp-enter">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setTab('compare')} className={tab === 'compare' ? 'dp-btn-primary' : 'dp-btn-secondary'}>
          <GitCompare size={14} /> PDF Visual Diff
        </button>
        <button type="button" onClick={() => setTab('metadata')} className={tab === 'metadata' ? 'dp-btn-primary' : 'dp-btn-secondary'}>
          <ShieldOff size={14} /> Metadata Scrubber
        </button>
        <button type="button" onClick={() => setTab('certs')} className={tab === 'certs' ? 'dp-btn-primary' : 'dp-btn-secondary'}>
          <Award size={14} /> Bulk Certificates (ZIP)
        </button>
        <button type="button" onClick={() => setTab('invoice')} className={tab === 'invoice' ? 'dp-btn-primary' : 'dp-btn-secondary'}>
          <Receipt size={14} /> GST Tax Invoice
        </button>
      </div>

      {/* 1. VISUAL PDF COMPARE */}
      {tab === 'compare' && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <DropZone accept="application/pdf" compact label={v1Name ? `v1: ${v1Name}` : 'Upload Original PDF (v1)'} sublabel={v1Hash ? `SHA-256: ${v1Hash.slice(0, 18)}…` : 'Baseline contract, offer, or doc'} onFiles={(f) => f[0] && loadCompareFile(f[0], 1)} />
            <DropZone accept="application/pdf" compact label={v2Name ? `v2: ${v2Name}` : 'Upload Revised PDF (v2)'} sublabel={v2Hash ? `SHA-256: ${v2Hash.slice(0, 18)}…` : 'Detects every altered pixel in red'} onFiles={(f) => f[0] && loadCompareFile(f[0], 2)} />
          </div>

          {v1Buf && v2Buf && (
            <div className="dp-card p-5 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3 text-[12.5px] font-semibold">
                  <span className={`px-2.5 py-1 rounded-md font-mono-num ${v1Hash === v2Hash ? 'bg-emerald-500/15 text-emerald-700' : 'bg-rose-500/15 text-rose-700'}`}>
                    {v1Hash === v2Hash ? 'IDENTICAL SHA-256' : `${diffPct ?? 0}% pixels changed`}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" className="dp-btn-secondary !min-h-[30px] !px-2" disabled={cmpPage <= 1 || busy} onClick={() => stepComparePage(cmpPage - 1)}><ChevronLeft size={14} /></button>
                  <span className="font-mono-num text-[12px] font-semibold">Page {cmpPage} / {cmpMaxPages}</span>
                  <button type="button" className="dp-btn-secondary !min-h-[30px] !px-2" disabled={cmpPage >= cmpMaxPages || busy} onClick={() => stepComparePage(cmpPage + 1)}><ChevronRight size={14} /></button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 drafting-canvas p-4 rounded-xl border" style={{ borderColor: 'var(--dp-border)' }}>
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-mono-num font-semibold" style={{ color: 'var(--dp-muted)' }}>Original (v1)</span>
                  {v1Img ? <img src={v1Img} alt="v1" className="bg-white rounded-sm shadow border" /> : <div className="p-8 text-center text-[12px]" style={{ color: 'var(--dp-muted)' }}>No page {cmpPage}</div>}
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-mono-num font-semibold" style={{ color: 'var(--dp-muted)' }}>Revised (v2)</span>
                  {v2Img ? <img src={v2Img} alt="v2" className="bg-white rounded-sm shadow border" /> : <div className="p-8 text-center text-[12px]" style={{ color: 'var(--dp-muted)' }}>No page {cmpPage}</div>}
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-mono-num font-semibold text-rose-600">Changes Highlighted (Red)</span>
                  {diffImg ? <img src={diffImg} alt="diff" className="bg-white rounded-sm shadow border" /> : <div className="p-8 text-center text-[12px]" style={{ color: 'var(--dp-muted)' }}>Page count mismatch</div>}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. METADATA SCRUBBER */}
      {tab === 'metadata' && (
        <div className="grid grid-cols-1 xl:grid-cols-[380px_1fr] gap-5">
          <div className="dp-card p-5 flex flex-col gap-4 h-fit">
            <DropZone accept="application/pdf" compact label={metaFile ? metaFile.name : 'Drop PDF to inspect hidden metadata'} sublabel="Exposes Author, Creator, Producer & SHA-256 hash" onFiles={loadMetaFile} />
            {metaHash && (
              <div className="rounded-lg p-3 border text-[11px] font-mono-num break-all" style={{ borderColor: 'var(--dp-border)', background: 'var(--dp-surface-2)' }}>
                <div className="dp-label !mb-1">SHA-256 Integrity Fingerprint</div>
                {metaHash}
              </div>
            )}
            <button type="button" className="dp-btn-primary w-full" disabled={!metaBuf || busy} onClick={scrubMetadata}>
              <Download size={14} /> Strip All Metadata &amp; Download
            </button>
          </div>
          <div className="dp-card p-5">
            <h3 className="text-[14px] font-bold mb-3">Detected Hidden Fields</h3>
            {metaInfo.length === 0 ? (
              <p className="text-[12.5px]" style={{ color: 'var(--dp-muted)' }}>Upload a PDF to reveal hidden author, software, and document properties before sharing publicly.</p>
            ) : (
              <div className="divide-y" style={{ borderColor: 'var(--dp-border)' }}>
                {metaInfo.map((row) => (
                  <div key={row.key} className="py-2.5 flex justify-between gap-4 text-[13px]">
                    <span className="font-semibold" style={{ color: 'var(--dp-muted)' }}>{row.key}</span>
                    <span className="font-mono-num text-right">{row.value}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. BULK CERTIFICATES */}
      {tab === 'certs' && (
        <div className="grid grid-cols-1 xl:grid-cols-[440px_1fr] gap-5">
          <div className="dp-card p-5 flex flex-col gap-3.5 h-fit">
            <div><label className="dp-label">Event / Organization</label><input className="dp-input" value={certOrg} onChange={(e) => setCertOrg(e.target.value)} /></div>
            <div><label className="dp-label">Heading</label><input className="dp-input" value={certHeading} onChange={(e) => setCertHeading(e.target.value)} /></div>
            <div><label className="dp-label">Subtitle</label><input className="dp-input" value={certSubtitle} onChange={(e) => setCertSubtitle(e.target.value)} /></div>
            <div><label className="dp-label">Signatory Title</label><input className="dp-input" value={certSignatory} onChange={(e) => setCertSignatory(e.target.value)} /></div>
            <div>
              <label className="dp-label">Recipients CSV (Name, Award/Track, Date)</label>
              <textarea rows={6} className="dp-input font-mono-num text-[11.5px]" value={certCsv} onChange={(e) => setCertCsv(e.target.value)} />
            </div>
            <button type="button" className="dp-btn-primary w-full" disabled={busy} onClick={generateCertZip}>
              <FileArchive size={14} /> {busy ? 'Generating ZIP…' : 'Generate All Certificates (ZIP)'}
            </button>
          </div>
          <div className="dp-card p-6 drafting-canvas flex items-center justify-center">
            <div className="bg-white text-slate-900 shadow-2xl p-8 w-full max-w-xl aspect-[297/210] border-4 border-[#1c3366] outline-1 outline-[#c2972e] -outline-offset-8 flex flex-col justify-between text-center">
              <div className="text-[10px] font-bold tracking-[0.18em] text-[#a57e1f]">{certOrg.toUpperCase()}</div>
              <div>
                <div className="text-[22px] font-serif font-bold text-[#17264d]">{certHeading}</div>
                <div className="text-[12px] italic text-slate-500 mt-2">{certSubtitle}</div>
                <div className="text-[30px] font-serif font-bold text-slate-900 mt-3 border-b border-[#c2972e] pb-1 mx-10">
                  {certCsv.split('\n')[0]?.split(',')[0]?.trim() || 'Participant Name'}
                </div>
                <div className="text-[12px] text-slate-600 mt-2">
                  {certCsv.split('\n')[0]?.split(',')[1]?.trim() || 'Achievement'}
                </div>
              </div>
              <div className="flex justify-between text-[10px] px-4">
                <span className="text-slate-500">Issued {certCsv.split('\n')[0]?.split(',')[2]?.trim() || readableDate()}</span>
                <span className="border-t border-slate-400 pt-1 px-4 font-bold text-[#1c3366]">{certSignatory}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. GST TAX INVOICE */}
      {tab === 'invoice' && (
        <div className="grid grid-cols-1 xl:grid-cols-[1.2fr_0.8fr] gap-5">
          <div className="dp-card p-5 flex flex-col gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div><label className="dp-label">Invoice #</label><input className="dp-input font-mono-num" value={invNo} onChange={(e) => setInvNo(e.target.value)} /></div>
              <div>
                <label className="dp-label">GST Mode</label>
                <select className="dp-input" value={taxMode} onChange={(e) => setTaxMode(e.target.value as 'intra' | 'inter' | 'none')}>
                  <option value="intra">CGST + SGST (Intra-state)</option>
                  <option value="inter">IGST (Inter-state)</option>
                  <option value="none">No GST</option>
                </select>
              </div>
              <div>
                <label className="dp-label">GST %</label>
                <input type="number" className="dp-input font-mono-num" value={gstRate} disabled={taxMode === 'none'} onChange={(e) => setGstRate(Number(e.target.value) || 0)} />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div><label className="dp-label">From (Business / Name)</label><textarea rows={3} className="dp-input text-[12px]" value={invFrom} onChange={(e) => setInvFrom(e.target.value)} /></div>
              <div><label className="dp-label">Bill To (Client)</label><textarea rows={3} className="dp-input text-[12px]" value={invTo} onChange={(e) => setInvTo(e.target.value)} /></div>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex justify-between items-center">
                <label className="dp-label !mb-0">Line Items</label>
                <button type="button" className="dp-btn-secondary !min-h-[30px] text-[11.5px]" onClick={() => setItems((p) => [...p, { desc: '', qty: 1, rate: 0 }])}>
                  <Plus size={13} /> Add Item
                </button>
              </div>
              {items.map((it, idx) => (
                <div key={idx} className="grid grid-cols-[1fr_72px_108px_36px] gap-2 items-center">
                  <input className="dp-input text-[12.5px]" placeholder="Service / description" value={it.desc} onChange={(e) => setItems((p) => p.map((x, i) => (i === idx ? { ...x, desc: e.target.value } : x)))} />
                  <input type="number" className="dp-input font-mono-num text-[12.5px]" value={it.qty} onChange={(e) => setItems((p) => p.map((x, i) => (i === idx ? { ...x, qty: Number(e.target.value) || 0 } : x)))} />
                  <input type="number" className="dp-input font-mono-num text-[12.5px]" value={it.rate} onChange={(e) => setItems((p) => p.map((x, i) => (i === idx ? { ...x, rate: Number(e.target.value) || 0 } : x)))} />
                  <button type="button" className="dp-btn-secondary !min-h-[36px] !px-0 text-rose-600" onClick={() => setItems((p) => p.filter((_, i) => i !== idx))}><Trash2 size={14} /></button>
                </div>
              ))}
            </div>

            <div><label className="dp-label">Payment / UPI Notes</label><input className="dp-input text-[12.5px]" value={invNotes} onChange={(e) => setInvNotes(e.target.value)} /></div>
          </div>

          <div className="dp-card p-5 flex flex-col justify-between gap-4 h-fit">
            <div className="flex flex-col gap-2.5 text-[13px]">
              <h3 className="text-[14px] font-bold">Invoice Summary</h3>
              <div className="flex justify-between"><span>Subtotal</span><span className="font-mono-num">₹{subtotal.toLocaleString('en-IN')}</span></div>
              {taxMode === 'intra' && (
                <>
                  <div className="flex justify-between" style={{ color: 'var(--dp-muted)' }}><span>CGST ({gstRate / 2}%)</span><span className="font-mono-num">₹{(taxAmt / 2).toLocaleString('en-IN')}</span></div>
                  <div className="flex justify-between" style={{ color: 'var(--dp-muted)' }}><span>SGST ({gstRate / 2}%)</span><span className="font-mono-num">₹{(taxAmt / 2).toLocaleString('en-IN')}</span></div>
                </>
              )}
              {taxMode === 'inter' && (
                <div className="flex justify-between" style={{ color: 'var(--dp-muted)' }}><span>IGST ({gstRate}%)</span><span className="font-mono-num">₹{taxAmt.toLocaleString('en-IN')}</span></div>
              )}
              <div className="pt-3 border-t flex justify-between text-[16px] font-extrabold" style={{ borderColor: 'var(--dp-border)' }}>
                <span>Total Due</span>
                <span className="font-mono-num">₹{Math.round(grandTotal).toLocaleString('en-IN')}</span>
              </div>
            </div>
            <button type="button" className="dp-btn-primary w-full" disabled={busy} onClick={downloadInvoicePdf}>
              <Download size={15} /> Download GST Invoice PDF
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
