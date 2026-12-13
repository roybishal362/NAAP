// Today: phone = a list for the busy hand; tablet = the counter (hand-over + money); laptop = the desk dashboard.
import { useMemo, useState } from 'react';
import { money } from '../lib/billing.ts';
import type { Order } from '../lib/db.ts';
import type { Lang } from '../lib/format.ts';
import { briefText, collectableToday, dueText, isLate, lateDays, nextStatus, orderNo, shopDay } from '../lib/orders.ts';
import { localDay } from '../lib/schedule.ts';
import { speak, stopSpeaking } from '../lib/speech.ts';
import { I } from './Icon.tsx';
import { TodayTodo } from './TodayTodo.tsx';
import { Logo } from './logo.tsx';
import { Money, OrderRow, StatusLine, statusWord, tr, Who, ItemsCell } from './kit.tsx';
import { OrderDetail, useStatusChange } from './OrderDetail.tsx';
import type { Shop } from './types.ts';
import { nm } from '../lib/names.ts';
import { GarmentThumb } from '../app/GarmentFigure.tsx';
import { garmentLabel } from '../lib/format.ts';

const FIRST = ['kurta', 'shirt', 'pant', 'blouse', 'kurti', 'salwar', 'lehenga', 'sherwani'];

const HI_DAYS = ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'];
const HI_DAYS_SHORT = ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'];
const HI_MONTHS = ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'];
export const longDate = (d: Date, lang: Lang) => lang === 'hi' ? `${HI_DAYS[d.getDay()]}, ${d.getDate()} ${HI_MONTHS[d.getMonth()]}` : d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

type Filter = 'all' | 'collect' | 'due' | 'ready' | 'late';

export function Today({ orders, lang, shop, wide, counter, onOpen, onAsk, onFilter, onStart }: {
  orders: Order[]; lang: Lang; shop: Shop; wide: boolean; counter: boolean;
  onOpen: (o: Order) => void; onAsk: () => void; onFilter: (f: Filter) => void; onStart: (garment?: string) => void;
}) {
  const t = tr(lang);
  const now = new Date();
  const day = useMemo(() => shopDay(orders, now), [orders]); // eslint-disable-line react-hooks/exhaustive-deps
  const brief = briefText(day, lang, now);
  const [deliveryDay,setDeliveryDay] = useState<string>();
  const selectedDay = day.week.find(w=>w.day===deliveryDay);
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
      <span className="k-num num">{day.late.length}</span><span className="k-sub">{day.late[0] ? `${nm(day.late[0].customerName, lang)}, ${t(`${lateDays(day.late[0])} दिन`, `${lateDays(day.late[0])} d`)}` : t('सब समय पर', 'All on time')}</span></button>
  </div>;

  const head = <div className="shophead">
    <Logo size={34} className="today-mark" />
    <div style={{ flex: 1 }}><div className="nm">{shop.shopName}</div><div className="dt">{longDate(now, lang)}</div></div>
    <button className="btn btn-quiet btn-sm" onClick={say} aria-pressed={speaking}><I n="speaker" s={20} />{speaking ? t('रोको', 'Stop') : t('सुनाओ', 'Read aloud')}</button>
  </div>;

  const askBar = <button className="ask" onClick={onAsk}><span className="q"><b>{t('Naap से पूछें', 'Ask Naap')}</b> · {t('“प्रिया का कितना बाकी है?”', '“How much does Priya owe?”')}</span><span className="ask-mic"><I n="mic" s={20} /></span></button>;

  if (nothing) return <div className="main firstrun">
    {head}
    <section className="fr-hero">
      <div>
        <h1>{t('पहली फिटिंग लें','Start a fitting')}</h1>
        <p>{t('कपड़ा चुनें। नाप बोलें या लिखें।','Choose a garment, then speak or type the measurements.')}</p>
        <div className="fr-cta">
          <button className="btn btn-primary" onClick={() => onStart()}><I n="mic" s={20} />{t('पहली फिटिंग, बोलकर', 'Start by voice')}</button>
          <a className="btn btn-secondary" href={`/app?sample&lang=${lang}`}><I n="eye" s={20} />{t('नमूना दुकान देखें', 'Explore a sample shop')}</a>
        </div>
      </div>
    </section>
    <h2 className="t-section" style={{ margin: '22px 0 10px' }}>{t('किसकी नाप लेनी है?', 'What are you measuring?')}</h2>
    <div className="fr-grid">{FIRST.map((g) => <button key={g} className="fr-card" onClick={() => onStart(g)}>
      <GarmentThumb garment={g} size={84} /><span>{garmentLabel(g, lang)}</span></button>)}</div>
  </div>;

  // ---- Laptop: the desk ----
  if (wide) {
    const work = selectedDay ? day.open.filter(o=>o.delivery===selectedDay.day)
      : [...new Set([...day.late,...day.dueToday,...day.ready,...upcoming,...undated])];
    const dayTitle = selectedDay && longDate(new Date(selectedDay.day+'T12:00:00'),lang);
    const queueTitle = dayTitle ? t('डिलीवरी · ','Deliveries · ')+dayTitle : t('काम की सूची','Work list');
    return <div className="main wide">
      <div className="pagehead desk-heading"><div className="titles"><p>{shop.shopName}</p><h1>{t('आज का काम', 'Today’s work')}</h1></div><time dateTime={localDay(now)}>{longDate(now,lang)}</time></div>
      <TodayTodo orders={orders} lang={lang} onOpen={onOpen} />
      {kpis}
      <div className="desk-tools">
        <details className="desk-brief"><summary><I n="sun" s={18}/>{t('सुबह की बात','Morning brief')}</summary>
          <div><p>{brief}</p><button className="linkbtn" onClick={say} aria-pressed={speaking}><I n="speaker" s={16}/>{speaking?t('रोको','Stop'):t('सुनाओ','Read aloud')}</button></div>
        </details>
        <button className="btn btn-quiet btn-sm" onClick={onAsk}><I n="mic" s={18}/>{t('Naap से पूछें','Ask Naap')}</button>
      </div>
      <div className="desk-queue">
        <section className="tblwrap" aria-label={t('आज का काम', "Today's work")}>
          <div className="queue-heading"><h2>{queueTitle}</h2>{selectedDay && <button className="linkbtn" onClick={()=>setDeliveryDay(undefined)}>{t('सभी काम','All work')}</button>}</div>
          <details className="desk-calendar"><summary><I n="calendar" s={16}/>{t('डिलीवरी तारीख चुनें','Filter by delivery date')}</summary>
            <div className="wk date-strip">{day.week.map((w,i)=>{
              const date = new Date(w.day+'T12:00:00');
              const weekday = i===0 ? t('आज','Today') : lang==='hi' ? HI_DAYS_SHORT[date.getDay()] : date.toLocaleDateString('en-IN',{weekday:'short'});
              return <button key={w.day} aria-pressed={selectedDay?.day===w.day} onClick={()=>setDeliveryDay(selectedDay?.day===w.day ? undefined : w.day)}
                aria-label={longDate(date,lang)+' · '+w.count+' '+t('डिलीवरी','deliveries')}><span>{weekday} {date.getDate()}</span><b>{w.count}</b></button>;
            })}</div>
          </details>
          <table className="tbl"><thead><tr><th>{t('नंबर', 'No.')}</th><th>{t('ग्राहक', 'Customer')}</th><th>{t('क्या', 'Items')}</th><th>{t('डिलीवरी', 'Due')}</th><th>{t('कहाँ तक', 'Status')}</th><th className="r">{t('बाकी', 'Balance')}</th><th /></tr></thead>
            <tbody>{work.map((o) => <tr key={o.id} onClick={() => onOpen(o)}>
              <td className="ono"><button className="linkbtn" onClick={e => { e.stopPropagation(); onOpen(o); }} aria-label={t("ऑर्डर खोलें", "Open order") + " " + orderNo(o)}>{orderNo(o)}</button></td><td><Who name={o.customerName} lang={lang} /></td><td><ItemsCell o={o} lang={lang} /></td>
              <td className={isLate(o) ? 'late-t' : ''}>{dueText(o, lang)}</td><td><StatusLine o={o} lang={lang} /></td>
              <td className="r"><Money o={o} lang={lang} /></td><td className="r"><NextButton o={o} lang={lang} /></td></tr>)}
              {!work.length && <tr><td colSpan={7} className="empty">{selectedDay ? t('इस दिन कोई डिलीवरी नहीं।','No deliveries on this date.') : t('आज के लिए कुछ बाकी नहीं।', 'Nothing pending today.')}</td></tr>}</tbody></table>
        </section>

      </div>
    </div>;
  }

  // ---- Tablet: the counter ----
  if (counter) return <Counter day={day} lang={lang} shop={shop} head={<>{head}<TodayTodo orders={orders} lang={lang} onOpen={onOpen} /><details className="day-summary"><summary>{t('दुकान का सारांश','Shop summary')}</summary>{kpis}{askBar}</details></>} onOpen={onOpen} />;

  // ---- Phone ----
  return <div className="main">
    {head}
    <TodayTodo orders={orders} lang={lang} onOpen={onOpen} />
    {day.late.length > 0 && <List title={t('लेट', 'Late')} icon="alert" tone="late" list={day.late} lang={lang} onOpen={onOpen} />}
    <List title={t('आज देना है', 'Due today')} icon="calendar" list={day.dueToday} lang={lang} onOpen={onOpen} empty={t('आज कोई डिलीवरी नहीं।', 'Nothing due today.')} />
    {day.ready.filter((o) => !day.dueToday.includes(o)).length > 0 && <List title={t('तैयार, लेने आएँगे', 'Ready for pickup')} icon="ready" tone="ok" list={day.ready.filter((o) => !day.dueToday.includes(o))} lang={lang} onOpen={onOpen} />}
    {upcoming.length > 0 && <List title={t('आगे की डिलीवरी', 'Coming up')} icon="clock" list={upcoming} lang={lang} onOpen={onOpen} />}
    {undated.length > 0 && <List title={t('तारीख तय नहीं', 'No delivery date')} icon="calendar" list={undated} lang={lang} onOpen={onOpen} />}
    <details className="day-summary"><summary>{t('दुकान का सारांश','Shop summary')}</summary>
    {askBar}
    <div style={{ height: 10 }} />
    <button className="card hstack" style={{ width: '100%', padding: '10px 12px', textAlign: 'left' }} onClick={say}>
      <span className="btn btn-secondary btn-sm" style={{ borderRadius: 999, width: 40, padding: 0 }}><I n={speaking ? 'close' : 'play'} s={18} /></span>
      <span style={{ flex: 1 }}><b className="t-label">{t('सुबह की बात सुनें', 'Hear the morning brief')}</b><br /><span className="t-meta" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{brief}</span></span>
    </button>
    <div style={{ height: 10 }} />
    {kpis}
    </details>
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
