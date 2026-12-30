export type StudioId =
  | 'home'
  | 'portal'
  | 'id-card'
  | 'sheets'
  | 'pdf'
  | 'redact'
  | 'scan'
  | 'paper'
  | 'utilities'
  | 'pro';

export interface PortalPreset {
  id: string;
  group: 'Indian Exams' | 'Indian Govt & ID' | 'Global Visas';
  name: string;
  kind: 'photo' | 'signature';
  widthPx: number;
  heightPx: number;
  minKB: number;
  maxKB: number;
  format: 'image/jpeg' | 'image/png';
  bgHint: string;
  notes: string;
  supportsDateStamp?: boolean;
}

export const PORTAL_PRESETS: PortalPreset[] = [
  // Indian Exams — Photos
  { id: 'upsc-photo', group: 'Indian Exams', name: 'UPSC Photo', kind: 'photo', widthPx: 350, heightPx: 350, minKB: 20, maxKB: 300, format: 'image/jpeg', bgHint: 'Plain white background, 75% face coverage', notes: 'Square JPEG, clear front view with optional name & date stamp.', supportsDateStamp: true },
  { id: 'ssc-photo', group: 'Indian Exams', name: 'SSC CGL / CHSL Photo', kind: 'photo', widthPx: 350, heightPx: 450, minKB: 20, maxKB: 50, format: 'image/jpeg', bgHint: 'Light background, no cap/glasses', notes: 'Exact 3.5 × 4.5 cm ratio, strictly 20–50 KB.', supportsDateStamp: true },
  { id: 'gate-photo', group: 'Indian Exams', name: 'GATE Photo', kind: 'photo', widthPx: 480, heightPx: 640, minKB: 5, maxKB: 200, format: 'image/jpeg', bgHint: 'White/light bg, face covers 60–70%', notes: '480×640 px JPEG between 5 KB and 200 KB.', supportsDateStamp: false },
  { id: 'neet-photo', group: 'Indian Exams', name: 'NEET UG Photo', kind: 'photo', widthPx: 413, heightPx: 531, minKB: 10, maxKB: 200, format: 'image/jpeg', bgHint: 'White bg with 80% face & ears visible', notes: 'Passport size with Name + Date of Photo strip recommended.', supportsDateStamp: true },
  { id: 'jee-photo', group: 'Indian Exams', name: 'JEE Main Photo', kind: 'photo', widthPx: 413, heightPx: 531, minKB: 10, maxKB: 200, format: 'image/jpeg', bgHint: 'White background, no mask', notes: '10–200 KB JPEG format, sharp lighting.', supportsDateStamp: true },
  { id: 'ibps-photo', group: 'Indian Exams', name: 'IBPS / SBI PO Photo', kind: 'photo', widthPx: 200, heightPx: 230, minKB: 20, maxKB: 50, format: 'image/jpeg', bgHint: 'Light/white background', notes: 'Preferred 200×230 px, strictly 20–50 KB.', supportsDateStamp: false },

  // Indian Exams — Signatures
  { id: 'ssc-sign', group: 'Indian Exams', name: 'SSC Signature', kind: 'signature', widthPx: 280, heightPx: 120, minKB: 10, maxKB: 20, format: 'image/jpeg', bgHint: 'Dark blue/black ink on white paper', notes: 'Strictly 10–20 KB landscape JPEG.' },
  { id: 'upsc-sign', group: 'Indian Exams', name: 'UPSC Signature', kind: 'signature', widthPx: 350, heightPx: 150, minKB: 20, maxKB: 300, format: 'image/jpeg', bgHint: 'Black ink on clean white paper', notes: '20–300 KB clear sharp ink signature.' },
  { id: 'gate-sign', group: 'Indian Exams', name: 'GATE Signature', kind: 'signature', widthPx: 560, heightPx: 160, minKB: 3, maxKB: 100, format: 'image/jpeg', bgHint: 'Black/dark blue pen, horizontal', notes: '3–100 KB JPEG rectangular strip.' },
  { id: 'ibps-sign', group: 'Indian Exams', name: 'IBPS / SBI Signature', kind: 'signature', widthPx: 140, heightPx: 60, minKB: 10, maxKB: 20, format: 'image/jpeg', bgHint: 'Black ink, not ALL CAPS', notes: 'Exact 140×60 px target, 10–20 KB.' },
  { id: 'neet-sign', group: 'Indian Exams', name: 'NEET / JEE Signature', kind: 'signature', widthPx: 400, heightPx: 150, minKB: 4, maxKB: 30, format: 'image/jpeg', bgHint: 'White paper, crisp ink', notes: 'Strictly 4–30 KB JPEG.' },

  // Indian Govt & ID
  { id: 'pan-photo', group: 'Indian Govt & ID', name: 'PAN Card (NSDL) Photo', kind: 'photo', widthPx: 213, heightPx: 213, minKB: 5, maxKB: 50, format: 'image/jpeg', bgHint: 'White background, 200 DPI', notes: '2.5×3.5 cm / square 213×213 px, max 50 KB.', supportsDateStamp: false },
  { id: 'pan-sign', group: 'Indian Govt & ID', name: 'PAN Card Signature', kind: 'signature', widthPx: 400, heightPx: 200, minKB: 5, maxKB: 50, format: 'image/jpeg', bgHint: 'Dark ink, crisp contrast', notes: 'Max 50 KB JPEG.' },
  { id: 'passport-in', group: 'Indian Govt & ID', name: 'Indian Passport Photo', kind: 'photo', widthPx: 630, heightPx: 810, minKB: 20, maxKB: 200, format: 'image/jpeg', bgHint: 'Pure white bg, neutral expression', notes: '35×45 mm equivalent, high-resolution JPEG.', supportsDateStamp: false },

  // Global Visas
  { id: 'us-visa', group: 'Global Visas', name: 'US Visa / DV (2×2 in)', kind: 'photo', widthPx: 600, heightPx: 600, minKB: 20, maxKB: 240, format: 'image/jpeg', bgHint: 'Pure white bg, NO eyeglasses', notes: 'Square 600×600 px, strictly under 240 KB.', supportsDateStamp: false },
  { id: 'schengen-visa', group: 'Global Visas', name: 'Schengen / UK (35×45 mm)', kind: 'photo', widthPx: 413, heightPx: 531, minKB: 20, maxKB: 200, format: 'image/jpeg', bgHint: 'Plain light grey or white bg', notes: '70–80% face height, 35×45 mm ratio.', supportsDateStamp: false },
];

export const WATERMARK_TEMPLATES = [
  'FOR VERIFICATION ONLY',
  'SELF-ATTESTED',
  'FOR BANK KYC / LOAN ONLY',
  'FOR RENTAL AGREEMENT ONLY',
  'FOR SIM / TELECOM KYC ONLY',
  'FOR COLLEGE ADMISSION ONLY',
  'FOR EMPLOYMENT JOINING ONLY',
];

export const STAMP_PRESETS = [
  'SELF-ATTESTED',
  'VERIFIED COPY',
  'APPROVED',
  'CONFIDENTIAL',
  'PAID',
  'RECEIVED',
];

export interface StudioMeta {
  id: StudioId;
  title: string;
  shortTitle: string;
  tagline: string;
  badge: string;
  accepts: 'image' | 'pdf' | 'both' | 'none';
}

export const STUDIOS: StudioMeta[] = [
  { id: 'portal', title: 'Portal Photo & Signature', shortTitle: 'Photo & Sign', tagline: 'UPSC, SSC, GATE, NEET, PAN & Visa exact-KB framing + ink cleanup', badge: '16 Presets', accepts: 'image' },
  { id: 'id-card', title: 'ID Card & Security Watermark', shortTitle: 'ID Card & Mark', tagline: 'Exact 85.6×54 mm Front+Back A4 sheet & anti-misuse watermarks', badge: 'ISO Card', accepts: 'both' },
  { id: 'sheets', title: 'Passport & QR Label Sheets', shortTitle: 'Photo & QR', tagline: 'Auto-tile 4–16 passport photos & bulk UPI / event QR stickers', badge: 'Print PDF', accepts: 'image' },
  { id: 'pdf', title: 'PDF Workbench & N-Up Booklet', shortTitle: 'PDF & N-Up', tagline: 'Merge, split, reorder, rotate, Images→PDF & ink-saver cheat-sheets', badge: '2–8 / Page', accepts: 'both' },
  { id: 'redact', title: 'Redact & Sign PDF', shortTitle: 'Redact & Sign', tagline: 'Permanent rasterized black-box redaction & stamp/signature placement', badge: 'True Wipe', accepts: 'pdf' },
  { id: 'scan', title: 'Scan Polish & Batch Convert', shortTitle: 'Scan & Convert', tagline: 'Magic B&W document cleanup, exact-KB shrinker & ZIP batch convert', badge: 'Batch ZIP', accepts: 'image' },
  { id: 'paper', title: 'Printable Paper & Planners', shortTitle: 'Paper & Notes', tagline: 'Custom A4 Ruled, Graph, Dot, Cornell Notes & Weekly Planners', badge: 'Vector PDF', accepts: 'none' },
  { id: 'utilities', title: 'Compress, Stamp & Dispatch', shortTitle: 'PDF & Dispatch', tagline: 'Target-KB PDF shrinker, page numbers, UPI/vCard QR & address labels', badge: '4 Tools', accepts: 'both' },
  { id: 'pro', title: 'Pro Office Suite', shortTitle: 'Pro Suite', tagline: 'Pixel-diff PDF compare, metadata scrubber, bulk certificates & GST invoice', badge: 'Paid → Free', accepts: 'pdf' },
];
