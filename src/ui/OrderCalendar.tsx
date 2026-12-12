import { useMemo, useState, type KeyboardEvent } from 'react';
import type { Lang } from '../lib/format.ts';
import { monthGrid, type DateField } from '../lib/orderCalendar.ts';
import { localDay } from '../lib/schedule.ts';
import { I } from './Icon.tsx';
import './orderCalendar.css';

export function OrderCalendar({ lang, field, onField, counts, selected, onSelect }: {
  lang: Lang; field: DateField; onField: (field: DateField) => void;
  counts: Map<string, number>; selected: string; onSelect: (date: string) => void;
}) {
  const hi = lang === 'hi', locale = hi ? 'hi-IN' : 'en-IN';
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => new Date());
  const grid = useMemo(() => monthGrid(month), [month]);
  const [today,setToday] = useState(() => localDay(new Date()));
  const fullDate = new Intl.DateTimeFormat(locale, { dateStyle: 'full' });
  const shortDate = new Intl.DateTimeFormat(locale, { day: 'numeric', month:'short', year:'numeric' });
  const countLabel = (count: number) => hi ? count + ' ऑर्डर' : count + (count === 1 ? ' order' : ' orders');
  function moveMonth(amount: number) { setMonth(new Date(month.getFullYear(), month.getMonth() + amount, 1, 12)); }
  function keyMove(e: KeyboardEvent<HTMLButtonElement>, date: string) {
    const offset: Record<string, number> = { ArrowLeft:-1, ArrowRight:1, ArrowUp:-7, ArrowDown:7 };
    if (!(e.key in offset)) return;
    e.preventDefault();
    const target = new Date(date + 'T12:00:00'); target.setDate(target.getDate() + offset[e.key]);
    const container = e.currentTarget.closest('.order-calendar');
    if (target.getMonth() !== month.getMonth()) setMonth(target);
    requestAnimationFrame(() => container?.querySelector<HTMLButtonElement>('[data-day="' + localDay(target) + '"]')?.focus());
  }
  return <section className="order-calendar">
    <div className="calendar-switch">
      <button type="button" className="btn btn-secondary btn-sm" aria-expanded={open} onClick={() => {
        if (!open) setToday(localDay(new Date()));
        if (!open) setMonth(selected ? new Date(selected + 'T12:00:00') : new Date());
        setOpen(!open);
      }}><I n="calendar" s={18}/>{hi ? 'ऑर्डर कैलेंडर' : 'Order calendar'}<I n="chev-d" s={16}/></button>
      {selected && <span>{shortDate.format(new Date(selected + 'T12:00:00'))}
        <button type="button" className="btn btn-quiet btn-sm" onClick={() => onSelect('')}
          aria-label={hi ? 'चुनी तारीख हटाएँ' : 'Clear selected day'}><I n="close" s={16}/></button></span>}
    </div>
    {open && <div className="calendar-panel">
      <div className="calendar-head">
        <div className="calendar-month-nav">
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => moveMonth(-1)} aria-label={hi ? 'पिछला महीना' : 'Previous month'}><I n="chev-l" s={18}/></button>
          <strong aria-live="polite">{month.toLocaleDateString(locale,{month:'long',year:'numeric'})}</strong>
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => moveMonth(1)} aria-label={hi ? 'अगला महीना' : 'Next month'}><I n="chev-r" s={18}/></button>
        </div>
        <label className="calendar-mode"><span className="sr">{hi ? 'कैलेंडर में तारीख' : 'Calendar date type'}</span>
          <select value={field} onChange={e => onField(e.target.value as DateField)}>
            <option value="delivery">{hi ? 'डिलीवरी' : 'Delivery date'}</option><option value="booked">{hi ? 'बुकिंग' : 'Booking date'}</option>
          </select>
        </label>
      </div>
      <div className="calendar-days">
        {Array.from({ length:7 }, (_, i) => <span key={i} className="calendar-weekday">{new Date(2024,0,1+i).toLocaleDateString(locale,{weekday:'short'})}</span>)}
        {grid.map((date, index) => {
          if (!date) return <span aria-hidden="true" key={'blank'+index}/>;
          const count = counts.get(date) ?? 0;
          return <button key={date} data-day={date} className="calendar-day" aria-pressed={selected === date}
            aria-current={date === today ? 'date' : undefined} aria-label={fullDate.format(new Date(date + 'T12:00:00')) + ', ' + countLabel(count)}
            onKeyDown={e => keyMove(e,date)} type="button" onClick={() => onSelect(selected === date ? '' : date)}>
            {Number(date.slice(-2))}{count > 0 && <small>{count}</small>}
          </button>;
        })}
      </div>
      <div className="calendar-foot"><span aria-live="polite">{selected ? countLabel(counts.get(selected) ?? 0) : (hi ? 'ऑर्डर देखने के लिए दिन चुनें।' : 'Pick a day to see its orders.')}</span>
        <button className="btn btn-quiet btn-sm" type="button" onClick={() => { setMonth(new Date()); onSelect(today); }}>{hi ? 'आज' : 'Today'}</button></div>
    </div>}
  </section>;
}
