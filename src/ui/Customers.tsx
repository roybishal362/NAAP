// Customers and one customer's page: contact, every order, the fit history per garment, delete (right to be forgotten).
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { money } from '../lib/billing.ts';
import { db, deleteCustomer, restoreRemoved, saveContact, type Customer, type Order } from '../lib/db.ts';
import type { Draft } from '../lib/draft.ts';
import { fieldLabel, garmentLabel, type Lang } from '../lib/format.ts';
import { fitHistory, repeatBase } from '../lib/history.ts';
import { balanceOf, waLink } from '../lib/orders.ts';
import { matchNames } from '../lib/translit.ts';
import type { FieldKey } from '../lib/vocab.ts';
import { I } from './Icon.tsx';
import { Num, OrderRow, Sheet, tr, useToast } from './kit.tsx';

export function Customers({ lang, orders, initialQuery, onOpen }: { lang: Lang; orders: Order[]; initialQuery?: string; onOpen: (id: number) => void }) {
  const t = tr(lang);
  const live = useLiveQuery(() => db.customers.toArray(), []);
  const customers = useMemo(() => live ?? [], [live]);
  const [q, setQ] = useState(initialQuery ?? '');
  const stats = useMemo(() => {
    const m = new Map<number, { n: number; due: number; last: number }>();
    for (const o of orders) { const s = m.get(o.customerId) ?? { n: 0, due: 0, last: 0 }; s.n++; s.due += Math.max(0, balanceOf(o)); s.last = Math.max(s.last, o.createdAt); m.set(o.customerId, s); }
    return m;
  }, [orders]);
  const list = useMemo(() => {
    const query = q.trim();
    if (!query) return [...customers].sort((a, b) => (stats.get(b.id!)?.last ?? b.createdAt) - (stats.get(a.id!)?.last ?? a.createdAt));
    const digits = query.replace(/\D/g, '');
    if (digits.length >= 3) return customers.filter((c) => (c.phone ?? '').replace(/\D/g, '').includes(digits));
    return matchNames(query, customers.map((c) => ({ ...c, name: c.name + (c.homeName ? ' ' + c.homeName : '') }))).map((m) => customers.find((c) => c.id === m.item.id)!);
  }, [customers, q, stats]);
  return <div className="main">
    <div className="pagehead"><div className="titles"><h1>{t('ग्राहक', 'Customers')}</h1><p>{t(`${customers.length} ग्राहक`, `${customers.length} customers`)}</p></div></div>
    <label className="search" style={{ marginBottom: 12 }}><I n="search" s={18} /><span className="sr">{t('खोजें', 'Search')}</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('नाम, पहचान या फ़ोन', 'Name, known as, or phone')} /></label>
    <div className="rows">{list.map((c) => { const s = stats.get(c.id!); return <button key={c.id} className="row" onClick={() => onOpen(c.id!)}>
      <span className="glyph"><I n="person" s={20} /></span>
      <span className="body"><span className="nm">{c.name}{c.homeName && <small>{c.homeName}</small>}</span><span className="sub">{[c.phone, c.address].filter(Boolean).join(' · ') || t('फ़ोन नहीं', 'No phone')}</span>
        <span className="t-meta">{t(`${s?.n ?? 0} ऑर्डर`, `${s?.n ?? 0} orders`)}</span></span>
      {s && s.due > 0 ? <span className="money owed"><span className="amt num">{money(s.due)}</span><span className="lbl">{t('बाकी', 'due')}</span></span> : <I n="chev-r" s={20} />}
    </button>; })}
      {!list.length && <p className="empty">{q ? t('इस नाम से कोई ग्राहक नहीं।', 'No customer matches.') : t('अभी कोई ग्राहक नहीं। ऑर्डर सेव होते ही ग्राहक यहाँ दिखेगा।', 'No customers yet. They appear here when you save an order.')}</p>}</div>
  </div>;
}

export function CustomerPage({ id, lang, onBack, onOrder, onNewWith }: { id: number; lang: Lang; onBack: () => void; onOrder: (o: Order) => void; onNewWith: (d: Draft) => void }) {
  const t = tr(lang);
  const toast = useToast();
  const c = useLiveQuery(() => db.customers.get(id).then((x) => x ?? null), [id]);
  const orders = useLiveQuery(() => db.orders.where('customerId').equals(id).reverse().sortBy('createdAt'), [id]) ?? [];
  const [edit, setEdit] = useState(false);
  const [confirm, setConfirm] = useState(false);
  if (c === undefined) return <div className="main muted">…</div>;
  if (!c) return <div className="main"><button className="backlink" onClick={onBack}><I n="chev-l" s={20} />{t('ग्राहक', 'Customers')}</button><p>{t('यह ग्राहक अब नहीं है।', 'This customer no longer exists.')}</p></div>;
  const due = orders.reduce((s, o) => s + Math.max(0, balanceOf(o)), 0);
  const garments = [...new Set(orders.flatMap((o) => o.items.filter((it) => Object.keys(it.measurements).length).map((it) => it.garment ?? '')))];
  const repeat = (): Draft => ({ customerId: c.id, customerName: c.name, phone: c.phone, homeName: c.homeName, address: c.address, active: 0,
    items: garments.length ? [{ garment: garments[0] || undefined, measurements: repeatBase(orders, garments[0] || undefined)?.measurements ?? {} }] : [{ measurements: {} }],
    repeatFrom: garments.length ? orders.find((o) => o.items.some((it) => it.garment === (garments[0] || undefined)))?.id : undefined });
  return <div className="main stack" style={{ gap: 16 }}>
    <div className="hstack"><button className="backlink" onClick={onBack}><I n="chev-l" s={20} />{t('ग्राहक', 'Customers')}</button></div>
    <header className="stack" style={{ gap: 6 }}>
      <h1 className="t-title">{c.name}{c.homeName && <span className="t-meta"> · {c.homeName}</span>}</h1>
      <p className="t-meta">{[c.phone, c.address].filter(Boolean).join(' · ')}</p>
      {c.preferences && <p className="t-body ink2">{c.preferences}</p>}
      <div className="hstack">
        {c.phone && !/•/.test(c.phone) && <a className="btn btn-secondary btn-sm" href={'tel:' + c.phone.replace(/[^\d+]/g, '')}><I n="phone" s={18} />{t('फ़ोन', 'Call')}</a>}
        {c.phone && due > 0 && <a className="btn btn-secondary btn-sm" target="_blank" rel="noreferrer" href={waLink(c.phone, t(`नमस्ते ${c.name} जी, आपका ${money(due)} बाकी है।`, `Hello ${c.name}, ${money(due)} is due.`))}><I n="wa" s={18} />{t('याद दिलाओ', 'Remind')}</a>}
        <button className="btn btn-secondary btn-sm" onClick={() => setEdit(true)}><I n="edit" s={18} />{t('बदलें', 'Edit')}</button>
        <button className="btn btn-primary btn-sm" onClick={() => onNewWith(repeat())}><I n="mic" s={18} />{t('नई फिटिंग', 'New fitting')}</button>
      </div>
      {due > 0 && <p className="due-t t-label">{t(`कुल ${money(due)} बाकी`, `${money(due)} due in total`)}</p>}
    </header>
    {garments.map((g) => <GarmentHistory key={g} orders={orders} garment={g || undefined} lang={lang} />)}
    <section><div className="sec-h"><h2><I n="orders" s={20} />{t('ऑर्डर', 'Orders')}</h2><span className="ct">{orders.length}</span></div>
      <div className="rows">{orders.map((o) => <OrderRow key={o.id} o={o} lang={lang} onOpen={onOrder} />)}{!orders.length && <p className="empty">{t('अभी कोई ऑर्डर नहीं।', 'No orders yet.')}</p>}</div></section>
    {confirm ? <div className="card card-pad stack" style={{ borderColor: 'var(--late)' }}>
      <p>{t(`${c.name} और उनके ${orders.length} ऑर्डर (नाप, पैसा, इतिहास) इस फ़ोन से हट जाएँगे। 10 सेकंड तक वापस ला सकते हैं, फिर हमेशा के लिए।`, `${c.name} and their ${orders.length} orders (measurements, money, history) will be removed from this phone. Undo is possible for 10 seconds, then it is permanent.`)}</p>
      <div className="hstack"><button className="btn btn-secondary" onClick={() => setConfirm(false)}>{t('रहने दो', 'Cancel')}</button>
        <button className="btn btn-danger" onClick={async () => { const removed = await deleteCustomer(c.id!); toast({ text: t(`${c.name} हटाए गए`, `${c.name} deleted`), undo: () => restoreRemoved(removed) }); onBack(); }}><I n="close" s={18} />{t('हाँ, हटाओ', 'Yes, delete')}</button></div>
    </div> : <div><button className="btn btn-quiet late-t" onClick={() => setConfirm(true)}><I n="close" s={18} />{t('ग्राहक और उनका सारा डेटा हटाओ', 'Delete this customer and all their data')}</button></div>}
    {edit && <ContactSheet c={c} lang={lang} onClose={() => setEdit(false)} />}
  </div>;
}

function GarmentHistory({ orders, garment, lang }: { orders: Order[]; garment?: string; lang: Lang }) {
  const t = tr(lang);
  const rows = fitHistory(orders, garment).slice(-4);
  if (!rows.length) return null;
  const fields = [...new Set(rows.flatMap((r) => Object.keys(r.measurements)))] as FieldKey[];
  const label = (k: string) => k === 'first' ? t('पहला नाप', 'First') : k === 'alteration' ? t('बदलाव', 'Altered') : t('फ़िट बैठा ✓', 'Fitted ✓');
  return <section className="card card-pad stack" style={{ gap: 8 }}>
    <b className="hstack t-section"><I n="tape" s={20} />{garmentLabel(garment, lang)} · {t('नाप का इतिहास', 'fit history')}</b>
    <div style={{ overflowX: 'auto' }}><table className="fit"><thead><tr><th>{t('नाप', 'Field')}</th>{rows.map((r, i) => <th key={i} className={r.kind === 'fitted' ? 'good' : ''}>{label(r.kind)}<br />{new Date(r.at).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: lang === 'hi' ? 'long' : 'short' })}</th>)}</tr></thead>
      <tbody>{fields.map((k) => <tr key={k}><td>{fieldLabel(k, lang)}</td>{rows.map((r, i) => <td key={i} className={r.kind === 'fitted' ? 'good' : ''}><Num v={r.measurements[k]} /></td>)}</tr>)}</tbody></table></div>
    {rows.some((r) => r.reason) && <p className="t-meta">{rows.filter((r) => r.reason).map((r) => `${label(r.kind)}: ${r.reason}`).join(' · ')}</p>}
    <p className="t-meta">{t('अगली बार “फ़िट बैठा” वाला नाप सबसे पहले सुझाया जाता है।', 'Next time, the fit marked as good is suggested first.')}</p>
  </section>;
}

function ContactSheet({ c, lang, onClose }: { c: Customer; lang: Lang; onClose: () => void }) {
  const t = tr(lang);
  const [v, setV] = useState({ name: c.name, homeName: c.homeName ?? '', phone: c.phone ?? '', address: c.address ?? '', preferences: c.preferences ?? '' });
  const [err, setErr] = useState(false);
  return <Sheet title={t('ग्राहक की जानकारी', 'Customer details')} onClose={onClose}>
    <form className="stack" onSubmit={async (e) => { e.preventDefault(); if (!v.name.trim()) { setErr(true); return; }
      await saveContact({ name: v.name, homeName: v.homeName.trim() || undefined, phone: v.phone.trim() || undefined, address: v.address.trim() || undefined, preferences: v.preferences.trim() || undefined }, c.id);
      await db.orders.where('customerId').equals(c.id!).modify((o: Order) => { o.customerName = v.name.trim(); });
      onClose(); }}>
      <label className="field">{t('नाम', 'Name')}<input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} required /></label>
      {err && <p className="late-t">{t('नाम ज़रूरी है।', 'A name is required.')}</p>}
      <label className="field">{t('पहचान (जैसे पिंकी, गुप्ता जी की बहू)', 'Known as')}<input value={v.homeName} onChange={(e) => setV({ ...v, homeName: e.target.value })} /></label>
      <label className="field">{t('फ़ोन', 'Phone')}<input inputMode="tel" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} /></label>
      <label className="field">{t('पता', 'Address')}<input value={v.address} onChange={(e) => setV({ ...v, address: e.target.value })} /></label>
      <label className="field">{t('पसंद (जैसे: ढीली फ़िटिंग)', 'Preferences')}<textarea value={v.preferences} onChange={(e) => setV({ ...v, preferences: e.target.value })} /></label>
      <button className="btn btn-primary btn-lg"><I n="check" s={20} />{t('सेव करो', 'Save')}</button>
    </form>
  </Sheet>;
}
