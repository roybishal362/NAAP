// Money: what is owed (by how long it has waited), what came in, and a one-tap reminder from the tailor's own WhatsApp.
import { useMemo } from 'react';
import { money } from '../lib/billing.ts';
import type { Order } from '../lib/db.ts';
import { many, type Lang } from '../lib/format.ts';
import { balanceOf, collectedOn, dueReminder, duesByAge, garmentsLine, orderNo, payMethodLabel, waLink } from '../lib/orders.ts';
import { localDay } from '../lib/schedule.ts';
import { I } from './Icon.tsx';
import { relTime, tr } from './kit.tsx';
import type { Shop } from './types.ts';
import { nm } from '../lib/names.ts';

export function MoneyScreen({ orders, lang, shop, onOpen }: { orders: Order[]; lang: Lang; shop: Shop; onOpen: (o: Order) => void }) {
  const t = tr(lang);
  const now = new Date();
  const g = useMemo(() => duesByAge(orders, now), [orders]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = orders.reduce((s, o) => s + Math.max(0, balanceOf(o)), 0);
  const week = Array.from({ length: 7 }, (_, i) => collectedOn(orders, localDay(new Date(now.getTime() - i * 864e5)))).reduce((a, b) => a + b, 0);
  const log = orders.flatMap((o) => [...(o.payments ?? []).map((p) => ({ o, at: p.at, amount: p.amount, method: p.method })), ...(o.advance ? [{ o, at: o.createdAt, amount: o.advance, method: undefined as undefined }] : [])])
    .sort((a, b) => b.at - a.at).slice(0, 12);
  const remind = (o: Order) => waLink(o.phone, dueReminder(o, shop, lang));
  const group = (title: string, list: Order[], tone?: string) => list.length > 0 && <section>
    <div className={'sec-h ' + (tone ?? '')}><h2>{title}</h2><span className="ct">{list.length} · {money(list.reduce((s, o) => s + balanceOf(o), 0))}</span></div>
    <div className="rows">{list.map((o) => <div key={o.id} className="row">
      <button className="body" onClick={() => onOpen(o)} style={{ textAlign: 'left' }}><span className="nm">{nm(o.customerName, lang)}</span><span className="sub">{garmentsLine(o, lang)} · {orderNo(o)}</span></button>
      {o.phone && !/•/.test(o.phone) && <a className="btn btn-secondary btn-sm" target="_blank" rel="noreferrer" href={remind(o)}><I n="wa" s={16} />{t('याद दिलाओ', 'Remind')}</a>}
      <span className="money owed"><span className="amt num">{money(balanceOf(o))}</span><span className="lbl">{t('बाकी', 'due')}</span></span>
    </div>)}</div></section>;
  return <div className="main">
    <div className="pagehead"><div className="titles"><h1>{t('पैसा', 'Money')}</h1><p>{t('दुकान के रिकॉर्ड से', 'From your records')}</p></div></div>
    <div className="kpis">
      <div className="kpi"><span className="k-lbl"><I n="wallet" s={18} />{t('लेना है', 'To collect')}</span><span className="k-num num">{money(total)}</span><span className="k-sub">{t(`${orders.filter((o) => balanceOf(o) > 0).length} ऑर्डर`, many(orders.filter((o) => balanceOf(o) > 0).length, 'order'))}</span></div>
      <div className="kpi okk"><span className="k-lbl"><I n="cash" s={18} />{t('आज मिले', 'Got today')}</span><span className="k-num num">{money(collectedOn(orders, localDay(now)))}</span><span className="k-sub">{t('एडवांस + बाद के पैसे', 'Advances + later payments')}</span></div>
      <div className="kpi okk"><span className="k-lbl"><I n="calendar" s={18} />{t('7 दिन में मिले', 'Last 7 days')}</span><span className="k-num num">{money(week)}</span><span className="k-sub">{t('रिफ़ंड घटाकर', 'Refunds subtracted')}</span></div>
      <div className={'kpi' + (g.older.length ? ' alert' : ' zero')}><span className="k-lbl"><I n="clock" s={18} />{t('महीने से पुराना', 'Over a month')}</span><span className="k-num num">{money(g.older.reduce((s, o) => s + balanceOf(o), 0))}</span><span className="k-sub">{t(`${g.older.length} ऑर्डर`, many(g.older.length, 'order'))}</span></div>
    </div>
    {group(t('महीने से पुराना बाकी', 'Waiting over a month'), g.older, 'late')}
    {group(t('1–4 हफ़्ते पुराना बाकी', 'Waiting 1–4 weeks'), g.month)}
    {group(t('हफ़्ते भर से कम का बाकी', 'Waiting under a week'), g.week)}
    {group(t('अभी देना नहीं (कपड़ा बन रहा है)', 'Not due yet (still in work)'), g.notDue)}
    {total <= 0 && <p className="empty card">{t('किसी का पैसा बाकी नहीं।', 'Nothing is owed.')}</p>}
    <section><div className="sec-h"><h2><I n="history" s={20} />{t('हाल में मिले', 'Recent payments')}</h2></div>
      <div className="rows">{log.map((p, i) => <button key={i} className="row" onClick={() => onOpen(p.o)}>
        <span className="body"><span className="nm">{nm(p.o.customerName, lang)}</span><span className="sub">{relTime(p.at, lang)} · {p.method ? payMethodLabel(p.method, lang) : t('एडवांस', 'Advance')}</span></span>
        <span className={'money ' + (p.amount < 0 ? '' : 'paid')}><span className="amt num">{p.amount < 0 ? '−' + money(-p.amount) : money(p.amount)}</span><span className="lbl">{p.amount < 0 ? t('वापस', 'refund') : t('मिले', 'received')}</span></span></button>)}
        {!log.length && <p className="empty">{t('अभी कोई पैसा दर्ज नहीं।', 'No payments recorded yet.')}</p>}</div></section>
  </div>;
}
