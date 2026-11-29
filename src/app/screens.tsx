import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, saveContact, latestMeasurements, STATUSES, type Order, type Status } from '../lib/db.ts';
import type { FieldKey } from '../lib/vocab.ts';
import { daysFromToday, fieldLabel, fmtDate, fmtNum, garmentLabel, receiptText, type Lang } from '../lib/format.ts';
import { matchNames } from '../lib/translit.ts';
import { VoiceSession, speechSupported, type ListenState } from '../lib/speech.ts';
import { parse } from '../lib/parse.ts';
import type { Draft } from '../lib/draft.ts';
import { t, type StrKey } from './i18n.ts';
import { billTotals, dialNumber, money } from '../lib/billing.ts';
import { BillBreakdown, ContactSheet, WorkSheet } from './ledger.tsx';
import { DesignEditor, type DesignInput } from './Catalogue.tsx';
import { requirementLines } from '../lib/requirements.ts';
import { Appearance, TextileChoice } from './Appearance.tsx';
import { MeasureGrid } from './ui.tsx';
import { Icon, NaapMark } from './icons.tsx';
import { SPEECH_LANGS, type Settings } from './settings.ts';

type OpenCustomer = (id: number) => void;
type SettingsProps = { s: Settings; set: (p: Partial<Settings>) => void };
const locale = (lang: Lang) => lang === 'hi' ? 'hi-IN' : 'en-IN';

export function Brand({ lang }: { lang: Lang }) {
  return <div className="brand-lockup"><span className="brand-mark" aria-hidden="true"><NaapMark size={28}/></span>
    <span><b lang="en">Naap<span>.</span></b><small>{t('ledger', lang)}</small></span></div>;
}

function Heading({ title, accessory, children }: { title: string; accessory?: ReactNode; children?: ReactNode }) {
  return <header className="page-heading"><div>{children}<h1>{title}</h1></div>{accessory}</header>;
}

function LanguageChoice({ lang, choose }: { lang: Lang; choose: (l: Lang) => void }) {
  return <fieldset className="form-field"><legend>{t('uiLanguage', lang)}</legend>
    <div className="choice-group">{(['hi', 'en'] as const).map((l) =>
      <button type="button" key={l} aria-pressed={lang === l} onClick={() => choose(l)} lang={l}>
        {l === 'hi' ? 'हिन्दी' : 'English'}{lang === l && <Icon name="check" size={16} />}
      </button>)}</div></fieldset>;
}

export function Onboarding({ s, set }: SettingsProps) {
  const [name, setName] = useState(s.shopName);
  const lang = s.lang;
  return <main className="welcome-layout" lang={lang}>
    <div className="welcome-cover">
      <Brand lang={lang} />
      <div className="cover-art"><img src="/dress-form.svg" alt="" /></div>
      <div className="cover-caption"><span className="rule-line" /><p>{t('appTagline', lang)}</p></div>
    </div>
    <div className="welcome-body"><form onSubmit={(e) => { e.preventDefault(); set({ shopName: name.trim(), onboarded: true }); }}>
      <h1>{t('setup', lang)}</h1><p>{t('setupHint', lang)}</p>
      <LanguageChoice lang={lang} choose={(l) => set({ lang: l, speechLang: l === 'hi' ? 'hi-IN' : 'en-IN' })} />
      <fieldset className="welcome-textiles"><legend>{lang==='hi' ? 'अपनी दुकान का रूप चुनें' : 'Choose your studio’s look'}</legend>
        <TextileChoice theme={s.theme} lang={lang} choose={(theme) => set({ theme, accent: undefined, themeChosen: true })} /></fieldset>
      <label className="form-field"><span>{t('shopName', lang)} <small>{t('optional', lang)}</small></span>
        <input value={name} autoComplete="organization" placeholder={lang === 'hi' ? 'जैसे, लक्ष्मी टेलर्स' : 'e.g. Lakshmi Tailors'} onChange={(e) => setName(e.target.value)} /></label>
      <button className="primary wide" type="submit">{t('openStudio', lang)} <Icon name="arrow" size={19} /></button>
      <a className="text-button welcome-demos" href={'?themes=1&lang='+lang}>{lang==='hi' ? 'नमूना स्टूडियो देखें' : 'Explore the sample studios'}<Icon name="arrow" size={16}/></a>
    </form></div>
  </main>;
}

function OrderRow({ o, lang, onOpen, onBill }: { o: Order; lang: Lang; onOpen?: OpenCustomer; onBill?: (o: Order) => void }) {
  const { total } = billTotals(o);
  const late = (daysFromToday(o.delivery) ?? 0) < 0 && o.status !== 'delivered';
  const details = <><strong>{onBill ? t('bill', lang) + ' #' + o.id + ' · ' + new Date(o.createdAt).toLocaleDateString(locale(lang)) : o.customerName}</strong><small>{o.items.map((i) => garmentLabel(i.garment, lang)).join(' + ')}
    {o.delivery && <> · <span className={late ? 'late' : ''}>{fmtDate(o.delivery, lang)}{late && ' · ' + t('overdue', lang)}</span></>}</small></>;
  return <div className="order-row">
    <button className="row-info" onClick={() => onBill ? onBill(o) : onOpen?.(o.customerId)}>{details}
      {onBill && <small>{o.items.map((it) => it.design).filter(Boolean).join(' · ')} {total !== undefined && money(total)}</small>}</button>
    <div className={'status-select status-' + o.status}>
      <select value={o.status} aria-label={t('updateStatus', lang) + ' · ' + o.customerName}
        onChange={(e) => void db.orders.update(o.id!, { status: e.target.value as Status, updatedAt: Date.now() })}>
        {STATUSES.map((st) => <option key={st} value={st}>{t(`status_${st}`, lang)}</option>)}
      </select><span aria-hidden="true">⌄</span>
    </div>
  </div>;
}

function EmptyOrders({ lang, onNew, onDemo }: { lang: Lang; onNew: () => void; onDemo?: () => void }) {
  return <div className="empty-orders"><Icon name="book" size={28} /><h2>{t('noOrders', lang)}</h2>
    <p>{t('firstOrder', lang)}</p><div className="action-line">
      <button className="primary" onClick={onNew}><Icon name="plus" size={17} />{t('newOrder', lang)}</button>
      {onDemo && <button className="secondary" onClick={onDemo}>{t('tryDemo', lang)}<Icon name="arrow" size={16} /></button>}
    </div></div>;
}

export function Home({ lang, shopName, onNew, onDemo, onOpenCustomer, onOrders, onCalendar, onVoice, onSampleFitting, onSampleBill }: {
  onVoice:()=>void; onCalendar:()=>void; onSampleFitting?: (o:Order)=>void; onSampleBill?: (o:Order)=>void;
  lang: Lang; shopName: string; onNew: () => void; onDemo: () => void; onOpenCustomer: OpenCustomer; onOrders: () => void;
}) {
  const orders = useLiveQuery(() => db.orders.orderBy('createdAt').reverse().toArray(), []);
  const [day, setDay] = useState(0);
  const [today, setToday] = useState(() => new Date());
  useEffect(() => {
    const midnight = new Date(today);
    midnight.setHours(24, 0, 0, 0);
    const timer = window.setTimeout(() => setToday(new Date()), midnight.getTime() - Date.now());
    return () => window.clearTimeout(timer);
  }, [today]);
  const open = (orders ?? []).filter((o) => o.status !== 'delivered');
  const due = (offset: number) => open.filter((o) => daysFromToday(o.delivery, today) === offset);
  const late = open.filter((o) => (daysFromToday(o.delivery) ?? 0) < 0).length;
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(today); d.setDate(d.getDate() + i); return d; });
  const exampleOrder = onSampleFitting && orders?.find((order) => order.items.some((item) => Object.keys(item.measurements).length));
  const metrics = [
    { key: 'openOrders', n: open.length, icon: 'book' },
    { key: 'dueToday', n: due(0).length, icon: 'needle' },
    { key: 'status_ready', n: open.filter((o) => o.status === 'ready').length, icon: 'check' },
  ] as const;
  return <>
    <div className="studio-cover"><span className="fabric-face" aria-hidden="true"/>
    <Heading title={shopName || t('today', lang)} accessory={<div className="action-line">
      <button className="primary" onClick={onVoice}><Icon name="mic" size={18}/>{lang==='hi'?'बोलकर ऑर्डर लें':'Start voice order'}</button>
      <button className="secondary" onClick={onNew}><Icon name="plus" size={18}/>{t('newOrder',lang)}</button></div>}>
      <div className="dateline">{today.toLocaleDateString(locale(lang), { weekday: 'long', day: 'numeric', month: 'long' })}</div>
    </Heading></div>
    <div className="metrics">{metrics.map((m) => <div className="metric" key={m.key}>
      <div><Icon name={m.icon} size={17} />{t(m.key, lang)}</div><strong>{orders ? m.n : '—'}</strong>
    </div>)}</div>
    {exampleOrder && onSampleFitting && onSampleBill && <div className="preview-examples">
      <button className="secondary" onClick={()=>onSampleFitting(exampleOrder)}><Icon name="scissors" size={16}/>{lang==='hi' ? 'नमूना फिटिंग देखें' : 'Open sample fitting'}</button>
      <button className="secondary" onClick={()=>onSampleBill(exampleOrder)}><Icon name="book" size={16}/>{lang==='hi' ? 'नमूना बिल देखें' : 'Open sample bill'}</button>
    </div>}
    <div className="dashboard-columns"><section className="panel calendar-panel">
      <div className="panel-title"><h2>{t('agenda', lang)}</h2><button className="text-button" onClick={onCalendar}>{lang === 'hi'?'पूरा कैलेंडर':'Full calendar'} <Icon name="arrow" size={15}/></button></div>
      <div className="week">{days.map((d, i) => <button key={i} aria-pressed={day === i} onClick={() => setDay(i)}
        aria-label={d.toLocaleDateString(locale(lang), {dateStyle: 'full'}) + ' · ' + due(i).length + ' ' + t('orders', lang)}>
        <small>{d.toLocaleDateString(locale(lang), { weekday: 'short' })}</small><b>{d.getDate()}</b><i className={due(i).length ? 'filled' : ''} /></button>)}</div>
      <div className="section-note">{days[day].toLocaleDateString(locale(lang), { weekday: 'long', day: 'numeric', month: 'short' })}</div>
      {orders && (due(day).length ? due(day).map((o) => <OrderRow key={o.id} o={o} lang={lang} onOpen={onOpenCustomer} />) : <p className="quiet">{t('noDelivery', lang)}</p>)}
      {late > 0 && <button className="overdue-link" onClick={onOrders}>{t('overdue', lang)} · {late}<Icon name="arrow" size={16} /></button>}
    </section>
    <section className="panel"><div className="panel-title"><h2>{t('recent', lang)}</h2>
      {!!orders?.length && <button className="text-button" onClick={onOrders}>{t('seeAll', lang)}<Icon name="arrow" size={15} /></button>}</div>
      {orders && (orders.length ? orders.slice(0, 6).map((o) => <OrderRow key={o.id} o={o} lang={lang} onOpen={onOpenCustomer} />) : <EmptyOrders lang={lang} onNew={onNew} onDemo={onDemo} />)}
    </section></div>
  </>;
}

export function Orders({ lang, onOpenCustomer, onNew, onCalendar }: { onCalendar:()=>void; lang: Lang; onOpenCustomer: OpenCustomer; onNew: () => void }) {
  const orders = useLiveQuery(() => db.orders.toArray(), []);
  const groups: { key: StrKey; list: Order[] }[] = [
    { key: 'overdue', list: [] }, { key: 'dueToday', list: [] }, { key: 'tomorrow', list: [] },
    { key: 'later', list: [] }, { key: 'noDate', list: [] }, { key: 'delivered', list: [] },
  ];
  for (const o of (orders ?? []).sort((a, b) => (a.delivery ?? '9').localeCompare(b.delivery ?? '9'))) {
    const d = daysFromToday(o.delivery);
    groups[o.status === 'delivered' ? 5 : d === undefined ? 4 : d < 0 ? 0 : d === 0 ? 1 : d === 1 ? 2 : 3].list.push(o);
  }
  return <><Heading title={t('orders', lang)} accessory={<button className="primary" onClick={onNew}><Icon name="plus" size={18} />{t('newOrder', lang)}</button>} />
    <button className="secondary mb-4" onClick={onCalendar}>{lang === 'hi'?'ऑर्डर कैलेंडर':'Order calendar'}</button>
    <div className="order-groups">{groups.filter((g) => g.list.length).map((g) =>
      <section className="panel" key={g.key}><div className="panel-title"><h2 className={g.key === 'overdue' ? 'late' : ''}>{t(g.key, lang)}</h2><span className="count">{g.list.length}</span></div>
        {g.list.map((o) => <OrderRow key={o.id} o={o} lang={lang} onOpen={onOpenCustomer} />)}</section>)}</div>
    {orders?.length === 0 && <div className="panel"><EmptyOrders lang={lang} onNew={onNew} /></div>}
  </>;
}

export function Customers({ lang, speechLang, onOpen, initialQuery = '' }: { lang: Lang; speechLang: string; onOpen: OpenCustomer; initialQuery?: string }) {
  const customers = useLiveQuery(() => db.customers.orderBy('createdAt').reverse().toArray(), []);
  const [q, setQ] = useState(initialQuery);
  const [adding, setAdding] = useState(false);
  const [ls, setLs] = useState<ListenState>('idle');
  const session = useRef<VoiceSession | null>(null);
  useEffect(() => () => session.current?.stop(), []);
  const all = customers ?? [];
  const term = q.trim().toLowerCase();
  const digits = term.replace(/\D/g, '');
  const list = term ? [...new Set([...matchNames(term, all).map((x) => x.item), ...all.filter((c) =>
    c.homeName?.toLowerCase().includes(term) || (digits.length > 0 && dialNumber(c.phone).includes(digits)))])] : all;
  const voiceSearch = () => {
    if (session.current?.isActive) { session.current.stop(); return; }
    session.current = new VoiceSession(speechLang, {
      onInterim: (x) => x && setQ(x),
      onFinal: (x) => { const r = parse(x); setQ(r.lookupName || r.name || x); session.current?.stop(); },
      onState: setLs,
    });
    session.current.start();
  };
  const live = ls === 'listening' || ls === 'hearing';
  return <><Heading title={t('customers', lang)} accessory={<button className="primary" onClick={() => setAdding(true)}><Icon name="plus" size={16} />{t('newCustomer',lang)}</button>} />
    {adding && <ContactSheet lang={lang} initial={{name:''}} onClose={() => setAdding(false)} onSave={async (contact) => onOpen(await saveContact(contact))} />}
    <div className="search-bar"><Icon name="search" size={20} /><input type="search" aria-label={t('search', lang)} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search', lang)} />
      {speechSupported() && <button className="mic-search" aria-pressed={live} aria-label={t(live ? 'listening' : 'speak', lang)} onClick={voiceSearch}><Icon name={live ? 'pause' : 'mic'} size={19} /></button>}</div>
    {ls === 'denied' && <p className="quiet" role="status">{lang === 'hi' ? 'माइक बंद है। ग्राहक का नाम लिखकर खोजें।' : 'Microphone access is off. Type a name to search.'}</p>}
    <div className="customer-list">{list.map((c) => <button key={c.id} className="customer-card" onClick={() => onOpen(c.id!)}>
      <span className="initial">{c.name.trim().split(/\s+/).slice(0,2).map((n) => Array.from(n)[0]).join('').toUpperCase()}</span>
      <span className="row-info"><strong>{c.name}</strong>{(c.phone || c.homeName) && <small>{[c.homeName,c.phone].filter(Boolean).join(' · ')}</small>}</span><Icon name="chev" size={16} /></button>)}</div>
    {customers && list.length === 0 && <p className="quiet empty-line">{t(q ? 'notFound' : 'noCustomers', lang)}</p>}
  </>;
}

export function CustomerDetail({ id, lang, onBack, onNewWith, onBill }: { id: number; lang: Lang; onBack: () => void; onBill: (order: Order) => void; onNewWith: (d: Draft) => void }) {
  const c = useLiveQuery(() => db.customers.get(id), [id]);
  const latest = useLiveQuery(() => latestMeasurements(id), [id]);
  const orders = useLiveQuery(() => db.orders.where('customerId').equals(id).reverse().sortBy('createdAt'), [id]) ?? [];
  const [editing, setEditing] = useState(false);
  if (!c || !latest) return <div aria-busy="true">…</div>;
  const startSame = () => onNewWith({ customerId: c.id, customerName: c.name, phone: c.phone, address: c.address, homeName: c.homeName,
    items: latest.length ? latest.map((l) => ({ garment: l.garment, measurements: { ...l.measurements } })) : [{ measurements: {} }], active: 0 });
  return <><button className="back-link" onClick={onBack}><Icon name="back" size={17} />{t('customers', lang)}</button>
    <Heading title={c.name} accessory={c.phone && <a className="secondary" href={'tel:' + c.phone}><Icon name="phone" size={16} />{t('call', lang)}</a>} />
    <section className="panel contact-panel"><div className="panel-title"><h2>{t('customerDetails',lang)}</h2>
      <button className="text-button" onClick={() => setEditing(true)}><Icon name="pencil" size={16} />{t('editProfile',lang)}</button></div>
      <dl>{([['homeName',c.homeName],['phonePh',c.phone],['address',c.address],['preferences',c.preferences]] as const).map(([label,value]) =>
        <div key={label}><dt>{t(label,lang)}</dt><dd>{value || '—'}</dd></div>)}</dl></section>
    {editing && <ContactSheet lang={lang} initial={c} onClose={() => setEditing(false)} onSave={async (contact) => { await saveContact(contact,c.id); setEditing(false); }} />}
    <button className="primary repeat-order" onClick={startSame}><Icon name="plus" size={18} />{t(latest.length ? 'sameMeasure' : 'newOrder', lang)}</button>
    <div className="detail-grid">{latest.map((l, i) => <section className="panel" key={i}><div className="panel-title"><h2>{garmentLabel(l.garment, lang)}</h2><small>{new Date(l.date).toLocaleDateString(locale(lang))}</small></div>
      <div className="measure-wrap"><MeasureGrid garment={l.garment} m={l.measurements} lang={lang} flash={new Set()} /></div></section>)}</div>
    {!!orders.length && <section className="panel"><div className="panel-title"><h2>{t('history', lang)}</h2></div>{orders.map((o) => <OrderRow key={o.id} o={o} lang={lang} onBill={onBill} />)}</section>}
  </>;
}

export function Saved({ order: original, lang, shopName, onHome, onNew, onCustomer, history }: { order: Order; lang: Lang; shopName: string; onHome: () => void; onNew: () => void; onCustomer: () => void; history?: boolean }) {
  const order = useLiveQuery(() => db.orders.get(original.id!), [original.id]) ?? original;
  const [editing, setEditing] = useState<Order | null>(null);
  const [changed, setChanged] = useState(false);
  const [catalogueEntry,setCatalogueEntry] = useState<DesignInput | null>(null);
  const [added,setAdded] = useState<number[]>([]);
  const [sourceIndex,setSourceIndex] = useState(0);
  const receipt = receiptText(order, shopName || 'Naap', String(order.id));
  const wa = `https://wa.me/${dialNumber(order.phone)}?text=${encodeURIComponent(receipt)}`;
  return <main className="saved-wrap"><Brand lang={lang} /><button className="back-link" onClick={onCustomer}><Icon name="back" size={16} />{order.customerName}</button>
    <section className="receipt"><div className="receipt-issuer"><strong>{order.studio?.shopName || shopName || 'Naap'}</strong>
      {[order.studio?.tailorName,order.studio?.shopPhone,order.studio?.shopAddress].filter(Boolean).map((v,i) => <div key={i}>{v}</div>)}</div>
    <h1>{t('bill', lang)} #{order.id}</h1><div className="receipt-meta">{new Date(order.createdAt).toLocaleDateString(locale(lang),{dateStyle:'long'})}{!history && ' · ' + t('saved', lang)}</div>
    <div className="bill-customer"><strong>{order.customerName}</strong>{order.phone && <div>{order.phone}</div>}{order.address && <div>{order.address}</div>}</div>
    <div className="receipt-copy">{order.items.map((item, i) => <section key={i}>
      <h2>{item.catalogueTitle || garmentLabel(item.garment,lang)}</h2>{item.catalogueTitle && <small>{garmentLabel(item.garment,lang)}</small>}
      {requirementLines(item.requirements,lang).map((line,k) => <p className="design-note" key={k}>{line}</p>)}{item.design && <p className="design-note">{t('design',lang)} · {item.design}</p>}<dl>{Object.entries(item.measurements).map(([key, value]) =>
        <div key={key}><dt>{fieldLabel(key as FieldKey, lang)}</dt><dd>{fmtNum(value)}″</dd></div>)}</dl>
      <button className="text-button catalogue-save" disabled={added.includes(i)} onClick={() => {
        setSourceIndex(i);
        setCatalogueEntry({ title:item.catalogueTitle || garmentLabel(item.garment,lang), garment:item.garment, description:item.design, kind:'portfolio',
          price: order.items.length === 1 ? order.price : undefined, materials:order.items.length === 1 ? order.materials : [] });
      }}><Icon name="hanger" size={16}/>{t(added.includes(i) ? 'saved' : 'saveToCatalogue',lang)}</button>
    </section>)}
    <dl className="receipt-totals">
      <div><dt>{lang==='hi'?'ऑर्डर लिया':'Booked on'}</dt><dd>{order.orderedOn ? fmtDate(order.orderedOn,lang) : new Date(order.createdAt).toLocaleDateString(locale(lang))}</dd></div>
      {order.delivery && <div><dt>{t('delivery', lang)}</dt><dd>{fmtDate(order.delivery, lang)}</dd></div>}
    </dl><BillBreakdown value={order} lang={lang} legacy={!order.studio && !order.materials} />{order.notes && <p>{order.notes}</p>}</div></section>
    {catalogueEntry && <DesignEditor initial={catalogueEntry} lang={lang} onClose={() => setCatalogueEntry(null)} onSaved={() => {
      setAdded((prev) => [...prev,sourceIndex]); setCatalogueEntry(null);
    }} />}
    <a href={wa} target="_blank" rel="noreferrer" className="primary wide"><Icon name="chat" size={19} />{t('sendWhatsapp', lang)}</a>
    <div className="receipt-actions"><button className="secondary" onClick={() => window.print()}>{t('print', lang)}</button>
      <button className="secondary" onClick={() => { setChanged(false); setEditing(order); }}>{t('editBill',lang)}</button></div>
    {changed && <p role="alert" className="quiet">{lang === 'hi' ? 'बिल दूसरी जगह बदला गया है। नया बिल देखकर दोबारा बदलें।' : 'This bill changed while you were editing it. Review the latest amounts and reopen the editor.'}</p>}
    {editing && <WorkSheet value={editing} lang={lang} onClose={() => setEditing(null)} onSave={async (work) => {
      await db.transaction('rw', db.orders, async () => {
        const current = await db.orders.get(editing.id!);
        if (!current || current.updatedAt !== editing.updatedAt) {
          setChanged(true); setEditing(null);
          return;
        }
        await db.orders.update(editing.id!, { ...work, updatedAt: Date.now() });
      });
      setEditing(null);
    }} />}
    <div className="receipt-actions"><button className="secondary" onClick={onHome}>{t('home', lang)}</button><button className="secondary" onClick={onNew}><Icon name="plus" size={16} />{t('newOrder', lang)}</button></div></main>;
}

export function SettingsScreen({ s, set, onSample }: SettingsProps & { onSample: () => void }) {
  const lang = s.lang;
  const exportData = async () => {
    const data = { settings: s, designs: await db.designs.toArray(), customers: await db.customers.toArray(), orders: await db.orders.toArray(), exportedAt: new Date().toISOString() };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = `naap-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return <><Heading title={t('settings', lang)} /><div className="settings-grid"><section className="panel settings-form">
    <h2 className="profile-title">{t('tailorProfile', lang)}</h2>
    {(['shopName','tailorName','shopPhone','shopAddress'] as const).map((key) => <label className="form-field" key={key}>
      <span>{t(key,lang)}</span><input value={s[key] ?? ''} type={key === 'shopPhone' ? 'tel' : 'text'} onChange={(e) => set({ [key]: e.target.value })} /></label>)}
    <LanguageChoice lang={lang} choose={(l) => set({ lang: l })} />
    <fieldset className="form-field"><legend>{t('speechLanguage', lang)}</legend><div className="choice-group">
      {SPEECH_LANGS.map((l) => <button key={l.code} aria-pressed={s.speechLang === l.code} onClick={() => set({ speechLang: l.code })}>{l.label}{s.speechLang === l.code && <Icon name="check" size={16} />}</button>)}
    </div></fieldset>
    <details className="requirements-fields"><summary>{lang==='hi'?'ऑनलाइन आवाज़ पहचान':'Online speech recognition'}</summary>
      <p className="quiet">{lang==='hi'?'इस कंप्यूटर पर हिंदी और अंग्रेज़ी पहचान मुफ़्त है। Groq इस्तेमाल करने के लिए सर्वर की .env फ़ाइल में GROQ_API_KEY जोड़कर ऐप फिर शुरू करें। फिर ऑर्डर में Groq चुनें।':'Local Hindi and English recognition is free. To enable Groq, put GROQ_API_KEY in the server’s .env file and restart Naap. You can then select Groq in the order screen.'}</p></details></section>
    <div className="settings-side"><Appearance s={s} set={set}/>
    <section className="panel"><div className="panel-title"><h2>{t('backup', lang)}</h2></div>
      <button className="settings-action" onClick={exportData}><Icon name="download" size={19} />{t('exportData', lang)}<Icon name="chev" size={15} /></button>
      <button className="settings-action" onClick={onSample}><Icon name="book" size={19} />{t('loadSample', lang)}<Icon name="chev" size={15} /></button></section></div></div></>;
}
