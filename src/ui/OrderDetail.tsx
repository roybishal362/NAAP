import { UpiQr } from './UpiQr.tsx';
import { lazy, Suspense } from 'react';
import { GarmentNotes, DecisionRow } from '../app/GarmentNotes.tsx';
import { OrderReference } from '../app/GarmentReference.tsx';
import { GarmentFigure } from '../app/GarmentFigure.tsx';
import { agreedAnswer, decisionLine, isAgreed } from '../lib/decisions.ts';
import { Logo } from './logo.tsx';
import type { Item } from '../lib/parse.ts';
// The order: where it is, what's being made, the money, the customer's fit history, the cutter sheet, every change.
// Three postures: full page (phone), drawer (laptop), counter (tablet). Every write has undo.
import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { materialAmount, money, type Material } from '../lib/billing.ts';
import { changeOrder, db, deleteOrder, recordGoesAt, restoreRemoved, type Order } from '../lib/db.ts';
import { DayLoadPicker } from './DayLoadPicker.tsx';
import type { Draft } from '../lib/draft.ts';
import { pieceFitLines, fieldLabel, fmtDate, garmentFields, garmentLabel, receiptText, type Lang } from '../lib/format.ts';
import { CutterAttachments } from '../app/GarmentWorkTools.tsx';
import { WorkSheet } from '../app/ledger.tsx';
import { diffMeasurements } from '../lib/history.ts';
import { DesignEditor, type DesignInput } from '../app/Catalogue.tsx';
import { addPayment, editMeasurements, fitHistory, markFitted, repeatBase, setStatus, STAGES, undoStatus, type PaymentMethod, type Status } from '../lib/history.ts';
import { balanceOf, dueText, enIs, garmentsLine, hiAgree, isLate, lateDays, nextStatus, orderNo, payMethodLabel, readyMessage, totals, waLink } from '../lib/orders.ts';
import { requirementLines } from '../lib/requirements.ts';
import { reminderFile } from '../lib/schedule.ts';
import type { FieldKey } from '../lib/vocab.ts';
import { I } from './Icon.tsx';
import { Num, relTime, Sheet, STATUS_ICON, statusWord, tr, useToast } from './kit.tsx';
import type { Shop } from './types.ts';
import { nm } from '../lib/names.ts';

const SavedFittingAudio=lazy(()=>import('../app/FittingAudioNote.tsx').then(m=>({default:m.SavedFittingAudio})));

/** The call behind this order: its important points, the audio and every line, until 30 days after delivery. */
function CallRecord({ o, lang }: { o: Order; lang: Lang }) {
  const t = tr(lang);
  const audio = useLiveQuery(() => o.uid ? db.calls.get(o.uid).then(x => x ?? null) : null, [o.uid]);
  const conv = o.conversation;
  if (!conv && !audio) return null;
  const goes = recordGoesAt(o);
  const when = goes ? new Date(goes).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'long' }) : '';
  const secs = audio ? Math.round(audio.parts.reduce((s, p) => s + p.ms, 0) / 1000) : 0;
  return <details className="card card-pad call-record">
    <summary className="order-summary"><I n="mic" s={20} />{t('बातचीत का रिकॉर्ड', 'Call record')}{conv && <span className="t-meta"> · {t(`${conv.lines.length} बातें`, `${conv.lines.length} lines`)}</span>}{secs > 0 && <span className="t-meta"> · {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</span>}</summary>
    <p className="t-meta">{goes ? t(`${when} को अपने-आप हट जाएगा (डिलीवरी के 30 दिन बाद)।`, `Deleted by itself on ${when} (30 days after delivery).`)
      : t('डिलीवरी के 30 दिन बाद अपने-आप हट जाएगा। सिर्फ़ इसी फ़ोन पर है, बैकअप में नहीं।', 'Deleted by itself 30 days after delivery. On this phone only, not in backups.')}</p>
    {!!conv?.summary?.length && <><h3 className="t-label">{t('ज़रूरी बातें', 'Important points')}</h3><ul className="call-points">{conv.summary.map((p, i) => <li key={i}>{p}</li>)}</ul></>}
    {audio && audio.parts.map((p, i) => <CallAudioPart key={i} blob={p.blob} label={audio.parts.length > 1 ? t(`हिस्सा ${i + 1}`, `Part ${i + 1}`) : t('आवाज़', 'Audio')} />)}
    {conv && <ol className="call-lines">{conv.lines.map((l, i) => <li key={i} className={l.who}><span className="t-meta">{l.t} · {l.who === 'naap' ? 'Naap' : t('दुकान', 'Shop')}</span> {l.text}</li>)}</ol>}
    <button className="btn btn-quiet btn-sm" onClick={() => { if (confirm(t('यह बातचीत और उसकी आवाज़ अभी हटाएँ? वापस नहीं आएगी।', 'Delete this call record and its audio now? It cannot be undone.'))) void changeOrder(o.id!, x => ({ ...x, conversation: undefined, updatedAt: Date.now() })).then(() => o.uid ? db.calls.delete(o.uid) : undefined); }}>
      <I n="close" s={16} />{t('अभी हटाएँ', 'Delete now')}</button>
  </details>;
}
function CallAudioPart({ blob, label }: { blob: Blob; label: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => { const url = URL.createObjectURL(blob); setSrc(url); return () => URL.revokeObjectURL(url); }, [blob]);
  return src ? <label className="call-audio"><span className="t-label">{label}</span><audio controls preload="metadata" src={src} /></label> : null;
}

/** Change the status with a timeline entry and an undo toast. */
export function useStatusChange(lang: Lang) {
  const toast = useToast();
  const t = tr(lang);
  return useCallback(async (o: Order, status: Status) => {
    const next = await changeOrder(o.id!, (x) => setStatus(x, status));
    toast({ text: t(`${nm(o.customerName, lang)}: ${statusWord(status, lang)}`, `${nm(o.customerName, lang)}: ${statusWord(status, lang)}`), undo: async () => { await changeOrder(o.id!, (x) => x.status === status ? undoStatus(x) : x); } });
    return next;
  }, [toast, lang]); // eslint-disable-line react-hooks/exhaustive-deps
}

type Mode = 'page' | 'drawer' | 'counter';

export function OrderDetail({ id, lang, shop, mode, onClose, onOpenFull, onCustomer, onRepeat, onDeleted }: {
  id: number; lang: Lang; shop: Shop; mode: Mode; onClose?: () => void; onOpenFull?: () => void;
  onCustomer?: (customerId: number) => void; onRepeat?: (d: Draft) => void; onDeleted?: () => void;
}) {
  const t = tr(lang);
  const o = useLiveQuery(() => db.orders.get(id).then((x) => x ?? null), [id]);
  const others = useLiveQuery(() => o ? db.orders.where('customerId').equals(o.customerId).toArray() : [], [o?.customerId]) ?? [];
  const change = useStatusChange(lang);
  const toast = useToast();
  const [pay, setPay] = useState(false);
  const [edit, setEdit] = useState<{ item: number; key: FieldKey } | null>(null);
  const [bill, setBill] = useState(false);
  const [editingWork, setEditingWork] = useState<Order>();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [design, setDesign] = useState<{ item: number; input: DesignInput } | null>(null);
  const [savedDesigns, setSavedDesigns] = useState<number[]>([]);
  if (o === undefined) return <div className="card-pad muted">…</div>;
  if (o === null || !o) return <div className="card-pad"><p>{t('यह ऑर्डर अब नहीं है।', 'This order no longer exists.')}</p>{onClose && <button className="btn btn-secondary" onClick={onClose}>{t('बंद करें', 'Close')}</button>}</div>;

  const bal = balanceOf(o);
  const { total } = totals(o);
  const late = isLate(o);
  const next = nextStatus(o.status);
  const lastChange = o.statusHistory && o.statusHistory.length > 1 ? o.statusHistory[o.statusHistory.length - 1] : undefined;
  const updateGarment = async (i: number, editItem: (item: Item) => Item) => {
    await changeOrder(id, current => ({ ...current, updatedAt: Date.now(), items: current.items.map((item,index) => i === index ? editItem(item) : item) }), o.updatedAt);
  };

  const markDelivered = async () => { await change(o, 'delivered'); if (bal > 0) setPay(true); };
  const primary = next === 'delivered' ? <button className="btn btn-primary btn-lg" onClick={markDelivered}><I n="delivered" s={20} />{t('दे दिया', 'Delivered')}{bal > 0 && <span className="num"> · {money(bal)}</span>}</button>
    : next ? <button className="btn btn-primary btn-lg" onClick={() => void change(o, next)}><I n={next === 'ready' ? 'ready' : 'arrow-r'} s={20} />{t('अगला: ', 'Next: ')}{statusWord(next, lang)}</button>
    : <button className="btn btn-secondary btn-lg" onClick={() => void change(o, 'ready')}><I n="undo" s={20} />{t('वापस तैयार पर', 'Back to ready')}</button>;

  const head = <header className="stack" style={{ gap: 6 }}>
    {mode === 'page' && <div className="hstack noprint"><button className="backlink" onClick={onClose}><I n="chev-l" s={20} />{t('वापस', 'Back')}</button><span className="spacer" /><span className="ono">{orderNo(o)}</span></div>}
    {mode !== 'page' && <div className="hstack"><span className="ono">{orderNo(o)} · {t('लिया', 'booked')} {new Date(o.createdAt).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: lang === 'hi' ? 'long' : 'short' })}</span><span className="spacer" />
      {onOpenFull && <button className="btn btn-quiet btn-sm" onClick={onOpenFull}><I n="split" s={18} />{t('पूरा पेज', 'Full page')}</button>}
      {onClose && <button className="btn btn-quiet btn-sm" onClick={onClose}><I n="close" s={18} />{t('बंद', 'Close')}</button>}</div>}
    <h1 className="t-title"><button className="linkbtn" onClick={() => onCustomer?.(o.customerId)} style={{ font: 'inherit' }}>{nm(o.customerName, lang)}</button>{o.homeName && <span className="t-meta"> · {o.homeName}</span>}</h1>
    <p className="t-meta">{[o.phone, o.address].filter(Boolean).join(' · ')}</p>
    <div className="hstack">
      {o.phone && !/•/.test(o.phone) && <a className="btn btn-secondary btn-sm" href={'tel:' + o.phone.replace(/[^\d+]/g, '')}><I n="phone" s={18} />{t('फ़ोन', 'Call')}</a>}
      <span className={'chip ' + (late ? 'chip-late' : o.delivery && dueText(o, lang) === t('आज', 'Today') ? 'chip-live' : 'chip-outline')}><I n={late ? 'alert' : 'calendar'} />
        {late ? t(`लेट · ${lateDays(o)} दिन`, `Late · ${lateDays(o)} d`) : (o.delivery ? t('डिलीवरी ', 'Due ') + dueText(o, lang) : t('तारीख नहीं', 'No date'))}</span>
      {o.trial && o.status !== 'delivered' && <span className="chip chip-outline"><I n="tape" />{t('ट्रायल ', 'Trial ')}{fmtDate(o.trial, lang)}</span>}
      {o.rush && <span className="chip chip-due"><I n="clock" />{t('ज़रूरी', 'Urgent')}</span>}
    </div>
  </header>;

  const stepper = <section aria-label={t('कहाँ तक पहुँचा', 'Progress')}>
    <ol className="stepper">{STAGES.map((s, i) => {
      const cur = STAGES.indexOf(o.status);
      const cls = i < cur ? 'done' : i === cur ? 'cur' + (s === 'ready' ? ' okc' : '') : 'todo';
      return <li key={s} className={cls}><span className="dot"><I n={STATUS_ICON[s]} s={18} /></span>{statusWord(s, lang)}
        {i !== cur && <button aria-label={t(`${statusWord(s, lang)} पर करें`, `Set to ${statusWord(s, lang)}`)} onClick={() => void change(o, s)} />}</li>;
    })}</ol>
    {lastChange && <p className="t-meta hstack" style={{ justifyContent: 'center', marginTop: 6 }}>{relTime(lastChange.at, lang)} · {statusWord(lastChange.status, lang)}
      <button className="linkbtn" onClick={() => void changeOrder(o.id!, undoStatus)}><I n="undo" s={16} />{t('वापस', 'Undo')}</button></p>}
  </section>;

  const message = o.status === 'ready' ? readyMessage(o, shop, lang)
    : t(`*${shop.shopName}*\n${nm(o.customerName, lang)} जी, ${hiAgree(o).aap} ${garmentsLine(o, 'hi')} ट्रायल के लिए तैयार ${hiAgree(o).hai}। कृपया दुकान आ जाइए।`, `*${shop.shopName}*\n${nm(o.customerName, lang)}, your ${garmentsLine(o, 'en').toLowerCase()} ${enIs(o)} ready for a trial. Please come to the shop.`);
  // The customer's own copy (the old "saved" receipt): measurements, bill, every payment and the balance.
  const slipShop = o.studio ?? shop;
  const slip = receiptText({ ...o, customerName: nm(o.customerName, lang), homeName: undefined, studio: { ...slipShop, shopName: nm(slipShop.shopName, lang), tailorName: nm(slipShop.tailorName, lang) } }, nm(shop.shopName, lang) || 'Naap', orderNo(o));
  const qrCard = o.status !== 'delivered' && bal > 0 && <UpiQr upiId={shop.upiId} shopName={shop.shopName} options={[{ label: t('बाकी', 'Balance'), amount: bal }]} note={'Naap ' + orderNo(o)} lang={lang} />;
  const readyCard = (o.status === 'ready' || o.status === 'trial') && <section className="card card-pad stack">
    <b className="hstack"><I n="wa" s={20} />{o.status === 'ready' ? t('ग्राहक को बताएँ कि तैयार है', 'Tell the customer it is ready') : t('ट्रायल के लिए बुलाएँ', 'Call for the trial')}</b>
    <div className="wa-msg">{message}</div>
    <p className="t-meta">{t('नाप मैसेज में नहीं जाते।', 'Measurements are never included.')}{!shop.upiId && o.status === 'ready' && t(' सेटिंग में UPI ID डालें तो मैसेज में जुड़ जाएगी।', ' Add a UPI ID in Settings to include it.')}</p>
    <a className="btn btn-secondary" target="_blank" rel="noreferrer" href={waLink(o.phone, message)}
      onClick={() => void changeOrder(o.id!, (x) => ({ ...x, sharedAt: Date.now(), updatedAt: Date.now() }))}><I n="wa" s={20} />{t('WhatsApp पर भेजो', 'Send on WhatsApp')}</a>
    {o.sharedAt && <p className="t-meta">{t('भेजा: ', 'Sent: ')}{relTime(o.sharedAt, lang)}</p>}
  </section>;

  const items = <section className="stack">
    <div className="sec-h" style={{ margin: '4px 0 0' }}><h2><I n="tape" s={20} />{t('क्या सिल रहा है · नाप इंच में', 'Garments · inches')}</h2><button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditingWork(o)}>{t('डिज़ाइन और बिल', 'Design & billing')}</button></div>
    {o.items.map((it, i) => {
      const keys = [...new Set([...garmentFields(it.garment), ...(Object.keys(it.measurements) as FieldKey[])])].filter((k) => it.measurements[k] !== undefined || garmentFields(it.garment).includes(k));
      const fit = o.fitted?.find((f) => f.item === i);
      const changed = new Set((o.changes ?? []).filter((c) => c.item === i && c.piece===undefined && c.at > o.createdAt).map((c) => c.field));
      return <div key={i} className="card card-pad stack" style={{ gap: 10 }}>
        <div className="hstack"><b className="t-section">{garmentLabel(it.garment, lang)}{(it.quantity ?? 1) > 1 && ` × ${it.quantity}`}</b>{it.catalogueTitle && <span className="t-meta">{it.catalogueTitle}</span>}<span className="spacer" />
          {fit ? <span className="chip chip-ok"><I n="check" />{t('फ़िट बैठा', 'Fitted well')}</span>
            : STAGES.indexOf(o.status) >= STAGES.indexOf('trial') && <button className="btn btn-secondary btn-sm" onClick={() => void changeOrder(o.id!, (x) => markFitted(x, i))}><I n="check" s={16} />{t('फ़िट बैठा', 'Fitted well')}</button>}</div>
        <div className="item-fig">{it.garment && <GarmentFigure garment={it.garment} values={it.measurements} sleeve={it.requirements?.sleeve} notes={it.decisions} lang={lang} width={190} onPick={(k) => setEdit({ item: i, key: k })} />}
          <div className="cells">{keys.map((k) => { const v = it.measurements[k]; return <button key={k} className={'cell' + (v === undefined ? ' empty' : changed.has(k) ? ' changed' : '')} onClick={() => setEdit({ item: i, key: k })} aria-label={`${fieldLabel(k, lang)} ${v ?? ''}, ${t('बदलें', 'edit')}`}>
          <span className="c-lbl">{fieldLabel(k, lang)}{changed.has(k) && <span className="tag">{t('बदला', 'changed')}</span>}</span><span className="c-val"><Num v={v} /></span></button>; })}</div></div>
        {(it.design || requirementLines(it.requirements, lang).length > 0) && <p className="t-body ink2">{[it.design, ...requirementLines(it.requirements, lang)].filter(Boolean).join(' · ')}</p>}
        <GarmentNotes item={it} lang={lang} update={editItem=>updateGarment(i,editItem)}/>
        <OrderReference item={it} lang={lang} update={editItem=>updateGarment(i,editItem)}/>
        <FitTable orders={others} garment={it.garment} current={o} item={i} lang={lang} />
      </div>;
    })}
    {!!o.questions?.length && <section className="card card-pad garment-notes"><h3>{t('पूरे ऑर्डर की बातें','Whole-order notes')}</h3>
      {o.questions.map((q,idx)=><DecisionRow key={idx} note={q} lang={lang} onResolve={async answer => {
        await changeOrder(id,x=>({...x,updatedAt:Date.now(),questions:x.questions?.map((v,n)=>n===idx && v.at===q.at ? agreedAnswer(v,answer) : v)}));
      }}/>)}</section>}
  </section>;

  const ledger = <section className="card card-pad stack">
    <div className="hstack"><b className="hstack t-section"><I n="rupee" s={20} />{t('पैसा', 'Money')}</b><span className="spacer" /><button className="btn btn-quiet btn-sm" onClick={() => setBill(true)}><I n="edit" s={16} />{t('बिल बदलें', 'Edit bill')}</button></div>
    <div className="ledger">
      {o.price !== undefined && <div className="ln"><span>{t('सिलाई', 'Stitching')}<small>{garmentsLine(o, lang)}</small></span><span className="num">{money(o.price)}</span></div>}
      {o.shipping !== undefined && <div className="ln"><span>{t('डिलीवरी शुल्क','Shipping')}</span><span className="num">{money(o.shipping)}</span></div>}
      {(o.materials ?? []).map((m, i) => <div className="ln" key={i}><span>{m.name}<small>{m.quantity} {m.unit}</small></span><span className="num">{money(materialAmount(m))}</span></div>)}
      {total !== undefined && <div className="ln total"><span>{t('कुल', 'Total')}</span><span className="num">{money(total)}</span></div>}
      {!!o.advance && <div className="ln pay"><span>{t('एडवांस', 'Advance')}<small>{new Date(o.createdAt).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: lang === 'hi' ? 'long' : 'short' })}</small></span><span className="num">− {money(o.advance)}</span></div>}
      {(o.payments ?? []).map((p) => <div className={'ln ' + (p.amount < 0 ? 'refund' : 'pay')} key={p.at}><span>{p.amount < 0 ? t('वापस किए', 'Refund') : t('मिले', 'Received')}<small>{relTime(p.at, lang)} · {payMethodLabel(p.method, lang)}</small></span><span className="num">{p.amount < 0 ? '+ ' + money(-p.amount) : '− ' + money(p.amount)}</span></div>)}
      {total !== undefined ? <div className={'ln bal' + (bal <= 0 ? ' paid' : '')}><span><I n={bal <= 0 ? 'check' : 'rupee'} s={18} />{bal <= 0 ? t('पूरा मिला', 'Fully paid') : t('बाकी लेना है', 'Balance due')}</span><span className="num">{money(Math.max(0, bal))}</span></div>
        : <p className="t-meta">{t('अभी दाम नहीं लिखा।', 'No price yet.')}</p>}
    </div>
    <div className="hstack noprint" style={{ flexWrap: 'wrap' }}><button className="btn btn-secondary" onClick={() => setPay(true)}><I n="cash" s={20} />{t('₹ मिले', 'Got ₹')}</button>
      <a className="btn btn-quiet" target="_blank" rel="noreferrer" href={waLink(o.phone, slip)}><I n="wa" s={20} />{t('ग्राहक को पर्ची भेजो', 'Send the customer slip')}</a></div>
    <p className="t-meta">{t('पर्ची में नाप, बिल, जमा और बाकी जाते हैं: ग्राहक की अपनी कॉपी।', 'The slip has measurements, bill, payments and balance: the customer’s own copy.')}</p>
  </section>;

  const cutter = <section className="card card-pad stack">
    <div className="hstack"><b className="hstack t-section"><I n="scissors" s={20} />{t('कारीगर के लिए', 'For the cutter')}</b><span className="spacer" /><button className="btn btn-secondary btn-sm" onClick={() => print()}><I n="print" s={18} />{t('कटिंग पर्ची छापो', 'Print cutter sheet')}</button></div>
    <div className="cutter printme"><div className="cutter-brand"><Logo size={24} word print/><b>{t('कटिंग पर्ची','Cutter sheet')}</b></div>{o.items.map((it, i) => <div key={i} style={{ marginBottom: 10 }}>
      <div className="chd"><span>{orderNo(o)} · {garmentLabel(it.garment, lang)}{(it.quantity ?? 1) > 1 && ` × ${it.quantity}`}{o.items.length > 1 ? ` (${i + 1}/${o.items.length})` : ''}</span><span>{o.delivery ? fmtDate(o.delivery, lang) : ''}</span></div>
      {it.garment==='kurti' && <GarmentFigure garment="kurti" sleeve={it.requirements?.sleeve} notes={it.decisions} values={it.measurements} lang={lang}/>}
      {it.catalogueTitle && <p className="cut-title">{it.catalogueTitle}</p>}
      <h3 className="cut-unit">{t('नाप · इंच', 'Measurements · inches')}</h3>
      <div className="cgrid">{(Object.entries(it.measurements) as [FieldKey, number][]).map(([k, v]) => <div key={k}><span>{fieldLabel(k, lang)}</span><b><Num v={v} /></b></div>)}</div>
      {(it.design || requirementLines(it.requirements, lang).length > 0) && <p style={{ marginTop: 6 }}>{[it.design, ...requirementLines(it.requirements, lang)].filter(Boolean).join(' · ')}</p>}
      {pieceFitLines(it,lang).map(line=><p key={line}><b>{line}</b></p>)}
      <CutterAttachments item={it} lang={lang} />
      {it.referenceDetail && <p>{t('फ़ोटो का विवरण · ','Photo detail · ')}{it.referenceDetail}</p>}
      {it.decisions?.filter(n=>n.kind==='question').map(n=><p key={n.id} className={isAgreed(n)?'agreed-cut':'open'}>{decisionLine(n,lang)}</p>)}
    </div>)}
      {o.questions?.map((q,i)=><p key={i} className={isAgreed(q)?'agreed-cut':'open'}>{t('पूरा ऑर्डर · ','Whole order · ')}{decisionLine(q,lang)}</p>)}
      <p className="t-meta noprint" style={{ marginTop: 6 }}>{t('इस पर्ची पर दाम और फ़ोन नंबर नहीं छपते।', 'No prices or phone numbers on this sheet.')}</p>
    </div>
  </section>;

  const timeline = <History o={o} lang={lang} />;

  const actions = <div className="actionbar noprint"><button className="btn btn-secondary btn-lg" onClick={() => setPay(true)}><I n="cash" s={20} />{t('₹ मिले', 'Got ₹')}</button>{primary}</div>;

  const more = <section className="stack noprint" style={{ marginTop: 8 }}>
    {o.delivery && o.status !== 'delivered' && <button className="btn btn-quiet" onClick={() => {
      const file = reminderFile(o, lang); if (!file) return;
      const url = URL.createObjectURL(new Blob([file], { type: 'text/calendar;charset=utf-8' }));
      const a = document.createElement('a'); a.href = url; a.download = `naap-${orderNo(o)}.ics`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }}><I n="calendar" s={20} />{t('फ़ोन के कैलेंडर में डिलीवरी याद रखें', 'Add the delivery to the phone calendar')}</button>}
    {o.items.map((it, i) => <button key={i} className="btn btn-quiet" disabled={savedDesigns.includes(i)}
      onClick={() => setDesign({ item: i, input: { title: it.catalogueTitle || garmentLabel(it.garment, lang), garment: it.garment, description: it.design, requirements: structuredClone(it.requirements), kind: 'portfolio',
        price: o.items.length === 1 && (it.quantity ?? 1)===1 ? o.price : undefined, materials: o.items.length === 1 && (it.quantity ?? 1)===1 ? structuredClone(o.materials ?? []) : [] } })}>
      <I n={savedDesigns.includes(i) ? 'check' : 'hanger'} s={20} />{savedDesigns.includes(i) ? t('कैटलॉग में सहेजा', 'Saved to the catalogue') : t(`कैटलॉग में सहेजें · ${garmentLabel(it.garment, 'hi')}${o.items.length > 1 ? ` (${i + 1}/${o.items.length})` : ''}`, `Save to catalogue · ${garmentLabel(it.garment, 'en')}${o.items.length > 1 ? ` (${i + 1}/${o.items.length})` : ''}`)}</button>)}
    {onRepeat && <button className="btn btn-secondary" onClick={() => onRepeat(repeatDraft(o, others))}><I n="history" s={20} />{t('इसी ग्राहक का नया ऑर्डर (पिछला नाप)', 'New order for this customer (last fit)')}</button>}
    {confirmDelete ? <div className="card card-pad stack" style={{ borderColor: 'var(--late)' }}>
      <p>{t('यह ऑर्डर हटाना है? नाप, पैसा और इतिहास भी हट जाएँगे। 10 सेकंड तक वापस ला सकते हैं।', 'Delete this order? Its measurements, money and history go too. You can undo for 10 seconds.')}</p>
      <div className="hstack"><button className="btn btn-secondary" onClick={() => setConfirmDelete(false)}>{t('रहने दो', 'Cancel')}</button>
        <button className="btn btn-danger" onClick={async () => { const removed = await deleteOrder(o.id!); toast({ text: t('ऑर्डर हटाया', 'Order deleted'), undo: () => restoreRemoved(removed) }); onDeleted?.(); }}><I n="close" s={18} />{t('हाँ, हटाओ', 'Yes, delete')}</button></div>
    </div> : <button className="btn btn-quiet late-t" onClick={() => setConfirmDelete(true)}><I n="close" s={18} />{t('ऑर्डर हटाओ', 'Delete order')}</button>}
  </section>;

  const sheets = <>
    {pay && <PaySheet o={o} lang={lang} onClose={() => setPay(false)} />}
    {edit && <MeasureSheet o={o} item={edit.item} field={edit.key} lang={lang} onClose={() => setEdit(null)} />}
    {editingWork && <WorkSheet value={editingWork} lang={lang} onClose={() => setEditingWork(undefined)} onSave={async work => {
      const now = Date.now();
      await changeOrder(editingWork.id!, current => ({ ...current, ...work,
        changes: [...(current.changes ?? []), ...diffMeasurements(current.items,work.items,'tap',now)],
        updatedAt: now }), editingWork.updatedAt);
      setEditingWork(undefined);
    }} />}
    {bill && <BillSheet o={o} lang={lang} onClose={() => setBill(false)} />}
    {design && <DesignEditor initial={design.input} lang={lang} onClose={() => setDesign(null)}
      onSaved={() => { setSavedDesigns((v) => [...v, design.item]); setDesign(null); toast({ text: t('कैटलॉग में सहेजा', 'Saved to the catalogue') }); }} />}
  </>;

  if (mode === 'counter') return <div className="card-pad stack">{head}{stepper}{ledger}
    <div className="stack">{next === 'delivered' && <button className="btn btn-primary btn-lg btn-block" onClick={markDelivered}><I n="delivered" s={20} />{t('दे दिया', 'Delivered')}{bal > 0 && <span className="num">· {money(bal)} {t('मिले', 'received')}</span>}</button>}
      {readyCard}{qrCard}</div>{sheets}</div>;

  return <div className={mode === 'drawer' ? 'card-pad stack' : 'main stack'} style={{ gap: 16 }}>
    {head}{qrCard}{stepper}{items}{actions}{readyCard}{cutter}{ledger}
    <CallRecord o={o} lang={lang} />
    <details><summary className="order-summary">{t('ऑर्डर का इतिहास','Order history')}</summary>{timeline}</details>
    <details><summary className="order-summary">{t('ऑर्डर के अन्य विकल्प','More order actions')}</summary>{more}</details>{sheets}
  </div>;
}

function repeatDraft(o: Order, others: Order[]): Draft {
  return { customerId: o.customerId, customerName: o.customerName, phone: o.phone, homeName: o.homeName, address: o.address, active: 0,
    items: o.items.map((it) => {
      const separateFits=o.items.some(other=>other!==it && other.garment===it.garment);
      const previous=separateFits ? it.measurements : repeatBase(others,it.garment)?.measurements ?? it.measurements;
      return {garment:it.garment,catalogueTitle:it.catalogueTitle,design:it.design,requirements:structuredClone(it.requirements),measurements:{...previous}};
    }),
    repeatFrom: o.id };
}

/** The customer's history for this garment: first fitting, alterations, the fit that worked, and this order. */
function FitTable({ orders, garment, current, item, lang }: { orders: Order[]; garment?: string; current: Order; item: number; lang: Lang }) {
  const t = tr(lang);
  const rows = useMemo(() => fitHistory(orders.filter((x) => x.id !== current.id), garment).slice(-3), [orders, garment, current.id]);
  if (!rows.length) return null;
  const now = current.items[item].measurements;
  const fields = [...new Set([...Object.keys(now), ...rows.flatMap((r) => Object.keys(r.measurements))])] as FieldKey[];
  const label = (k: string) => k === 'first' ? t('पहला', 'First') : k === 'alteration' ? t('बदलाव', 'Altered') : t('फ़िट बैठा ✓', 'Fitted ✓');
  const fitted = rows.filter((r) => r.kind === 'fitted').pop();
  return <details>
    <summary className="linkbtn" style={{ cursor: 'pointer' }}><I n="history" s={18} />{t('इस ग्राहक का पिछला नाप', "This customer's past fits")}</summary>
    <div style={{ overflowX: 'auto', marginTop: 8 }}><table className="fit"><thead><tr><th>{t('नाप', 'Field')}</th>
      {rows.map((r, i) => <th key={i} className={r.kind === 'fitted' ? 'good' : ''}>{label(r.kind)}<br />{new Date(r.at).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: lang === 'hi' ? 'long' : 'short' })}</th>)}
      <th>{t('अब', 'Now')}</th></tr></thead>
      <tbody>{fields.map((k) => <tr key={k}><td>{fieldLabel(k, lang)}</td>{rows.map((r, i) => <td key={i} className={r.kind === 'fitted' ? 'good' : ''}><Num v={r.measurements[k]} /></td>)}
        <td className={'cur' + (fitted && now[k] !== undefined && fitted.measurements[k] !== undefined && fitted.measurements[k] !== now[k] ? ' diff' : '')}><Num v={now[k]} /></td></tr>)}</tbody></table></div>
    {rows.some((r) => r.reason) && <p className="t-meta" style={{ marginTop: 6 }}>{rows.filter((r) => r.reason).map((r) => r.reason).join(' · ')}</p>}
  </details>;
}

function History({ o, lang }: { o: Order; lang: Lang }) {
  const t = tr(lang);
  const [removeError,setRemoveError]=useState(false);
  const ev: { at: number; dot: string; icon: Parameters<typeof I>[0]['n']; what: React.ReactNode }[] = [];
  ev.push({ at: o.createdAt, dot: '', icon: 'new', what: <>{t('ऑर्डर बना', 'Order created')}{o.advance ? <> · {money(o.advance)} {t('एडवांस', 'advance')}</> : null}</> });
  (o.statusHistory ?? []).slice(1).forEach((h) => ev.push({ at: h.at, dot: h.status === 'ready' ? 'ok' : '', icon: STATUS_ICON[h.status], what: statusWord(h.status, lang) }));
  (o.payments ?? []).forEach((p) => ev.push({ at: p.at, dot: 'money', icon: 'rupee', what: <>{p.amount < 0 ? t('वापस किए ', 'Refunded ') + money(-p.amount) : money(p.amount) + t(' मिले', ' received')} <span className="via">{payMethodLabel(p.method, lang)}</span></> }));
  (o.changes ?? []).filter((c) => c.at > o.createdAt).forEach((c) => ev.push({ at: c.at, dot: 'edit', icon: 'edit', what: <>{garmentLabel(o.items[c.item]?.garment, lang)} · {c.piece && (lang==='hi'?'पीस ':'Piece ')+c.piece+' · '}{fieldLabel(c.field, lang)} <span className="delta"><s>{c.from ?? '—'}</s> → {c.to ?? '—'}</span> <span className="via">{c.source === 'voice' ? t('बोलकर', 'by voice') : c.source === 'repeat' ? t('पिछले नाप से', 'from last fit') : t('हाथ से', 'by hand')}</span>{c.reason && <span className="t-meta"> · {c.reason}</span>}</> }));
  (o.fitted ?? []).forEach((f) => ev.push({ at: f.at, dot: 'ok', icon: 'check', what: <>{garmentLabel(o.items[f.item]?.garment, lang)} {t('फ़िट बैठा', 'fitted well')}</> }));
  (o.questions ?? []).forEach((q) => { ev.push({ at: q.at, dot: '', icon: 'check-q', what: <>{t('पूछना है: ', 'To agree: ')}{q.text}</> }); if (isAgreed(q)) ev.push({ at: q.doneAt!, dot: 'ok', icon: 'check', what: <>{t('तय हुआ: ', 'Agreed: ')}{q.text}{q.answer && ` → ${q.answer}`}</> }); });
  if (o.sharedAt) ev.push({ at: o.sharedAt, dot: '', icon: 'wa', what: t('ग्राहक को WhatsApp भेजा', 'WhatsApp sent to the customer') });
  const fittingLog = (o.changes ?? []).filter((c) => c.at <= o.createdAt);
  ev.sort((a, b) => b.at - a.at);
  return <section className="card card-pad">
    <b className="hstack t-section" style={{ marginBottom: 12 }}><I n="history" s={20} />{t('क्या-क्या बदला', 'History')}</b>
    <Suspense fallback={null}><SavedFittingAudio uid={o.uid} lang={lang}/></Suspense>
    {o.fittingRecord && <details><summary>{t('सहेजा हुआ फिटिंग सारांश','Saved fitting record')}</summary>
      <p>{t('दुकान संचालक ने जाँचा','Reviewed by the shop operator')} · {new Date(o.fittingRecord.at).toLocaleDateString()}</p>
      <ul>{o.fittingRecord.lines.map((line,i)=><li key={i}>{line}</li>)}</ul>
      <button className="btn btn-quiet" onClick={()=>{void changeOrder(o.id!,current=>({...current,fittingRecord:undefined,updatedAt:Date.now()}),o.updatedAt).catch(()=>setRemoveError(true));}}>{t('इस रिकॉर्ड को हटाएँ','Remove saved summary')}</button>
      {removeError && <p role="alert">{t('ऑर्डर बदल गया। फिर कोशिश करें।','The order changed. Try again.')}</p>}
    </details>}
    <ol>{ev.map((e, i) => <li className="tl-item" key={i}><span className={'tl-dot ' + e.dot}><I n={e.icon} s={16} /></span><div><div className="tl-what">{e.what}</div><div className="tl-when">{relTime(e.at, lang)}</div></div></li>)}</ol>
    {fittingLog.length > 0 && <details style={{ marginTop: 4 }}><summary className="linkbtn" style={{ cursor: 'pointer' }}>{t(`फिटिंग में क्या सुना (${fittingLog.length})`, `What was heard at the fitting (${fittingLog.length})`)}</summary>
      <ol style={{ marginTop: 8, display: 'grid', gap: 6 }}>{fittingLog.map((c, i) => <li key={i} className="t-meta"><b className="ink2">{c.piece && (lang==='hi'?'पीस ':'Piece ')+c.piece+' · '}{fieldLabel(c.field, lang)} <span className="delta"><s>{c.from ?? ''}</s>{c.from !== undefined && ' → '}{c.to ?? '—'}</span></b> {c.heard && <>· “{c.heard}”</>} <span className="via">{c.source === 'voice' ? t('बोलकर', 'voice') : t('हाथ से', 'hand')}</span></li>)}</ol></details>}
  </section>;
}

function PaySheet({ o, lang, onClose }: { o: Order; lang: Lang; onClose: () => void }) {
  const t = tr(lang);
  const toast = useToast();
  const bal = balanceOf(o);
  const [amount, setAmount] = useState(bal > 0 ? String(bal) : '');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [refund, setRefund] = useState(false);
  const n = Number(amount);
  const ok = Number.isFinite(n) && n > 0 && n < 1e7;
  const save = async () => {
    if (!ok) return;
    const value = refund ? -n : n;
    const at = Date.now();
    await changeOrder(o.id!, (x) => addPayment(x, value, at, method));
    toast({ text: refund ? t(`${money(n)} वापस किए`, `Refunded ${money(n)}`) : t(`${nm(o.customerName, lang)} से ${money(n)} मिले`, `Received ${money(n)} from ${nm(o.customerName, lang)}`),
      undo: () => changeOrder(o.id!, (x) => ({ ...x, payments: (x.payments ?? []).filter((p) => p.at !== at), updatedAt: Date.now() })).then(() => {}) });
    onClose();
  };
  return <Sheet title={refund ? t('पैसा वापस', 'Refund') : t('₹ मिले', 'Money received')} onClose={onClose}>
    <div className="stack">
      <p className="t-meta">{nm(o.customerName, lang)} · {orderNo(o)} · {t('बाकी ', 'Balance ')}<b className="num">{money(Math.max(0, bal))}</b></p>
      <label className="field">{t('कितने रुपये', 'Amount (₹)')}<input className="bignum" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} /></label>
      <div className="seg" role="group" aria-label={t('कैसे मिले', 'How')}>{(['cash', 'upi', 'other'] as PaymentMethod[]).map((m) => <button key={m} aria-pressed={method === m} onClick={() => setMethod(m)}>{payMethodLabel(m, lang)}</button>)}</div>
      <label className="check"><input type="checkbox" checked={refund} onChange={(e) => setRefund(e.target.checked)} />{t('यह पैसा ग्राहक को वापस किया', 'This is a refund to the customer')}</label>
      {ok && !refund && bal > 0 && n < bal && <p className="t-meta">{t(`इसके बाद ${money(bal - n)} बाकी रहेंगे।`, `${money(bal - n)} will still be due.`)}</p>}
      {ok && !refund && n > bal && bal >= 0 && <p className="due-t t-label">{t('यह बाकी से ज़्यादा है। सही है?', 'This is more than the balance. Correct?')}</p>}
      <button className="btn btn-primary btn-lg" disabled={!ok} onClick={save}><I n="check" s={20} />{ok ? (refund ? t(`${money(n)} वापस किए`, `Refund ${money(n)}`) : t(`${money(n)} मिले`, `Got ${money(n)}`)) : t('रकम लिखें', 'Enter amount')}</button>
    </div>
  </Sheet>;
}

const REASONS: [string, string][] = [['ट्रायल के बाद', 'After the trial'], ['ग्राहक ने बदलवाया', 'Customer asked'], ['गलत लिखा था', 'Was written wrong']];

function MeasureSheet({ o, item, field, lang, onClose }: { o: Order; item: number; field: FieldKey; lang: Lang; onClose: () => void }) {
  const t = tr(lang);
  const toast = useToast();
  const old = o.items[item].measurements[field];
  const [v, setV] = useState(old !== undefined ? String(old) : '');
  const [reason, setReason] = useState(0);
  const n = Number(v);
  const valid = v.trim() === '' || (Number.isFinite(n) && n > 0 && n < 100);
  const step = (d: number) => setV(String(Math.max(0.25, Math.round(((Number(v) || old || 0) + d) * 4) / 4)));
  const save = async () => {
    if (!valid) return;
    const before = o.items[item].measurements;
    const next = { ...before };
    if (v.trim() === '') delete next[field]; else next[field] = Math.round(n * 8) / 8;
    await changeOrder(o.id!, (x) => editMeasurements(x, item, next, 'tap', Date.now(), REASONS[reason][lang === 'hi' ? 0 : 1]));
    toast({ text: `${fieldLabel(field, lang)}: ${old ?? '—'} → ${next[field] ?? '—'}`, undo: () => changeOrder(o.id!, (x) => editMeasurements(x, item, before, 'tap', Date.now(), t('बदलाव वापस', 'Undone'))).then(() => {}) });
    onClose();
  };
  return <Sheet title={`${garmentLabel(o.items[item].garment, lang)} · ${fieldLabel(field, lang)}`} onClose={onClose}>
    <div className="stack">
      {old !== undefined && <p className="t-meta">{t('अभी: ', 'Now: ')}<b className="num">{old}"</b></p>}
      <div className="ruler"><button className="rbtn" onClick={() => step(-0.5)} aria-label={t('आधा इंच कम', 'Half inch less')}>−½</button>
        <label className="tape"><span className="sr">{fieldLabel(field, lang)}</span><input inputMode="decimal" value={v} onChange={(e) => setV(e.target.value.replace(/[^\d.]/g, ''))} /></label>
        <button className="rbtn" onClick={() => step(0.5)} aria-label={t('आधा इंच ज़्यादा', 'Half inch more')}>+½</button></div>
      <div className="hstack"><button className="btn btn-secondary btn-sm" onClick={() => step(-0.25)}>−¼</button><button className="btn btn-secondary btn-sm" onClick={() => step(0.25)}>+¼</button></div>
      <div className="seg" role="group" aria-label={t('क्यों बदला', 'Why')}>{REASONS.map((r, i) => <button key={i} aria-pressed={reason === i} onClick={() => setReason(i)}>{r[lang === 'hi' ? 0 : 1]}</button>)}</div>
      {!valid && <p className="late-t">{t('0 से 100 के बीच इंच लिखें।', 'Enter inches between 0 and 100.')}</p>}
      <div className="hstack"><button className="btn btn-secondary" onClick={onClose}>{t('रहने दो', 'Cancel')}</button><button className="btn btn-primary" style={{ flex: 1 }} disabled={!valid} onClick={save}><I n="check" s={20} />{t('सेव करो', 'Save')}</button></div>
      <p className="t-meta">{t('पुराना नाप इतिहास में रहेगा।', 'The old value stays in the history.')}</p>
    </div>
  </Sheet>;
}

function BillSheet({ o, lang, onClose }: { o: Order; lang: Lang; onClose: () => void }) {
  const t = tr(lang);
  const [price, setPrice] = useState(o.price !== undefined ? String(o.price) : '');
  const [advance, setAdvance] = useState(o.advance !== undefined ? String(o.advance) : '');
  const [delivery, setDelivery] = useState(o.delivery ?? '');
  const [trial, setTrial] = useState(o.trial ?? '');
  const [rush, setRush] = useState(!!o.rush);
  const [version] = useState(o.updatedAt);
  const [error,setError] = useState(false);
  const [shipping,setShipping] = useState(o.shipping?.toString() ?? '');
  const [mats, setMats] = useState<Material[]>(o.materials ?? []);
  const num = (s: string) => s.trim() === '' ? undefined : Number(s);
  const okNum = (s: string) => s.trim() === '' || (Number.isFinite(Number(s)) && Number(s) >= 0 && Number(s) < 1e7);
  const valid = okNum(price) && okNum(shipping) && okNum(advance) && mats.every((m) => m.name.trim() && m.quantity >= 0 && m.rate >= 0);
  return <Sheet title={t('बिल और तारीख', 'Bill and date')} onClose={onClose}>
    <form className="stack" onSubmit={async (e) => { e.preventDefault(); if (!valid) return;
      try { await changeOrder(o.id!, (x) => ({ ...x, shipping: num(shipping), price: num(price), advance: num(advance), delivery: delivery || undefined, trial: trial || undefined, rush: rush || undefined, materials: mats.length ? mats.map((m) => ({ ...m, name: m.name.trim() })) : undefined, updatedAt: Date.now() }),version);
        onClose(); } catch { setError(true); } }}>
      {error && <p role="alert">{t('बिल सेव नहीं हुआ। बंद करके नया बिल देखें।','Could not save. Reopen to see the current bill.')}</p>}
      <label className="field">{t('डिलीवरी शुल्क (₹)','Shipping (₹)')}<input inputMode="decimal" value={shipping} onChange={e=>setShipping(e.target.value)} /></label>
      <div className="grid2"><label className="field">{t('सिलाई (₹)', 'Stitching (₹)')}<input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></label>
        <label className="field">{t('एडवांस (₹)', 'Advance (₹)')}<input inputMode="decimal" value={advance} onChange={(e) => setAdvance(e.target.value)} /></label></div>
      <b className="t-label">{t('लगा सामान', 'Extras used')}</b>
      {mats.map((m, i) => <div key={i} className="hstack" style={{ flexWrap: 'nowrap' }}>
        <input aria-label={t('क्या लगा', 'Item')} className="search" style={{ flex: 2 }} value={m.name} onChange={(e) => setMats(mats.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} />
        <input aria-label={t('कितना', 'Qty')} className="search" style={{ width: 64 }} inputMode="decimal" value={m.quantity} onChange={(e) => setMats(mats.map((x, j) => j === i ? { ...x, quantity: Number(e.target.value) || 0 } : x))} />
        <input aria-label={t('रेट', 'Rate')} className="search" style={{ width: 80 }} inputMode="decimal" value={m.rate} onChange={(e) => setMats(mats.map((x, j) => j === i ? { ...x, rate: Number(e.target.value) || 0 } : x))} />
        <button type="button" className="btn btn-quiet btn-sm" aria-label={t('हटाओ', 'Remove')} onClick={() => setMats(mats.filter((_, j) => j !== i))}><I n="close" s={16} /></button></div>)}
      <div><button type="button" className="btn btn-secondary btn-sm" onClick={() => setMats([...mats, { name: '', quantity: 1, unit: 'pc', rate: 0 }])}><I n="plus" s={16} />{t('सामान जोड़ें', 'Add extra')}</button></div>
      <DayLoadPicker lang={lang} label={t('डिलीवरी की तारीख', 'Delivery date')} value={delivery || undefined} onPick={v => setDelivery(v ?? '')} skipId={o.id} />
      <DayLoadPicker lang={lang} label={t('ट्रायल की तारीख', 'Trial date')} value={trial || undefined} onPick={v => setTrial(v ?? '')} skipId={o.id} days={14} />
      <label className="check"><input type="checkbox" checked={rush} onChange={(e) => setRush(e.target.checked)} />{t('ज़रूरी ऑर्डर', 'Urgent order')}</label>
      <button className="btn btn-primary btn-lg" disabled={!valid}><I n="check" s={20} />{t('सेव करो', 'Save')}</button>
    </form>
  </Sheet>;
}
