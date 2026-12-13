// A date picker that shows each coming day's load (orders due / orders the shop finishes in a day), so a delivery or
// trial date is promised with the shop's real workload in view. Any other date can still be typed.
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { readRates } from '../agents/rateCard.ts';
import { db } from '../lib/db.ts';
import { dayLoads, type Level } from '../lib/dayLoad.ts';
import type { Lang } from '../lib/format.ts';
import './dayLoad.css';

const WORD: Record<Level, [string, string]> = { free: ['खाली', 'free'], last: ['एक जगह', '1 slot'], full: ['भरा', 'full'], over: ['बहुत भरा', 'over'] };

export function DayLoadPicker({ lang, value, onPick, skipId, days = 21, label }: {
  lang: Lang; value?: string; onPick: (iso: string | undefined) => void; skipId?: number; days?: number; label?: string;
}) {
  const hi = lang === 'hi', locale = hi ? 'hi-IN' : 'en-IN';
  const orders = useLiveQuery(() => db.orders.where('status').notEqual('delivered').toArray(), []);
  const [start] = useState(() => new Date());
  const loads = useMemo(() => dayLoads(orders ?? [], start, days, readRates(), skipId), [orders, start, days, skipId]);
  const chosen = value ? loads.find(l => l.day === value) : undefined;
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short' });
  const month = new Intl.DateTimeFormat(locale, { month: 'short' });
  const full = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' });
  const say = (l: { count: number; cap: number; level: Level }) => (hi ? `${l.count}/${l.cap} ऑर्डर · ` : `${l.count}/${l.cap} orders · `) + WORD[l.level][hi ? 0 : 1];
  return <div className="dayload">
    {label && <span className="t-label">{label}</span>}
    <div className="dayload-strip" role="listbox" aria-label={label ?? (hi ? 'तारीख चुनें' : 'Pick a date')}>
      {loads.map(l => {
        const d = new Date(l.day + 'T12:00:00');
        return <button key={l.day} type="button" role="option" aria-selected={value === l.day} className={'dayload-day ' + l.level}
          aria-label={full.format(d) + ', ' + say(l)} onClick={() => onPick(value === l.day ? undefined : l.day)}>
          <span className="dl-wd">{weekday.format(d)}</span><b>{d.getDate()}</b><span className="dl-mo">{month.format(d)}</span>
          <span className="dl-bar" aria-hidden="true"><i style={{ width: Math.min(100, Math.round(l.count / l.cap * 100)) + '%' }} /></span>
          <span className="dl-n">{l.count}/{l.cap}</span>{l.season && <span className="dl-season" aria-hidden="true">★</span>}
        </button>;
      })}
    </div>
    <div className="dayload-foot">
      <span aria-live="polite" className={chosen && chosen.level !== 'free' && chosen.level !== 'last' ? 'late-t' : 't-meta'}>
        {chosen ? full.format(new Date(chosen.day + 'T12:00:00')) + ': ' + say(chosen)
          : value ? new Date(value + 'T12:00:00').toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })
          : hi ? 'हरा = खाली, पीला = एक जगह बाकी, लाल = भरा। ★ = मौसम।' : 'Green = free, amber = one slot left, red = full. ★ = season.'}</span>
      <label className="dayload-other">{hi ? 'और तारीख' : 'Other date'}<input type="date" value={value ?? ''} onChange={e => onPick(e.target.value || undefined)} /></label>
    </div>
  </div>;
}
