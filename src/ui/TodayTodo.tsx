import { useState } from 'react';
import type { Order } from '../lib/db.ts';
import type { Lang } from '../lib/format.ts';
import { todayTasks } from '../lib/todo.ts';
import { localDay } from '../lib/schedule.ts';

const KEY = () => 'naap.todo.' + localDay(new Date());
const load = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY()) ?? '[]'); } catch { return []; } };

export function TodayTodo({ orders, lang, onOpen }: { orders: Order[]; lang: Lang; onOpen: (o: Order) => void }) {
  const hi = lang === 'hi';
  const [done, setDone] = useState<string[]>(load);
  const tasks = todayTasks(orders, lang);
  const toggle = (id: string) => { const next = done.includes(id) ? done.filter(x => x !== id) : [...done, id]; setDone(next); try { localStorage.setItem(KEY(), JSON.stringify(next)); } catch { /* private mode: ticks last this visit */ } };
  const left = tasks.filter(x => !done.includes(x.id)).length;
  return <section className="card card-pad today-todo" aria-label={hi ? 'आज का काम' : "Today's to-do"} style={{ margin: '10px 0' }}>
    <div className="hstack" style={{ justifyContent: 'space-between' }}><b>{hi ? 'आज का काम' : "Today's to-do"}</b>
      <span className="t-meta">{tasks.length ? (hi ? `${left} बाकी` : `${left} left`) : ''}</span></div>
    {!tasks.length ? <p className="t-meta">{hi ? 'आज कोई ज़रूरी काम नहीं। नया ऑर्डर लें।' : 'Nothing urgent today. Take a new order.'}</p>
      : <ul style={{ listStyle: 'none', padding: 0, margin: '8px 0 0', display: 'grid', gap: 6 }}>{tasks.map(x => {
        const ok = done.includes(x.id);
        return <li key={x.id} className="hstack" style={{ gap: 10, alignItems: 'center', minHeight: 44 }}>
          <input type="checkbox" checked={ok} onChange={() => toggle(x.id)} aria-label={hi ? 'हो गया' : 'Done'} style={{ width: 22, height: 22, flex: 'none' }} />
          <button type="button" className="linkbtn" onClick={() => onOpen(x.order)} style={{ textAlign: 'left', flex: 1, textDecoration: ok ? 'line-through' : undefined, opacity: ok ? .55 : 1, color: x.kind === 'late' && !ok ? '#a3402a' : undefined }}>{x.text}</button>
        </li>;
      })}</ul>}
  </section>;
}
