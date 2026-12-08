// Today: phone = a list for the busy hand; tablet = the counter (hand-over + money); laptop = the desk dashboard.
import { useMemo, useState } from 'react';
import { money } from '../lib/billing.ts';
import type { Order } from '../lib/db.ts';
import type { Lang } from '../lib/format.ts';
import { briefText, collectableToday, dueText, garmentsLine, isLate, lateDays, nextStatus, orderNo, shopDay } from '../lib/orders.ts';
import { localDay } from '../lib/schedule.ts';
import { speak, stopSpeaking } from '../lib/speech.ts';
import { I } from './Icon.tsx';
import { Money, OrderRow, StatusLine, statusWord, tr } from './kit.tsx';
import { OrderDetail, useStatusChange } from './OrderDetail.tsx';
import type { Shop } from './types.ts';

const HI_DAYS = ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'];
const HI_DAYS_SHORT = ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'];
const HI_MONTHS = ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'];
export const longDate = (d: Date, lang: Lang) => lang === 'hi' ? `${HI_DAYS[d.getDay()]}, ${d.getDate()} ${HI_MONTHS[d.getMonth()]}` : d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

type Filter = 'all' | 'collect' | 'due' | 'ready' | 'late';

export function Today({ orders, lang, shop, wide, counter, onOpen, onAsk, onFilter }: {
  orders: Order[]; lang: Lang; shop: Shop; wide: boolean; counter: boolean;
  onOpen: (o: Order) => void; onAsk: () => void; onFilter: (f: Filter) => void;
}) {
  const t = tr(lang);
  const now = new Date();
  const day = useMemo(() => shopDay(orders, now), [orders]); // eslint-disable-line react-hooks/exhaustive-deps
  const brief = briefText(day, lang, now);
  const [speaking, setSpeaking] = useState(false);
  const say = async () => { if (speaking) { stopSpeaking(); setSpeaking(false); return; } setSpeaking(true); try { await speak(brief, lang); } finally { setSpeaking(false); } };
  const upcoming = day.open.filter((o) => !isLate(o) && o.delivery && o.delivery > localDay(now) && o.status !== 'ready').sort((a, b) => a.delivery!.localeCompare(b.delivery!)).slice(0, 6);
  // Open work with no delivery date must not vanish from the day: listed last, so she can give it a date.
  const undated = day.open.filter((o) => !o.delivery && o.status !== 'ready');
  const nothing = !orders.length;

  const kpis = <div className="kpis">
    <button className="kpi" onClick={() => onFilter('collect')}><span className="k-lbl"><I n="wallet" s={18} />{t('लेना है', 'To collect')}</span>
      <span className="k-num num">{money(day.toCollect)}</span><span className="k-sub">{t(`आज मिले ${money(day.collectedToday)}`, `Got ${money(day.collectedToday)} today`)}</span></button>
    <button className="kpi" onClick={() => onFilter('due')}><span className="k-lbl"><I n="calendar" s={18} />{t('आज देना है', 'Due today')}</span>
      <span className="k-num num">{day.dueToday.length}</span><span className="k-sub">{t(`${day.dueToday.filter((o) => o.status === 'ready').length} तैयार`, `${day.dueToday.filter((o) => o.status === 'ready').length} ready`)}</span></button>
    <button className={'kpi okk' + (day.ready.length ? '' : ' zero')} onClick={() => onFilter('ready')}><span className="k-lbl"><I n="ready" s={18} />{t('तैयार रखे', 'Ready, waiting')}</span>
      <span className="k-num num">{day.ready.length}</span><span className="k-sub">{t(`इन पर ${money(day.readyBalance)} बाकी`, `${money(day.readyBalance)} due on these`)}</span></button>
    <button className={'kpi' + (day.late.length ? ' alert' : ' zero')} onClick={() => onFilter('late')}><span className="k-lbl"><I n="alert" s={18} />{t('लेट', 'Late')}</span>
      <span className="k-num num">{day.late.length}</span><span className="k-sub">{day.late[0] ? `${day.late[0].customerName}, ${t(`${lateDays(day.late[0])} दिन`, `${lateDays(day.late[0])} d`)}` : t('सब समय पर', 'All on time')}</span></button>
  </div>;

  const head = <div className="shophead">
    <div style={{ flex: 1 }}><div className="nm">{shop.shopName}</div><div className="dt">{longDate(now, lang)}</div></div>
    <button className="btn btn-quiet btn-sm" onClick={say} aria-pressed={speaking}><I n="speaker" s={20} />{speaking ? t('रोको', 'Stop') : t('सुनाओ', 'Read aloud')}</button>
  </div>;

  const briefCard = <div className="card card-pad" style={{ display: 'grid', gap: 8 }}>
    <div className="hstack"><I n="sun" s={20} /><b>{t('सुबह की बात', 'Morning brief')}</b><span className="t-meta">· {t('रिकॉर्ड से अपने-आप बनी', 'auto summary from your records')}</span></div>
    <p className="t-body">{brief}</p>
    <div><button className="btn btn-secondary btn-sm" onClick={say}><I n={speaking ? 'close' : 'play'} s={18} />{speaking ? t('रोको', 'Stop') : t('सुनें', 'Listen')}</button></div>
  </div>;

  const askBar = <button className="ask" onClick={onAsk}><span className="q"><b>{t('Naap से पूछें', 'Ask Naap')}</b> · {t('“प्रिया का कितना बाकी है?”', '“How much does Priya owe?”')}</span><span className="ask-mic"><I n="mic" s={20} /></span></button>;

  if (nothing) return <div className="main">
    {head}
    <div className="card card-pad stack">
      <p className="t-section">{t('अभी कोई ऑर्डर नहीं है।', 'No orders yet.')}</p>
      <p className="t-body ink2">{t('नीचे “फिटिंग” दबाइए और नाप बोलिए। Naap पर्ची लिखेगा, आप देखकर सेव करेंगे।', 'Tap “Fitting” and say the measurements. Naap writes the slip; you check and save it.')}</p>
      <div><a className="btn btn-secondary" href="/?sample"><I n="eye" s={20} />{t('नमूना दुकान देखें', 'See a sample shop')}</a></div>
    </div>
  </div>;

  // ---- Laptop: the desk ----
  if (wide) {
    const work = [...day.late, ...day.dueToday, ...day.ready.filter((o) => !day.dueToday.includes(o)), ...upcoming, ...undated];
    return <div className="main wide">
      <div className="pagehead"><div className="titles"><h1>{t('आज', 'Today')}</h1><p>{longDate(now, lang)} · {shop.shopName}</p></div>
        <button className="btn btn-secondary btn-sm" onClick={say}><I n="speaker" s={18} />{speaking ? t('रोको', 'Stop') : t('सुनाओ', 'Read aloud')}</button></div>
      {kpis}
      <div className="grid-side" style={{ marginTop: 20 }}>
        <section className="tblwrap" aria-label={t('आज का काम', "Today's work")}>
          <div className="hstack" style={{ padding: '12px 16px' }}><b className="t-section">{t('आज का काम', "Today's work")}</b><span className="t-meta">{t('पहले लेट, फिर आज की डिलीवरी, फिर तैयार', 'Late first, then due today, then ready')}</span></div>
          <table className="tbl"><thead><tr><th>{t('नंबर', 'No.')}</th><th>{t('ग्राहक', 'Customer')}</th><th>{t('क्या', 'Items')}</th><th>{t('डिलीवरी', 'Due')}</th><th>{t('कहाँ तक', 'Status')}</th><th className="r">{t('बाकी', 'Balance')}</th><th /></tr></thead>
            <tbody>{work.map((o) => <tr key={o.id} onClick={() => onOpen(o)}>
              <td className="ono">{orderNo(o)}</td><td><b>{o.customerName}</b></td><td>{garmentsLine(o, lang)}</td>
              <td className={isLate(o) ? 'late-t' : ''}>{dueText(o, lang)}</td><td><StatusLine o={o} lang={lang} /></td>
              <td className="r"><Money o={o} lang={lang} /></td><td className="r"><NextButton o={o} lang={lang} /></td></tr>)}
              {!work.length && <tr><td colSpan={7} className="empty">{t('आज के लिए कुछ बाकी नहीं।', 'Nothing pending today.')}</td></tr>}</tbody></table>
        </section>
        <aside className="stack">
          {briefCard}
          {askBar}
          <div className="card card-pad"><div className="hstack" style={{ marginBottom: 8 }}><I n="calendar" s={20} /><b>{t('इस हफ़्ते की डिलीवरी', 'Deliveries this week')}</b></div>
            <div className="wk">{day.week.map((w, i) => { const d = new Date(now.getTime() + i * 864e5); return <button key={w.day} className={i === 0 ? 'today' : ''} onClick={() => onFilter('all')} aria-label={`${longDate(d, lang)}: ${w.count}`}>
              <b>{w.count}</b><span className="bars">{Array.from({ length: Math.min(w.count, 8) }, (_, k) => <i key={k} />)}</span>
              <span>{i === 0 ? t('आज', 'Today') : lang === 'hi' ? HI_DAYS_SHORT[d.getDay()] : d.toLocaleDateString('en-IN', { weekday: 'short' })}</span></button>; })}</div></div>
        </aside>
      </div>
    </div>;
  }

  // ---- Tablet: the counter ----
  if (counter) return <Counter day={day} lang={lang} shop={shop} head={<>{head}{askBar}<div style={{ height: 12 }} />{briefCard}<div style={{ height: 12 }} />{kpis}</>} onOpen={onOpen} />;

  // ---- Phone ----
  return <div className="main">
    {head}
    {askBar}
    <div style={{ height: 10 }} />
    <button className="card hstack" style={{ width: '100%', padding: '10px 12px', textAlign: 'left' }} onClick={say}>
      <span className="btn btn-secondary btn-sm" style={{ borderRadius: 999, width: 40, padding: 0 }}><I n={speaking ? 'close' : 'play'} s={18} /></span>
      <span style={{ flex: 1 }}><b className="t-label">{t('सुबह की बात सुनें', 'Hear the morning brief')}</b><br /><span className="t-meta" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{brief}</span></span>
    </button>
    <div style={{ height: 10 }} />
    {kpis}
    {day.late.length > 0 && <List title={t('लेट', 'Late')} icon="alert" tone="late" list={day.late} lang={lang} onOpen={onOpen} />}
    <List title={t('आज देना है', 'Due today')} icon="calendar" list={day.dueToday} lang={lang} onOpen={onOpen} empty={t('आज कोई डिलीवरी नहीं।', 'Nothing due today.')} />
    {day.ready.filter((o) => !day.dueToday.includes(o)).length > 0 && <List title={t('तैयार, लेने आएँगे', 'Ready for pickup')} icon="ready" tone="ok" list={day.ready.filter((o) => !day.dueToday.includes(o))} lang={lang} onOpen={onOpen} />}
    {upcoming.length > 0 && <List title={t('आगे की डिलीवरी', 'Coming up')} icon="clock" list={upcoming} lang={lang} onOpen={onOpen} />}
    {undated.length > 0 && <List title={t('तारीख तय नहीं', 'No delivery date')} icon="calendar" list={undated} lang={lang} onOpen={onOpen} />}
  </div>;
}

function List({ title, icon, tone, list, lang, onOpen, empty }: { title: string; icon: 'alert' | 'calendar' | 'ready' | 'clock'; tone?: 'late' | 'ok'; list: Order[]; lang: Lang; onOpen: (o: Order) => void; empty?: string }) {
  return <section><div className={'sec-h ' + (tone ?? '')}><h2><I n={icon} s={20} />{title}</h2><span className="ct">{list.length}</span></div>
    <div className="rows">{list.map((o) => <OrderRow key={o.id} o={o} lang={lang} onOpen={onOpen} />)}{!list.length && <p className="empty">{empty}</p>}</div></section>;
}

/** The one next step, inline (laptop table, tablet). Writes the status timeline and offers undo. */
export function NextButton({ o, lang }: { o: Order; lang: Lang }) {
  const t = tr(lang);
  const change = useStatusChange(lang);
  const next = nextStatus(o.status);
  if (!next) return null;
  const label = next === 'delivered' ? t('दे दिया', 'Delivered') : next === 'ready' ? t('तैयार हुआ', 'Mark ready') : statusWord(next, lang);
  return <button className="btn btn-secondary btn-sm" onClick={(e) => { e.stopPropagation(); void change(o, next); }}><I n={next === 'delivered' ? 'delivered' : next === 'ready' ? 'ready' : 'arrow-r'} s={16} />{label}</button>;
}

function Counter({ day, lang, shop, head, onOpen }: { day: ReturnType<typeof shopDay>; lang: Lang; shop: Shop; head: React.ReactNode; onOpen: (o: Order) => void }) {
  const t = tr(lang);
  const pickup = [...new Set([...day.ready, ...day.dueToday.filter((o) => o.status === 'ready')])];
  const making = day.dueToday.filter((o) => o.status !== 'ready');
  const [sel, setSel] = useState<number | undefined>(pickup[0]?.id ?? making[0]?.id ?? day.late[0]?.id);
  const selected = [...pickup, ...making, ...day.late].find((o) => o.id === sel);
  const group = (title: string, icon: 'ready' | 'needle' | 'alert', list: Order[], tone?: string) => list.length > 0 && <section>
    <div className={'sec-h ' + (tone ?? '')}><h2><I n={icon} s={20} />{title}</h2><span className="ct">{list.length}</span></div>
    <div className="rows">{list.map((o) => <OrderRow key={o.id} o={o} lang={lang} selected={o.id === sel} onOpen={(x) => setSel(x.id)} />)}</div></section>;
  return <div className="main">
    {head}
    <div className="counter" style={{ marginTop: 8 }}>
      <div>
        {group(t('लेने आएँगे', 'Coming to collect'), 'ready', pickup, 'ok')}
        {group(t('आज बनना है', 'To finish today'), 'needle', making)}
        {group(t('लेट', 'Late'), 'alert', day.late, 'late')}
        {!pickup.length && !making.length && !day.late.length && <p className="empty card">{t('काउंटर पर आज कुछ बाकी नहीं।', 'Nothing waiting at the counter today.')}</p>}
        <p className="t-meta" style={{ marginTop: 12 }}>{t(`आज ${money(collectableToday(day))} तक मिल सकते हैं।`, `Up to ${money(collectableToday(day))} can come in today.`)}</p>
      </div>
      <div className="sticky">{selected ? <div className="card"><OrderDetail id={selected.id!} lang={lang} shop={shop} mode="counter" onClose={() => setSel(undefined)} onOpenFull={() => onOpen(selected)} /></div>
        : <p className="empty card">{t('बाईं तरफ़ से कोई ऑर्डर चुनें।', 'Pick an order on the left.')}</p>}</div>
    </div>
  </div>;
}
