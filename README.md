# Paperbench

**Offline, zero-upload Document, Identity, PDF & Print Utility.**  
Everything runs strictly inside your browser using Canvas 2D, `pdf-lib`, `pdf.js`, `JSZip`, and `qrcode` — **0 bytes uploaded**.

**Live Demo:** [https://ihimanshuparihar.github.io/paperbench/](https://ihimanshuparihar.github.io/paperbench/)

---

## Modules (9 Tools)

### Identity & Print
1. **Portal Photo & Signature** — 16 Indian & global exam/visa presets (UPSC, SSC, GATE, NEET, JEE, IBPS, PAN, US/Schengen Visa) plus custom `W × H px`, binary-search exact-KB compression, 80% face-height guide, Name + Date strip, ink cleanup, and Local Vault save/load.
2. **ID Card & Security Watermark** — Exact ISO `85.6 × 54 mm` Front+Back A4 sheet generator (stacked or side-by-side, cut guides, self-attestation line) and PDF watermarking with **live page-by-page preview**, opacity, color, and font-size controls.
3. **Passport & QR Label Sheets** — Auto-tile 4–16 passport photos (`A4` or `4×6"`) and bulk UPI / URL / Wi-Fi QR sticker sheets.

### PDF Engine
4. **PDF Workbench & N-Up Booklet** — Merge, split, reorder, rotate, PDF→JPG ZIP, Images→A4 PDF, and 2/4/6/8-up ink-saver cheat-sheet imposition.
5. **Redact & Sign PDF** — Permanent rasterized black-box redaction (flattens pages to pixels so hidden text cannot be recovered), interactive signature draw pad, and official stamps.
6. **Compress, Stamp & Dispatch** — Target-KB PDF shrinker, page numbers & header/footer stamper, UPI/vCard QR PNG generator, and envelope / 4-up address label PDFs.

### Convert & Office
7. **Scan Polish & Batch Convert** — Magic B&W / Grayscale / Vivid document cleanup with exact-KB export plus ZIP batch image converter & resizer.
8. **Printable Paper & Planners** — Vector A4 Ruled, Graph, Dot Grid, Cornell Notes & Weekly Planner PDFs.
9. **Pro Office Suite** — Visual PDF Compare (SHA-256 + side-by-side + red pixel-diff overlay), metadata inspector & scrubber, CSV-to-ZIP bulk certificate generator, and GST tax invoice builder (CGST+SGST / IGST / INR).

---

## Key Features
- **100% Client-Side Privacy** — no servers, accounts, telemetry, or cloud uploads.
- **Auto-Routing Intake** — drop any PDF or image to open directly in the right module.
- **Local Vault** — stores reusable photo, signature, and watermark text strictly in `localStorage` with one-click wipe.
- **Keyboard First** — `⌘K` / `Ctrl+K` command switcher and `1–9` direct launch keys.
- **Light & Dark Modes** — crisp neutral workspace built for daily utility use.

---

## Tech Stack
- **React 19** + **Vite 6** + **TypeScript 5.8**
- **Tailwind CSS v4**
- **`pdf-lib`** & **`pdfjs-dist`** (ES worker)
- **`qrcode`**, **`jszip`**, **`lucide-react`**

---

## Local Development

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
```

---

## License
MIT © [Himanshu Parihar](https://github.com/iHimanshuParihar)
