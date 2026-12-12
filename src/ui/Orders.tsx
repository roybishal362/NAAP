// Orders: phone = filter chips + list; tablet = list + detail; laptop = table or board, with a drawer.
import { useMemo, useState } from 'react';
import { money } from '../lib/billing.ts';
import { changeOrder, type Order } from '../lib/db.ts';
import type { Lang } from '../lib/format.ts';
import { setStatus, STAGES, type Status } from '../lib/history.ts';
import { balanceOf, dueText, garmentsLine, isLate, lateDays, orderNo, shopDay } from '../lib/orders.ts';
import { billTotals } from '../lib/billing.ts';
import { garmentLabel } from '../lib/format.ts';
import { OrderCalendar } from './OrderCalendar.tsx';
import { orderDate, orderDateCounts, type DateField } from '../lib/orderCalendar.ts';
import { localDay } from '../lib/schedule.ts';
import { nameKey } from '../lib/translit.ts';
import { I } from './Icon.tsx';
import { Money, OrderRow, STATUS_ICON, StatusLine, statusWord, tr, useToast, Who, ItemsCell } from './kit.tsx';
import { NextButton } from './Today.tsx';
import { OrderDetail } from './OrderDetail.tsx';
import type { OrdersFilter, Shop } from './types.ts';
import { nm } from '../lib/names.ts';

export function filterOrders(orders: Order[], f: OrdersFilter, q: string, now = new Date()) {
  const day = shopDay(orders, now);
  const weekEnd = localDay(new Date(now.getTime() + 6 * 864e5));
  let list: Order[];
  switch (f) {
    case 'collect': list = orders.filter((o) => balanceOf(o) > 0); break;
    case 'due': list = day.dueToday; break;
    case 'ready': list = day.ready; break;
    case 'late': list = day.late; break;
    case 'week': list = day.open.filter((o) => o.delivery && o.delivery >= localDay(now) && o.delivery <= weekEnd); break;
    case 'all': list = orders; break;
    default: list = day.open;
  }
  const query = q.trim();
  if (query) {
    const key = nameKey(query), digits = query.replace(/\D/g, '');
    list = list.filter((o) => nameKey(o.customerName).includes(key) || (o.homeName && nameKey(o.homeName).includes(key)) || (digits.length >= 3 && (o.phone ?? '').replace(/\D/g, '').includes(digits)) || orderNo(o).toLowerCase().includes(query.toLowerCase()));
  }
  const rank = (o: Order) => (isLate(o, now) ? 0 : o.status === 'delivered' ? 3 : o.delivery ? 1 : 2);
  return [...list].sort((a, b) => rank(a) - rank(b) || (a.delivery ?? '').localeCompare(b.delivery ?? '') || b.createdAt - a.createdAt);
}

export function Orders({ orders, lang, shop, wide, tablet, initialFilter, onOpen, onCustomer, onRepeat }: {
  orders: Order[]; lang: Lang; shop: Shop; wide: boolean; tablet: boolean; initialFilter?: OrdersFilter;
  onOpen: (o: Order) => void; onCustomer: (id: number) => void; onRepeat: Parameters<typeof OrderDetail>[0]['onRepeat'];
}) {
  const t = tr(lang);
  const [f, setF] = useState<OrdersFilter>(initialFilter ?? 'open');
  const [q, setQ] = useState('');
  const [view, setView] = useState<'table' | 'board'>('table');
  const [sel, setSel] = useState<number>();
  const [garment,setGarment] = useState('');
  const [stage,setStage] = useState('');
  const [payment,setPayment] = useState('');
  const [dateField,setDateField] = useState<DateField>('delivery');
  const [from,setFrom] = useState(''), [until,setUntil] = useState('');
  const garmentOptions = useMemo(()=>[...new Set(orders.flatMap(o=>o.items.map(i=>i.garment).filter((g):g is string=>!!g)))].sort(),[orders]);
  const activeFilters = Boolean(garment || stage || payment || from || until);
  const matching = useMemo(() => filterOrders(orders,f,q).filter(o => {
    if (garment && !o.items.some(i=>i.garment===garment) || stage && o.status!==stage) return false;
    if (payment) {
      const {balance} = billTotals(o);
      if (balance === undefined || (payment === 'paid' ? balance > 0 : balance <= 0)) return false;
    }
    return true;
  }),[orders,f,q,garment,stage,payment]);
  const counts = useMemo(() => orderDateCounts(matching,dateField), [matching,dateField]);
  const list = useMemo(() => matching.filter(o => {
    const date = orderDate(o,dateField);
    return (!from || Boolean(date && date >= from)) && (!until || Boolean(date && date <= until));
  }),[matching,dateField,from,until]);
  const day = useMemo(() => shopDay(orders), [orders]);
  const toCollect = orders.reduce((s, o) => s + Math.max(0, balanceOf(o)), 0);
  const chips: [OrdersFilter, string, number][] = [
    ['open', t('चालू', 'Open'), day.open.length], ['late', t('लेट', 'Late'), day.late.length], ['due', t('आज देना', 'Due today'), day.dueToday.length],
    ['ready', t('तैयार', 'Ready'), day.ready.length], ['week', t('इस हफ़्ते', 'This week'), filterOrders(orders, 'week', '').length],
    ['collect', t('पैसा बाकी', 'Unpaid'), orders.filter((o) => balanceOf(o) > 0).length], ['all', t('सब', 'All'), orders.length],
  ];
  const head = <>
    <div className="pagehead"><div className="titles"><h1>{t('ऑर्डर', 'Orders')}</h1><p>{t(`${day.open.length} चालू · ${money(toCollect)} लेना है`, `${day.open.length} open · ${money(toCollect)} to collect`)}</p></div>
      {wide && <div className="seg" role="group" aria-label={t('दिखाएँ', 'View')}><button aria-pressed={view === 'table'} onClick={() => setView('table')}><I n="table" s={18} />{t('टेबल', 'Table')}</button><button aria-pressed={view === 'board'} onClick={() => setView('board')}><I n="board" s={18} />{t('बोर्ड', 'Board')}</button></div>}</div>
    <div className="hstack" style={{ marginBottom: 12, flexWrap: wide ? 'nowrap' : 'wrap' }}>
      <div className="fchips" style={{ flex: wide ? '0 1 auto' : '1 1 100%' }}>{chips.map(([k, label, n]) => <button key={k} className={'fchip' + (k === 'late' && n ? ' late' : '')} aria-pressed={f === k} onClick={() => setF(k)}>{k === 'late' && <I n="alert" s={16} />}{label} <span className="num">{n}</span></button>)}</div>
      <label className="search" style={{ flex: 1, minWidth: 200 }}><I n="search" s={18} /><span className="sr">{t('खोजें', 'Search')}</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('नाम, फ़ोन या NP-नंबर', 'Name, phone or NP-number')} /></label>
    </div>
    <OrderCalendar lang={lang} field={dateField} onField={setDateField} counts={counts}
      selected={from && from === until ? from : ''} onSelect={date => { setFrom(date); setUntil(date); }}/>
    <details className="order-filters"><summary>{t('फ़िल्टर','Filters')}{activeFilters && ' · '+list.length}</summary>
      <div className="filter-fields">
        <label>{t('कपड़ा','Garment')}<select value={garment} onChange={e=>setGarment(e.target.value)}><option value="">{t('सभी कपड़े','All garments')}</option>{garmentOptions.map(g=><option key={g} value={g}>{garmentLabel(g,lang)}</option>)}</select></label>
        <label>{t('चरण','Stage')}<select value={stage} onChange={e=>{setStage(e.target.value); if (e.target.value === 'delivered' && f === 'open') setF('all');}}><option value="">{t('सभी चरण','All stages')}</option>{STAGES.map(s=><option key={s} value={s}>{statusWord(s,lang)}</option>)}</select></label>
        <label>{t('भुगतान','Payment')}<select value={payment} onChange={e=>setPayment(e.target.value)}><option value="">{t('सभी','Any')}</option><option value="unpaid">{t('बाकी','Unpaid')}</option><option value="paid">{t('पूरा मिला','Paid in full')}</option></select></label>
        <label>{t('तारीख़','Date type')}<select value={dateField} onChange={e=>setDateField(e.target.value as DateField)}><option value="delivery">{t('डिलीवरी','Delivery date')}</option><option value="booked">{t('ऑर्डर लिया','Booking date')}</option></select></label>
        <label>{t('से','From')}<input type="date" max={until || undefined} value={from} onChange={e=>setFrom(e.target.value)}/></label>
        <label>{t('तक','Through')}<input type="date" min={from || undefined} value={until} onChange={e=>setUntil(e.target.value)}/></label>
      </div>{activeFilters && <button className="linkbtn" onClick={()=>{setGarment('');setStage('');setPayment('');setFrom('');setUntil('');}}>{t('फ़िल्टर हटाएँ','Clear filters')}</button>}
    </details>
  </>;
  const empty = <p className="empty card">{q ? t('इस नाम से कोई ऑर्डर नहीं मिला।', 'No order matches.') : t('इसमें कोई ऑर्डर नहीं।', 'No orders here.')}</p>;

  if (wide) return <div className="main wide">
    {head}
    {view === 'board' ? <Board orders={list} lang={lang} onOpen={(o) => setSel(o.id)} />
      : list.length ? <div className="tblwrap"><table className="tbl"><thead><tr><th>{t('नंबर', 'Order')}</th><th>{t('ग्राहक', 'Customer')}</th><th>{t('क्या', 'Items')}</th><th>{t('डिलीवरी', 'Due')}</th><th>{t('कहाँ तक', 'Status')}</th><th className="r">{t('बाकी', 'Balance')}</th><th /></tr></thead>
        <tbody>{list.map((o) => <tr key={o.id} className={o.id === sel ? 'sel' : ''} onClick={() => setSel(o.id)}>
          <td className="ono">{orderNo(o)}</td><td><Who name={o.customerName} lang={lang} /></td><td><ItemsCell o={o} lang={lang} /></td>
          <td className={isLate(o) ? 'late-t' : ''}>{isLate(o) ? t(`${lateDays(o)} दिन लेट`, `${lateDays(o)} d late`) : dueText(o, lang)}</td>
          <td><StatusLine o={o} lang={lang} /></td><td className="r"><Money o={o} lang={lang} /></td><td className="r"><NextButton o={o} lang={lang} /></td></tr>)}</tbody></table></div> : empty}
    {sel !== undefined && list.some(o=>o.id===sel) && <><div className="drawer-scrim" onClick={() => setSel(undefined)} /><aside className="drawer" aria-label={t('ऑर्डर', 'Order')}>
      <OrderDetail id={sel} lang={lang} shop={shop} mode="drawer" onClose={() => setSel(undefined)} onOpenFull={() => { const o = orders.find((x) => x.id === sel); if (o) onOpen(o); }} onCustomer={onCustomer} onRepeat={onRepeat} onDeleted={() => setSel(undefined)} /></aside></>}
  </div>;

  if (tablet) return <div className="main">
    {head}
    <div className="counter">
      <div className="rows">{list.map((o) => <OrderRow key={o.id} o={o} lang={lang} selected={o.id === sel} onOpen={(x) => setSel(x.id)} />)}{!list.length && empty}</div>
      <div className="sticky">{sel !== undefined && list.some(o=>o.id===sel) ? <div className="card"><OrderDetail id={sel} lang={lang} shop={shop} mode="drawer" onClose={() => setSel(undefined)} onOpenFull={() => { const o = orders.find((x) => x.id === sel); if (o) onOpen(o); }} onCustomer={onCustomer} onRepeat={onRepeat} onDeleted={() => setSel(undefined)} /></div>
        : <p className="empty card">{t('कोई ऑर्डर चुनें।', 'Pick an order.')}</p>}</div>
    </div>
  </div>;

  return <div className="main">{head}<div className="rows">{list.map((o) => <OrderRow key={o.id} o={o} lang={lang} onOpen={onOpen} />)}</div>{!list.length && empty}</div>;
}

/** Board: drag a card to the next column (or use the card's menu); every move writes the timeline, with undo. */
function Board({ orders, lang, onOpen }: { orders: Order[]; lang: Lang; onOpen: (o: Order) => void }) {
  const t = tr(lang);
  const toast = useToast();
  const [over, setOver] = useState<Status>();
  const move = async (id: number, s: Status) => {
    const o = orders.find((x) => x.id === id);
    if (!o || o.status === s) return;
    const from = o.status;
    await changeOrder(id, (x) => setStatus(x, s));
    toast({ text: `${nm(o.customerName, lang)}: ${statusWord(s, lang)}`, undo: () => changeOrder(id, (x) => setStatus(x, from)).then(() => {}) });
  };
  return <div className="board">{STAGES.map((s) => <section key={s} className={'col' + (over === s ? ' drop' : '')} aria-label={statusWord(s, lang)}
    onDragOver={(e) => { e.preventDefault(); setOver(s); }} onDragLeave={() => setOver(undefined)} onDrop={(e) => { e.preventDefault(); setOver(undefined); void move(Number(e.dataTransfer.getData('text/plain')), s); }}>
    <h3><I n={STATUS_ICON[s]} s={18} />{statusWord(s, lang)} <span className="ono">{orders.filter((o) => o.status === s).length}</span></h3>
    {orders.filter((o) => o.status === s).map((o) => <button key={o.id} className={'bcard' + (isLate(o) ? ' late' : '')} draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', String(o.id))} onClick={() => onOpen(o)}>
      <span className="hstack"><span className="nm">{nm(o.customerName, lang)}</span><span className="spacer" /><span className="ono">{orderNo(o)}</span></span>
      <span className="t-meta">{garmentsLine(o, lang)} · {isLate(o) ? <span className="late-t">{t(`${lateDays(o)} दिन लेट`, `${lateDays(o)} d late`)}</span> : dueText(o, lang)}</span>
      <Money o={o} lang={lang} /></button>)}
  </section>)}</div>;
}
