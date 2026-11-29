import './calendar.css';
import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, STATUSES, type Order, type Status } from '../lib/db.ts';
import { fmtDate, garmentLabel, type Lang } from '../lib/format.ts';
import { bookedOn, eventsOn, localDay, priority, priorityLabel, reminderFile } from '../lib/schedule.ts';
import { t } from './i18n.ts';
import { Icon } from './icons.tsx';
import { Sheet } from './ui.tsx';

function downloadReminder(order:Order, lang:Lang) {
  const file = reminderFile(order,lang);
  if (!file) return;
  const url = URL.createObjectURL(new Blob([file],{type:'text/calendar;charset=utf-8'}));
  const a = document.createElement('a'); a.href = url; a.download = 'naap-order-'+order.id+'.ics'; a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function Calendar({lang,onBill,onBack}:{lang:Lang;onBill:(o:Order)=>void;onBack:()=>void}) {
  const [selected, select] = useState(()=>localDay(new Date()));
  const [editing,edit] = useState<Order>();
  const [error,setError] = useState(false);
  const orders = useLiveQuery(()=>db.orders.toArray(),[]) ?? [];
  const hi = lang === 'hi', loc = hi?'hi-IN':'en-IN';
  const [today,setToday] = useState(()=>new Date());
  const dayPanel = useRef<HTMLElement>(null);
  useEffect(()=>{
    const midnight = new Date(today); midnight.setHours(24,0,0,0);
    const timer = setTimeout(()=>setToday(new Date()),midnight.getTime()-Date.now());
    return ()=>clearTimeout(timer);
  },[today]);
  const todayKey = localDay(today);
  const date = new Date(selected+'T12:00:00'), year = date.getFullYear(), month = date.getMonth();
  const first = new Date(year,month,1,12);
  const days = new Date(year,month+1,0).getDate();
  const marks = new Map<string,{bookings:number;deliveries:number}>();
  for (const o of orders) for (const [day,type] of [[bookedOn(o),'bookings'],[o.delivery,'deliveries']] as const) {
    if (!day) continue;
    const count = marks.get(day) ?? {bookings:0,deliveries:0}; count[type]++; marks.set(day,count);
  }
  const queue = orders.filter(o=>['late','today','rush','soon'].includes(priority(o,today)))
    .sort((a,b)=>(a.delivery ?? '9999').localeCompare(b.delivery ?? '9999'));
  const entries = eventsOn(orders,selected);
  const goMonth = (n:number)=>select(localDay(new Date(year,month+n,1,12)));
  const badge = (o:Order)=><span className={'plan-badge '+priority(o,today)}>{priorityLabel(priority(o,today),lang)}</span>;
  return <div className="planner">
    <button className="text-button" onClick={onBack}>‹ {t('today',lang)}</button>
    <header className="page-heading"><h1>{hi?'ऑर्डर कैलेंडर':'Order calendar'}</h1>
      <button className="secondary" onClick={()=>select(todayKey)}>{hi?'आज पर जाएँ':'Go to today'}</button></header>
    <div className="planner-columns"><section className="panel month-panel">
      <div className="month-head"><h2>{first.toLocaleDateString(loc,{month:'long',year:'numeric'})}</h2>
        <button aria-label={hi?'पिछला महीना':'Previous month'} onClick={()=>goMonth(-1)}>‹</button>
        <button aria-label={hi?'अगला महीना':'Next month'} onClick={()=>goMonth(1)}>›</button></div>
      <div className="month-grid">
        {Array.from({length:7},(_,i)=><small key={'weekday'+i}>{new Date(2024,0,i+1).toLocaleDateString(loc,{weekday:'short'})}</small>)}
        {Array.from({length:(first.getDay()+6)%7},(_,i)=><span key={'pad'+i}/>)}
        {Array.from({length:days},(_,i)=>{
          const d = new Date(year,month,i+1,12), day = localDay(d), counts = marks.get(day);
          return <button key={day} aria-pressed={selected===day} aria-current={todayKey===day?'date':undefined}
            aria-label={d.toLocaleDateString(loc,{dateStyle:'full'})+' · '+(counts?.bookings??0)+(hi?' बुकिंग, ':' booked, ')+(counts?.deliveries??0)+(hi?' डिलीवरी':' due')}
            onClick={()=>select(day)}>{i+1}<span className="date-dots">{!!counts?.bookings && <i/>}{!!counts?.deliveries && <i className="due-dot"/>}</span></button>;
        })}</div>
      <div className="plan-legend"><span><i/>{hi?'ऑर्डर लिया':'Order booked'}</span><span><i className="due-dot"/>{hi?'डिलीवरी':'Delivery due'}</span></div>
      <label className="jump-date">{hi?'तारीख चुनें':'Jump to date'} <input type="date" value={selected} onChange={e=>{if(e.target.value.length===10) select(e.target.value);}}/></label>
    </section>
    <section ref={dayPanel} className="panel day-panel"><div className="panel-title"><h2>{date.toLocaleDateString(loc,{weekday:'short',day:'numeric',month:'short'})}</h2><span className="count">{entries.length}</span></div>
      {!entries.length && <p className="quiet">{hi?'इस दिन कोई बुकिंग या डिलीवरी नहीं है।':'No bookings or deliveries on this day.'}</p>}
      {entries.map(({order:o,booked,due})=><article className="plan-order" key={o.id}>
        <small>{[booked && (hi?'ऑर्डर लिया':'Booked'),due && (hi?'डिलीवरी':'Delivery')].filter(Boolean).join(' + ')} · #{o.id}</small>
        <div className="plan-line"><strong>{o.customerName}</strong>{badge(o)}</div>
        <p>{o.items.map(it=>garmentLabel(it.garment,lang)).join(' + ')} · {t(`status_${o.status}`,lang)}</p>
        <p>{hi?'बुकिंग':'Booked'} {fmtDate(bookedOn(o),lang)} · {hi?'डिलीवरी':'Due'} {o.delivery?fmtDate(o.delivery,lang):'—'}</p>
        <div className="action-line"><button className="text-button" onClick={()=>{edit({...o});setError(false)}}>{hi?'शेड्यूल बदलें':'Edit schedule'}</button>
          <button className="text-button" onClick={()=>onBill(o)}>{t('bill',lang)} ↗</button></div></article>)}
    </section></div>
    <section className="panel attention"><div className="panel-title"><h2>{hi?'पहले ये देखें':'Needs attention'}</h2><span className="count">{queue.length}</span></div>
      {!queue.length && <p className="quiet">{hi?'अभी कोई ज़रूरी डिलीवरी नहीं है।':'No urgent or upcoming deliveries.'}</p>}
      {queue.map(o=><button className="attention-row" key={o.id} onClick={()=>{select(o.delivery??bookedOn(o)); dayPanel.current?.scrollIntoView({block:'start'});}}>
        <span><strong>{o.customerName}</strong><small>{o.delivery?fmtDate(o.delivery,lang):'—'} · {t(`status_${o.status}`,lang)}</small></span>{badge(o)}<Icon name="chev" size={16}/></button>)}
    </section>
    {editing && <Sheet title={hi?'ऑर्डर का शेड्यूल':'Order schedule'} onClose={()=>edit(undefined)}><form className="ledger-form" onSubmit={async e=>{
      e.preventDefault(); try { await db.orders.update(editing.id!,{orderedOn:bookedOn(editing),delivery:editing.delivery,rush:editing.rush,status:editing.status,updatedAt:Date.now()});
        select(editing.delivery??bookedOn(editing));edit(undefined); } catch {setError(true);}
    }}>
      <b>{editing.customerName} · #{editing.id}</b>
      <label className="form-field">{hi?'ऑर्डर लेने की तारीख':'Booked on'}<input required type="date" value={bookedOn(editing)} onChange={e=>edit({...editing,orderedOn:e.target.value})}/></label>
      <label className="form-field">{t('delivery',lang)}<input type="date" value={editing.delivery??''} onChange={e=>edit({...editing,delivery:e.target.value||undefined})}/></label>
      <label className="form-field">{t('updateStatus',lang)}<select value={editing.status} onChange={e=>edit({...editing,status:e.target.value as Status})}>
        {STATUSES.map(s=><option key={s} value={s}>{t(`status_${s}`,lang)}</option>)}</select></label>
      <label><input type="checkbox" checked={!!editing.rush} onChange={e=>edit({...editing,rush:e.target.checked})}/> {hi?'ज़रूरी ऑर्डर':'Mark as urgent'}</label>
      {editing.delivery && editing.status!=='delivered' && <button className="secondary" type="button" onClick={()=>downloadReminder(editing,lang)}>{hi?'कैलेंडर रिमाइंडर डाउनलोड करें':'Download calendar reminder (.ics)'}</button>}
      {error && <p role="alert">{t('saveError',lang)}</p>}<button className="primary">{hi?'शेड्यूल सहेजें':'Save schedule'}</button>
    </form></Sheet>}</div>;
}
