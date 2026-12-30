import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { buildPaperTemplatePdf } from '../utils/pdfEngine';
import { downloadBytes, safeSlug } from '../utils/format';

interface PaperStudioProps {
  onNotify: (msg: string, tone?: 'ok' | 'info' | 'err') => void;
}

const TEMPLATES = [
  { id: 'ruled' as const, name: 'Ruled Notebook', desc: 'Classic horizontal lines + red margin' },
  { id: 'graph' as const, name: 'Graph / Grid Paper', desc: 'Engineering & maths precision grid' },
  { id: 'dot' as const, name: 'Dot Grid Journal', desc: 'Bullet journaling & clean sketching' },
  { id: 'cornell' as const, name: 'Cornell Study Notes', desc: 'Cues, Notes & Summary sections' },
  { id: 'planner' as const, name: 'Weekly Planner', desc: 'Mon–Sun blocks + Top Priorities' },
];

export const PaperStudio: React.FC<PaperStudioProps> = ({ onNotify }) => {
  const [template, setTemplate] = useState<'ruled' | 'graph' | 'dot' | 'cornell' | 'planner'>('cornell');
  const [spacingMm, setSpacingMm] = useState<number>(7);
  const [lineColor, setLineColor] = useState<'slate' | 'blue' | 'sepia'>('slate');
  const [title, setTitle] = useState<string>('Study Notes');
  const [busy, setBusy] = useState<boolean>(false);

  const exportPdf = async () => {
    setBusy(true);
    try {
      const bytes = await buildPaperTemplatePdf({ template, spacingMm, lineColor, title });
      downloadBytes(bytes, `${safeSlug(title || template)}_A4_${template}.pdf`);
      onNotify(`Downloaded crisp vector A4 ${template} PDF!`, 'ok');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[380px_1fr] gap-5 dp-enter">
      <div className="dp-card p-5 flex flex-col gap-4 h-fit">
        <div className="flex flex-col gap-2">
          <label className="dp-label">Template Type</label>
          {TEMPLATES.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTemplate(t.id)}
              className="rounded-xl p-3 border text-left cursor-pointer transition-all"
              style={{
                borderColor: template === t.id ? 'var(--dp-primary)' : 'var(--dp-border)',
                background: template === t.id ? 'var(--dp-primary-soft)' : 'var(--dp-surface)',
              }}
            >
              <div className="text-[13px] font-bold" style={{ color: template === t.id ? 'var(--dp-primary)' : 'var(--dp-ink)' }}>{t.name}</div>
              <div className="text-[11.5px]" style={{ color: 'var(--dp-muted)' }}>{t.desc}</div>
            </button>
          ))}
        </div>

        <div>
          <label className="dp-label">Header Title</label>
          <input className="dp-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. DSA Revision Notes" />
        </div>

        {template !== 'planner' && (
          <div>
            <div className="flex justify-between text-[11.5px] font-semibold mb-1">
              <span>Line / Grid Spacing</span>
              <span className="font-mono-num">{spacingMm} mm</span>
            </div>
            <input type="range" min={4} max={12} value={spacingMm} onChange={(e) => setSpacingMm(Number(e.target.value))} className="dp-range" />
          </div>
        )}

        <div>
          <label className="dp-label">Ink Tone</label>
          <div className="grid grid-cols-3 gap-2">
            {(['slate', 'blue', 'sepia'] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setLineColor(c)}
                className="rounded-lg py-1.5 text-[12px] font-semibold border cursor-pointer capitalize"
                style={{
                  background: lineColor === c ? 'var(--dp-primary)' : 'var(--dp-surface)',
                  color: lineColor === c ? '#fff' : 'var(--dp-ink-soft)',
                  borderColor: lineColor === c ? 'var(--dp-primary)' : 'var(--dp-border-strong)',
                }}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        <button type="button" className="dp-btn-primary w-full" onClick={exportPdf} disabled={busy}>
          <Download size={15} /> {busy ? 'Rendering PDF…' : 'Download Print-Ready A4 PDF'}
        </button>
      </div>

      {/* Live Visual Sheet Preview */}
      <div className="dp-card p-5 flex items-center justify-center drafting-canvas">
        <div
          className="bg-white shadow-2xl rounded-sm p-6 flex flex-col gap-3"
          style={{ width: '380px', aspectRatio: '210 / 297', color: lineColor === 'sepia' ? '#7a5832' : lineColor === 'blue' ? '#1e40af' : '#334155' }}
        >
          <div className="flex justify-between items-end pb-1.5 border-b border-current/40 text-[10px]">
            <strong className="text-[12px]">{title || 'Notebook'}</strong>
            <span className="opacity-65">Date: ___/___/20__</span>
          </div>

          {template === 'ruled' && (
            <div className="flex-1 relative" style={{ backgroundImage: `repeating-linear-gradient(to bottom, transparent, transparent ${spacingMm * 2.2}px, rgba(148,163,184,0.45) ${spacingMm * 2.2}px, rgba(148,163,184,0.45) ${spacingMm * 2.2 + 1}px)` }}>
              <div className="absolute top-0 bottom-0 left-7 border-l border-rose-300" />
            </div>
          )}
          {template === 'graph' && (
            <div className="flex-1" style={{ backgroundImage: `linear-gradient(rgba(148,163,184,0.35) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.35) 1px, transparent 1px)`, backgroundSize: `${spacingMm * 2.2}px ${spacingMm * 2.2}px` }} />
          )}
          {template === 'dot' && (
            <div className="flex-1" style={{ backgroundImage: 'radial-gradient(rgba(100,116,139,0.5) 1.2px, transparent 1.2px)', backgroundSize: `${spacingMm * 2.4}px ${spacingMm * 2.4}px` }} />
          )}
          {template === 'cornell' && (
            <div className="flex-1 flex flex-col">
              <div className="flex-1 flex border-b border-current/40">
                <div className="w-[30%] border-r border-current/40 pr-2 text-[7.5px] font-bold tracking-wider opacity-70">CUES</div>
                <div className="flex-1 pl-2 text-[7.5px] font-bold tracking-wider opacity-70" style={{ backgroundImage: `repeating-linear-gradient(to bottom, transparent, transparent ${spacingMm * 2.2}px, rgba(148,163,184,0.35) ${spacingMm * 2.2}px, rgba(148,163,184,0.35) ${spacingMm * 2.2 + 1}px)` }}>NOTES</div>
              </div>
              <div className="h-[18%] pt-1.5 text-[7.5px] font-bold tracking-wider opacity-70">SUMMARY</div>
            </div>
          )}
          {template === 'planner' && (
            <div className="flex-1 grid grid-cols-2 grid-rows-4 gap-2">
              {['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN', 'TOP PRIORITIES'].map((d) => (
                <div key={d} className="border border-current/35 rounded-sm overflow-hidden flex flex-col">
                  <div className="text-[7px] font-bold px-1.5 py-0.5 bg-slate-100">{d}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
