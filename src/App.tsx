import React, { useEffect, useState } from 'react';
import {
  Briefcase,
  ChevronRight,
  CreditCard,
  Eraser,
  FileText,
  Grid2X2,
  Home,
  Lock,
  Menu,
  Moon,
  NotebookPen,
  Search,
  Sparkles,
  Sun,
  Trash2,
  UserSquare2,
  Wrench,
  X,
} from 'lucide-react';
import { StudioId, STUDIOS, StudioMeta } from './data/presets';
import { DropZone } from './components/DropZone';
import { PortalStudio } from './studios/PortalStudio';
import { IdCardStudio } from './studios/IdCardStudio';
import { SheetsStudio } from './studios/SheetsStudio';
import { PdfWorkbenchStudio } from './studios/PdfWorkbenchStudio';
import { RedactSignStudio } from './studios/RedactSignStudio';
import { ScanConvertStudio } from './studios/ScanConvertStudio';
import { PaperStudio } from './studios/PaperStudio';
import { UtilitiesStudio } from './studios/UtilitiesStudio';
import { ProToolsStudio } from './studios/ProToolsStudio';
import { loadVault, wipeVault } from './utils/vault';

const ICON_MAP: Record<StudioId, React.ReactNode> = {
  home: <Home size={14} />,
  portal: <UserSquare2 size={14} />,
  'id-card': <CreditCard size={14} />,
  sheets: <Grid2X2 size={14} />,
  pdf: <FileText size={14} />,
  redact: <Eraser size={14} />,
  scan: <Sparkles size={14} />,
  paper: <NotebookPen size={14} />,
  utilities: <Wrench size={14} />,
  pro: <Briefcase size={14} />,
};

interface StudioGroup {
  label: string;
  ids: StudioId[];
}

const STUDIO_GROUPS: StudioGroup[] = [
  { label: 'Identity & Print', ids: ['portal', 'id-card', 'sheets'] },
  { label: 'PDF Engine', ids: ['pdf', 'redact', 'utilities'] },
  { label: 'Convert & Office', ids: ['scan', 'paper', 'pro'] },
];

const ORDERED_STUDIO_IDS: StudioId[] = STUDIO_GROUPS.flatMap((g) => g.ids);

const SHORT_SPEC: Record<string, string> = {
  portal: '20–300 KB',
  'id-card': '85.6×54 mm',
  sheets: '4–16 Up',
  pdf: 'Merge / N-Up',
  redact: 'Raster Wipe',
  scan: 'Batch ZIP',
  paper: 'Vector A4',
  utilities: 'KB / QR / #',
  pro: 'Diff / GST',
};

const QUICK_TASKS: { label: string; meta: string; studio: StudioId }[] = [
  { label: 'SSC / UPSC exact-KB photo', meta: '20–50 KB', studio: 'portal' },
  { label: 'Aadhaar front & back A4', meta: 'ISO card', studio: 'id-card' },
  { label: 'Watermark confidential PDF', meta: 'Live preview', studio: 'id-card' },
  { label: 'Permanent black-box redact', meta: 'Flattened', studio: 'redact' },
  { label: 'Visual PDF diff & compare', meta: 'SHA-256', studio: 'pro' },
  { label: 'GST tax invoice builder', meta: 'CGST/IGST', studio: 'pro' },
];

const getStudio = (id: StudioId): StudioMeta | undefined => STUDIOS.find((s) => s.id === id);

export default function App() {
  const [active, setActive] = useState<StudioId>('home');
  const [dark, setDark] = useState<boolean>(() => localStorage.getItem('dp_theme') === 'dark');
  const [mobileNav, setMobileNav] = useState<boolean>(false);
  const [cmdOpen, setCmdOpen] = useState<boolean>(false);
  const [cmdQuery, setCmdQuery] = useState<string>('');
  const [routedFile, setRoutedFile] = useState<File | null>(null);
  const [toast, setToast] = useState<{ msg: string; tone: 'ok' | 'info' | 'err' } | null>(null);
  const [vaultVersion, setVaultVersion] = useState<number>(0);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    localStorage.setItem('dp_theme', dark ? 'dark' : 'light');
  }, [dark]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((o) => !o);
        setCmdQuery('');
        return;
      }
      if (e.key === 'Escape') {
        setCmdOpen(false);
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (active === 'home' && !cmdOpen && !e.metaKey && !e.ctrlKey && !e.altKey && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
        const idx = parseInt(e.key, 10);
        const targetId = ORDERED_STUDIO_IDS[idx - 1];
        if (idx >= 1 && idx <= 9 && targetId) {
          setActive(targetId);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, cmdOpen]);

  const notify = (msg: string, tone: 'ok' | 'info' | 'err' = 'info') => {
    setToast({ msg, tone });
    setVaultVersion((v) => v + 1);
    setTimeout(() => setToast((t) => (t?.msg === msg ? null : t)), 3000);
  };

  const navigate = (id: StudioId) => {
    setActive(id);
    setMobileNav(false);
    setCmdOpen(false);
  };

  const handleSmartDrop = (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setRoutedFile(f);
    if (f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')) {
      setActive('pdf');
      notify(`Loaded ${f.name} into PDF Workbench`, 'ok');
    } else {
      setActive('portal');
      notify(`Loaded ${f.name} into Photo & Signature`, 'ok');
    }
  };

  const handlePrivacyWipe = () => {
    if (window.confirm('Clear all locally saved vault presets (photo, signature, watermark)?')) {
      wipeVault();
      setRoutedFile(null);
      setVaultVersion((v) => v + 1);
      notify('Local vault wiped.', 'ok');
    }
  };

  const vault = (() => {
    void vaultVersion;
    return loadVault();
  })();

  const currentMeta = getStudio(active);
  const currentGroup = STUDIO_GROUPS.find((g) => g.ids.includes(active));

  const cmdMatches = STUDIOS.filter(
    (s) =>
      !cmdQuery.trim() ||
      s.title.toLowerCase().includes(cmdQuery.toLowerCase()) ||
      s.tagline.toLowerCase().includes(cmdQuery.toLowerCase())
  );

  return (
    <div className="min-h-screen flex" style={{ background: 'var(--dp-bg)', color: 'var(--dp-ink)' }}>
      {mobileNav && (
        <div className="fixed inset-0 z-40 bg-black/40 backdrop-blur-xs lg:hidden" onClick={() => setMobileNav(false)} />
      )}

      {/* Unified Slim Neutral Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 h-screen w-[238px] shrink-0 z-50 border-r flex flex-col transition-transform lg:translate-x-0 ${
          mobileNav ? 'translate-x-0' : '-translate-x-full'
        }`}
        style={{ background: 'var(--dp-rail-bg)', borderColor: 'var(--dp-border)' }}
      >
        {/* Brand Header */}
        <div className="h-[52px] px-3.5 flex items-center justify-between border-b" style={{ borderColor: 'var(--dp-border)' }}>
          <button type="button" onClick={() => navigate('home')} className="flex items-center gap-2 cursor-pointer">
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="Paperbench" className="w-6 h-6 rounded-md" />
            <span className="text-[13.5px] font-semibold tracking-tight" style={{ color: 'var(--dp-ink)' }}>
              Paperbench
            </span>
            <span
              className="text-[10px] font-mono-num px-1.5 py-0.5 rounded border"
              style={{ borderColor: 'var(--dp-border-strong)', color: 'var(--dp-muted)', background: 'var(--dp-surface)' }}
            >
              Local
            </span>
          </button>
          <button type="button" className="lg:hidden p-1 cursor-pointer" style={{ color: 'var(--dp-muted)' }} onClick={() => setMobileNav(false)}>
            <X size={15} />
          </button>
        </div>

        {/* Sidebar Quick Search */}
        <div className="px-2.5 pt-2.5 pb-1">
          <button
            type="button"
            onClick={() => { setCmdOpen(true); setCmdQuery(''); }}
            className="w-full h-8 px-2.5 rounded-md border flex items-center gap-2 text-[12px] cursor-pointer transition-colors"
            style={{
              background: 'var(--dp-surface)',
              borderColor: 'var(--dp-border)',
              color: 'var(--dp-muted)',
            }}
          >
            <Search size={12.5} />
            <span className="flex-1 text-left">Search tools…</span>
            <span className="dp-kbd">⌘K</span>
          </button>
        </div>

        {/* Categorized Navigation */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-2 flex flex-col gap-3">
          <div>
            <button
              type="button"
              onClick={() => navigate('home')}
              className="w-full h-8 px-2 rounded-md flex items-center gap-2 text-[12.5px] cursor-pointer transition-colors"
              style={{
                background: active === 'home' ? 'var(--dp-surface)' : 'transparent',
                color: active === 'home' ? 'var(--dp-ink)' : 'var(--dp-ink-soft)',
                fontWeight: active === 'home' ? 600 : 500,
                boxShadow: active === 'home' ? '0 1px 2px rgba(15,23,42,0.06)' : undefined,
                border: active === 'home' ? '1px solid var(--dp-border)' : '1px solid transparent',
              }}
            >
              <span style={{ color: active === 'home' ? 'var(--dp-accent)' : 'var(--dp-muted)' }}>
                <Home size={14} />
              </span>
              <span>Overview</span>
            </button>
          </div>

          {STUDIO_GROUPS.map((group) => (
            <div key={group.label} className="flex flex-col gap-0.5">
              <div className="px-2 pb-1 text-[10.5px] font-semibold tracking-tight" style={{ color: 'var(--dp-muted)' }}>
                {group.label}
              </div>
              {group.ids.map((id) => {
                const s = getStudio(id);
                if (!s) return null;
                const isActive = active === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => navigate(s.id)}
                    className="w-full h-8 px-2 rounded-md flex items-center gap-2 text-[12.5px] cursor-pointer transition-colors text-left"
                    style={{
                      background: isActive ? 'var(--dp-surface)' : 'transparent',
                      color: isActive ? 'var(--dp-ink)' : 'var(--dp-ink-soft)',
                      fontWeight: isActive ? 600 : 500,
                      boxShadow: isActive ? '0 1px 2px rgba(15,23,42,0.06)' : undefined,
                      border: isActive ? '1px solid var(--dp-border)' : '1px solid transparent',
                    }}
                  >
                    <span style={{ color: isActive ? 'var(--dp-accent)' : 'var(--dp-muted)' }}>{ICON_MAP[s.id]}</span>
                    <span className="truncate flex-1">{s.shortTitle}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Bottom Status & Wipe */}
        <div className="p-2.5 border-t flex flex-col gap-1.5" style={{ borderColor: 'var(--dp-border)' }}>
          <div
            className="rounded-md px-2.5 py-2 border flex items-center justify-between text-[11px]"
            style={{ background: 'var(--dp-surface)', borderColor: 'var(--dp-border)' }}
          >
            <span className="flex items-center gap-1.5 font-medium" style={{ color: 'var(--dp-ink-soft)' }}>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              Zero-upload
            </span>
            <span className="font-mono-num" style={{ color: 'var(--dp-muted)' }}>0 B sent</span>
          </div>
          <button
            type="button"
            onClick={handlePrivacyWipe}
            className="w-full h-7 rounded-md text-[11.5px] font-medium flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[var(--dp-surface)] transition-colors"
            style={{ color: 'var(--dp-muted)' }}
          >
            <Trash2 size={11.5} /> Clear vault
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Crisp 52px App Bar */}
        <header
          className="sticky top-0 z-30 h-[52px] px-4 sm:px-6 border-b flex items-center justify-between gap-3"
          style={{ background: 'var(--dp-surface)', borderColor: 'var(--dp-border)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="lg:hidden">
              <button type="button" className="dp-btn-secondary !min-h-[32px] !px-2" onClick={() => setMobileNav(true)}>
                <Menu size={15} />
              </button>
            </div>
            <div className="flex items-center gap-1.5 text-[12.5px] truncate">
              <button
                type="button"
                onClick={() => navigate('home')}
                className="cursor-pointer hover:underline font-medium"
                style={{ color: currentMeta ? 'var(--dp-muted)' : 'var(--dp-ink)' }}
              >
                Overview
              </button>
              {currentMeta && (
                <>
                  {currentGroup && (
                    <>
                      <ChevronRight size={13} style={{ color: 'var(--dp-muted)' }} className="shrink-0 hidden sm:inline" />
                      <span className="hidden sm:inline" style={{ color: 'var(--dp-muted)' }}>{currentGroup.label}</span>
                    </>
                  )}
                  <ChevronRight size={13} style={{ color: 'var(--dp-muted)' }} className="shrink-0" />
                  <span className="font-semibold truncate" style={{ color: 'var(--dp-ink)' }}>
                    {currentMeta.title}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className="hidden md:inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-mono-num"
              style={{ color: 'var(--dp-muted)' }}
            >
              <Lock size={11} className="text-emerald-600" />
              Client-side only
            </span>
            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              className="h-8 w-8 rounded-md border flex items-center justify-center cursor-pointer transition-colors hover:bg-[var(--dp-surface-2)]"
              style={{ borderColor: 'var(--dp-border)', color: 'var(--dp-ink-soft)' }}
              title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {dark ? <Sun size={14} /> : <Moon size={14} />}
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 py-4 max-w-[1260px] w-full mx-auto">
          {active === 'home' && (
            <div className="flex flex-col gap-3.5 dp-enter">
              {/* Compact Operational Heading */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-[19px] font-semibold tracking-tight" style={{ color: 'var(--dp-ink)' }}>
                    Document &amp; Print Utilities
                  </h1>
                  <p className="text-[12px] mt-0.5" style={{ color: 'var(--dp-muted)' }}>
                    Select a module or drop a file to route automatically. Press <span className="font-mono-num font-medium">1–9</span> to launch directly.
                  </p>
                </div>
                <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-mono-num" style={{ color: 'var(--dp-muted)' }}>
                  9 modules · offline ready
                </span>
              </div>

              {/* Asymmetric Operational Split: Grouped Tool Directory + Live Inspector Rail */}
              <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_312px] gap-4 items-start">
                {/* Left Column: Intake + Grouped Dense Directory */}
                <div className="flex flex-col gap-3 min-w-0">
                  <DropZone
                    accept="image/*,application/pdf"
                    compact
                    label="Drop PDF or image to open in the right module"
                    sublabel="Auto-routes PDF → Workbench · Image → Photo & Signature"
                    onFiles={handleSmartDrop}
                  />

                  <div className="flex flex-col gap-3">
                    {STUDIO_GROUPS.map((group) => (
                      <section key={group.label} className="dp-card overflow-hidden">
                        <div
                          className="px-4 py-1.5 border-b flex items-center justify-between"
                          style={{ background: 'var(--dp-surface-2)', borderColor: 'var(--dp-border)' }}
                        >
                          <h2 className="text-[10.5px] font-semibold uppercase tracking-[0.06em]" style={{ color: 'var(--dp-muted)' }}>
                            {group.label}
                          </h2>
                          <span className="text-[10.5px] font-mono-num" style={{ color: 'var(--dp-muted)' }}>
                            {group.ids.length} modules
                          </span>
                        </div>

                        <div>
                          {group.ids.map((id, rowIdx) => {
                            const s = getStudio(id);
                            if (!s) return null;
                            const num = ORDERED_STUDIO_IDS.indexOf(s.id) + 1;
                            return (
                              <button
                                key={s.id}
                                type="button"
                                onClick={() => navigate(s.id)}
                                className={`dp-row-link w-full px-4 py-2.5 flex items-center gap-3 text-left cursor-pointer group ${rowIdx > 0 ? 'border-t' : ''}`}
                                style={{ borderColor: 'var(--dp-border)' }}
                              >
                                <div
                                  className="w-8 h-8 rounded-md border flex items-center justify-center shrink-0 transition-colors group-hover:border-[var(--dp-accent)]"
                                  style={{
                                    borderColor: 'var(--dp-border)',
                                    background: 'var(--dp-surface)',
                                    color: 'var(--dp-ink-soft)',
                                  }}
                                >
                                  {ICON_MAP[s.id]}
                                </div>

                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2">
                                    <span className="text-[13px] font-semibold truncate" style={{ color: 'var(--dp-ink)' }}>
                                      {s.title}
                                    </span>
                                  </div>
                                  <p className="text-[11.5px] truncate mt-0.5" style={{ color: 'var(--dp-muted)' }}>
                                    {s.tagline}
                                  </p>
                                </div>

                                <span
                                  className="hidden sm:inline-flex font-mono-num text-[10.5px] px-2 py-0.5 rounded border shrink-0 whitespace-nowrap"
                                  style={{
                                    borderColor: 'var(--dp-border)',
                                    background: 'var(--dp-surface-2)',
                                    color: 'var(--dp-ink-soft)',
                                  }}
                                >
                                  {SHORT_SPEC[s.id]}
                                </span>

                                <span className="dp-kbd hidden md:inline-flex shrink-0">{num}</span>

                                <ChevronRight
                                  size={14}
                                  className="shrink-0 transition-transform group-hover:translate-x-0.5"
                                  style={{ color: 'var(--dp-muted)' }}
                                />
                              </button>
                            );
                          })}
                        </div>
                      </section>
                    ))}
                  </div>
                </div>

                {/* Right Column: Live Vault Inspector + Quick Actions + Engine Info */}
                <aside className="flex flex-col gap-4 min-w-0">
                  {/* Live Local Vault */}
                  <section className="dp-card overflow-hidden">
                    <div
                      className="px-3.5 py-2 border-b flex items-center justify-between"
                      style={{ background: 'var(--dp-surface-2)', borderColor: 'var(--dp-border)' }}
                    >
                      <span className="text-[11px] font-semibold uppercase tracking-[0.06em]" style={{ color: 'var(--dp-muted)' }}>
                        Local Vault
                      </span>
                      <button
                        type="button"
                        onClick={() => navigate('portal')}
                        className="text-[11px] font-medium cursor-pointer hover:underline"
                        style={{ color: 'var(--dp-accent)' }}
                      >
                        Manage
                      </button>
                    </div>
                    <div className="p-3.5 grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => navigate('portal')}
                        className="rounded-md border p-2 text-left cursor-pointer hover:border-[var(--dp-border-strong)] transition-colors flex flex-col gap-1.5"
                        style={{ borderColor: 'var(--dp-border)', background: 'var(--dp-bg)' }}
                      >
                        <div
                          className="h-16 rounded flex items-center justify-center overflow-hidden border"
                          style={{ borderColor: 'var(--dp-border)', background: 'var(--dp-surface)' }}
                        >
                          {vault.photoDataUrl ? (
                            <img src={vault.photoDataUrl} alt="Saved photo" className="w-full h-full object-cover" />
                          ) : (
                            <UserSquare2 size={18} style={{ color: 'var(--dp-muted)' }} />
                          )}
                        </div>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-medium" style={{ color: 'var(--dp-ink-soft)' }}>Photo</span>
                          <span className="font-mono-num text-[10px]" style={{ color: vault.photoDataUrl ? '#16a34a' : 'var(--dp-muted)' }}>
                            {vault.photoDataUrl ? 'Saved' : 'Empty'}
                          </span>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => navigate('portal')}
                        className="rounded-md border p-2 text-left cursor-pointer hover:border-[var(--dp-border-strong)] transition-colors flex flex-col gap-1.5"
                        style={{ borderColor: 'var(--dp-border)', background: 'var(--dp-bg)' }}
                      >
                        <div
                          className="h-16 rounded flex items-center justify-center overflow-hidden border px-2"
                          style={{ borderColor: 'var(--dp-border)', background: 'var(--dp-surface)' }}
                        >
                          {vault.signatureDataUrl ? (
                            <img src={vault.signatureDataUrl} alt="Saved signature" className="max-w-full max-h-full object-contain" />
                          ) : (
                            <NotebookPen size={18} style={{ color: 'var(--dp-muted)' }} />
                          )}
                        </div>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-medium" style={{ color: 'var(--dp-ink-soft)' }}>Signature</span>
                          <span className="font-mono-num text-[10px]" style={{ color: vault.signatureDataUrl ? '#16a34a' : 'var(--dp-muted)' }}>
                            {vault.signatureDataUrl ? 'Saved' : 'Empty'}
                          </span>
                        </div>
                      </button>
                    </div>
                  </section>

                  {/* Frequent Tasks */}
                  <section className="dp-card overflow-hidden">
                    <div
                      className="px-3.5 py-2 border-b"
                      style={{ background: 'var(--dp-surface-2)', borderColor: 'var(--dp-border)' }}
                    >
                      <span className="text-[11px] font-semibold uppercase tracking-[0.06em]" style={{ color: 'var(--dp-muted)' }}>
                        Quick Tasks
                      </span>
                    </div>
                    <div>
                      {QUICK_TASKS.map((t, idx) => (
                        <button
                          key={t.label}
                          type="button"
                          onClick={() => navigate(t.studio)}
                          className={`dp-row-link w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer ${idx > 0 ? 'border-t' : ''}`}
                          style={{ borderColor: 'var(--dp-border)' }}
                        >
                          <span className="text-[12px] font-medium truncate" style={{ color: 'var(--dp-ink-soft)' }}>
                            {t.label}
                          </span>
                          <span className="font-mono-num text-[10px] shrink-0" style={{ color: 'var(--dp-muted)' }}>
                            {t.meta}
                          </span>
                        </button>
                      ))}
                    </div>
                  </section>

                  {/* Engine Telemetry */}
                  <section className="dp-card p-3.5 flex flex-col gap-2">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.06em]" style={{ color: 'var(--dp-muted)' }}>
                      Runtime
                    </div>
                    <div className="flex items-center justify-between text-[11.5px]">
                      <span style={{ color: 'var(--dp-muted)' }}>Network uploads</span>
                      <span className="font-mono-num font-medium text-emerald-600">0 bytes</span>
                    </div>
                    <div className="flex items-center justify-between text-[11.5px]">
                      <span style={{ color: 'var(--dp-muted)' }}>PDF engine</span>
                      <span className="font-mono-num" style={{ color: 'var(--dp-ink-soft)' }}>pdf-lib · pdf.js</span>
                    </div>
                    <div className="flex items-center justify-between text-[11.5px]">
                      <span style={{ color: 'var(--dp-muted)' }}>Image pipeline</span>
                      <span className="font-mono-num" style={{ color: 'var(--dp-ink-soft)' }}>Canvas 2D</span>
                    </div>
                    <div className="flex items-center justify-between text-[11.5px]">
                      <span style={{ color: 'var(--dp-muted)' }}>Vault storage</span>
                      <span className="font-mono-num" style={{ color: 'var(--dp-ink-soft)' }}>localStorage</span>
                    </div>
                  </section>
                </aside>
              </div>
            </div>
          )}

          {active === 'portal' && <PortalStudio initialFile={routedFile} onNotify={notify} />}
          {active === 'id-card' && <IdCardStudio onNotify={notify} />}
          {active === 'sheets' && <SheetsStudio onNotify={notify} />}
          {active === 'pdf' && <PdfWorkbenchStudio initialFile={routedFile} onNotify={notify} />}
          {active === 'redact' && <RedactSignStudio onNotify={notify} />}
          {active === 'scan' && <ScanConvertStudio onNotify={notify} />}
          {active === 'paper' && <PaperStudio onNotify={notify} />}
          {active === 'utilities' && <UtilitiesStudio onNotify={notify} />}
          {active === 'pro' && <ProToolsStudio onNotify={notify} />}
        </main>
      </div>

      {/* ⌘K Command Palette */}
      {cmdOpen && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-start justify-center pt-20 p-4" onClick={() => setCmdOpen(false)}>
          <div className="dp-card w-full max-w-lg overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="px-3 py-2.5 border-b flex items-center gap-2" style={{ borderColor: 'var(--dp-border)' }}>
              <Search size={14} style={{ color: 'var(--dp-muted)' }} className="shrink-0" />
              <input
                autoFocus
                className="w-full bg-transparent outline-none text-[13px]"
                style={{ color: 'var(--dp-ink)' }}
                placeholder="Jump to module (passport, redact, compare, invoice)…"
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
              />
              <span className="dp-kbd">ESC</span>
            </div>
            <div className="max-h-80 overflow-y-auto p-1.5 flex flex-col gap-0.5">
              {cmdMatches.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => navigate(s.id)}
                  className="dp-row-link w-full px-2.5 py-2 rounded-md flex items-center gap-3 text-left cursor-pointer"
                >
                  <span style={{ color: 'var(--dp-accent)' }}>{ICON_MAP[s.id]}</span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px] font-semibold" style={{ color: 'var(--dp-ink)' }}>{s.title}</div>
                    <div className="text-[11.5px] truncate" style={{ color: 'var(--dp-muted)' }}>{s.tagline}</div>
                  </div>
                  <span className="font-mono-num text-[10px] shrink-0" style={{ color: 'var(--dp-muted)' }}>{SHORT_SPEC[s.id]}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div
          className="fixed bottom-4 right-4 z-50 px-3.5 py-2 rounded-md shadow-lg border text-[12px] font-medium dp-enter"
          style={{
            background: toast.tone === 'err' ? '#991b1b' : toast.tone === 'ok' ? '#166534' : '#0f172a',
            borderColor: toast.tone === 'err' ? '#dc2626' : toast.tone === 'ok' ? '#16a34a' : '#334155',
            color: '#f8fafc',
          }}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}
