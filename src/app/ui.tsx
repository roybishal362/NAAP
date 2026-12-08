import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { FieldKey } from '../lib/vocab.ts';
import type { Measurements } from '../lib/parse.ts';
import { fieldLabel, fmtNum, garmentFields, type Lang } from '../lib/format.ts';
import { RANGES } from '../lib/parse.ts';
import { t } from './i18n.ts';

/** Measurement grid: big numbers, Hindi label + small English, flashes the last-heard value, shows what's still missing. */
export function MeasureGrid({ garment, m, lang, flash, onEdit }: {
  garment?: string; m: Measurements; lang: Lang; flash: Set<string>; onEdit?: (k: FieldKey) => void;
}) {
  const Cell = onEdit ? 'button' : 'div';
  const typical = garmentFields(garment);
  const keys = [...new Set([...typical.filter((k) => k in m), ...(Object.keys(m) as FieldKey[])])];
  const missing = typical.filter((k) => !(k in m));
  return (
    <div>
      <div className="grid grid-cols-2 gap-2">
        {keys.map((k) => {
          const v = m[k]!;
          const [lo, hi] = RANGES[k];
          const odd = v < lo || v > hi;
          return (
            <Cell key={k} onClick={onEdit ? () => onEdit(k) : undefined}
              className={`text-left rounded-xl px-3 py-2 ring-1 transition ${flash.has(k) ? 'bg-amber-100 ring-amber-400 scale-[1.02]' : odd ? 'bg-red-50 ring-red-300' : 'bg-stone-50 ring-stone-200'}`}>
              <div className="text-sm text-stone-600 leading-tight">{fieldLabel(k, lang)} <span className="text-xs text-stone-400">{lang === 'hi' ? fieldLabel(k, 'en') : ''}</span></div>
              <div className="text-3xl font-bold tabular-nums text-stone-900">{fmtNum(v)}<span className="text-base font-normal text-stone-400">"</span></div>
              {odd && <div className="text-xs font-semibold text-red-600">{t('check', lang)}?</div>}
            </Cell>
          );
        })}
      </div>
      {missing.length > 0 && (
        <div className="mt-3">
          <div className="text-sm text-stone-500 mb-1">{t('stillToTake', lang)}</div>
          <div className="flex flex-wrap gap-2">
            {missing.map((k) => (
              <Cell key={k} onClick={onEdit ? () => onEdit(k) : undefined} className="rounded-full border border-dashed border-stone-300 px-3 py-1.5 text-stone-500 text-sm">
                {fieldLabel(k, lang)}
              </Cell>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function Sheet({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} className="edit-dialog" aria-labelledby={titleId} onCancel={(e) => { e.preventDefault(); onClose(); }}
    onClick={(e) => { if (e.target === ref.current) {
      const bounds = ref.current.getBoundingClientRect();
      if (e.clientX < bounds.left || e.clientX > bounds.right || e.clientY < bounds.top || e.clientY > bounds.bottom) onClose();
    } }}>
    <h2 id={titleId} className="mb-3 text-hi-title font-semibold">{title}</h2>{children}
  </dialog>;
}

export function EditSheet({ title, value, onSave, onClose, lang, numeric = true, fractions = numeric, phone = false }: {
  title: string; value?: number | string; onSave: (v: string) => void; onClose: () => void; lang: Lang;
  numeric?: boolean; fractions?: boolean; phone?: boolean;
}) {
  const [v, setV] = useState(value === undefined ? '' : String(value));
  return <Sheet title={title} onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); onSave(v); }}>
    <input aria-label={title} value={v} onChange={(e) => setV(e.target.value)} inputMode={phone ? 'tel' : numeric ? 'decimal' : 'text'}
      autoFocus onFocus={(e) => e.currentTarget.select()}
      className="h-14 w-full rounded-sm border border-ink-3 bg-paper px-4 text-2xl" />
    {fractions && <div className="mt-3 grid grid-cols-4 gap-2">
      {[0, 0.25, 0.5, 0.75].map((f) => <button key={f} type="button" onClick={() => setV(String(Math.floor(parseFloat(v) || 0) + f))}
        className="h-12 rounded-sm bg-paper-2 text-xl font-semibold">{f === 0 ? '·0' : fmtNum(f)}</button>)}
    </div>}
    {/* The tape correction: nudge by a quarter or half inch without retyping (the usual trial change). */}
    {fractions && <div className="mt-2 grid grid-cols-4 gap-2" role="group" aria-label={lang === 'hi' ? 'थोड़ा घटाएँ या बढ़ाएँ' : 'Nudge'}>
      {[-0.5, -0.25, 0.25, 0.5].map((d) => <button key={d} type="button" disabled={!(parseFloat(v) > 0)}
        onClick={() => setV(String(Math.max(0, Math.round(((parseFloat(v) || 0) + d) * 4) / 4)))}
        className="h-12 rounded-sm bg-sheet text-lg font-semibold ring-1 ring-ink-3 disabled:opacity-40">{d < 0 ? '−' : '+'}{fmtNum(Math.abs(d))}</button>)}
    </div>}
    <div className="mt-4 grid grid-cols-2 gap-3">
      <button type="button" onClick={onClose} className="secondary">{t('cancel', lang)}</button>
      <button type="submit" className="primary">{t('done', lang)}</button>
    </div>
  </form></Sheet>;
}


