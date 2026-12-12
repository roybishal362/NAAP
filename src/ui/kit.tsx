// Small shared pieces of the Naap UI. Every status = position + word + icon; every money figure = number + word.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { money } from '../lib/billing.ts';
import { garmentLabel, type Lang } from '../lib/format.ts';
import type { Order } from '../lib/db.ts';
import type { Status } from '../lib/history.ts';
import { balanceOf, dueText, garmentsLine, isLate, lateDays, track, waitingDays } from '../lib/orders.ts';
import { I, type IconName } from './Icon.tsx';
import { nm } from '../lib/names.ts';
import { GarmentThumb } from '../app/GarmentFigure.tsx';

export const tr = (lang: Lang) => (hi: string, en: string) => (lang === 'hi' ? hi : en);

export const STATUS_WORD: Record<Status, [string, string]> = {
  new: ['नया', 'New'], cutting: ['कटिंग', 'Cutting'], stitching: ['सिलाई', 'Stitching'], trial: ['ट्रायल', 'Trial'], ready: ['तैयार', 'Ready'], delivered: ['दे दिया', 'Delivered'],
};
export const STATUS_ICON: Record<Status, IconName> = { new: 'new', cutting: 'scissors', stitching: 'needle', trial: 'hanger', ready: 'ready', delivered: 'delivered' };
export const statusWord = (s: Status, lang: Lang) => STATUS_WORD[s][lang === 'hi' ? 0 : 1];

export function Track({ o }: { o: Order }) {
  const { seg, tone } = track(o);
  return <span className={'track ' + tone} aria-hidden="true">{seg.map((c, i) => <i key={i} className={c} />)}</span>;
}

/** "लेट · सिलाई", "तैयार · 4 दिन से", "सिलाई". */
export function StatusLine({ o, lang }: { o: Order; lang: Lang }) {
  const t = tr(lang);
  const late = isLate(o);
  const wait = waitingDays(o);
  const word = statusWord(o.status, lang);
  const cls = late ? 'stat late' : o.status === 'ready' ? 'stat ok' : 'stat';
  return <span className={cls}><Track o={o} />
    {late ? <>{t('लेट', 'Late')} · {word}</> : o.status === 'ready' && wait > 0 ? <>{word} · {t(`${wait} दिन से`, `${wait} d waiting`)}</> : word}</span>;
}

export function Money({ o, lang }: { o: Order; lang: Lang }) {
  const t = tr(lang);
  const bal = balanceOf(o);
  if (bal <= 0 && (o.price !== undefined || o.shipping !== undefined || o.materials?.length)) return <span className="money paid"><span className="amt"><I n="check" s={16} /></span><span className="lbl">{t('पूरा मिला', 'Paid')}</span></span>;
  if (o.price === undefined && o.shipping === undefined && !o.materials?.length) return <span className="money"><span className="amt">—</span><span className="lbl">{t('दाम नहीं', 'No price')}</span></span>;
  return <span className="money owed"><span className="amt num">{money(bal)}</span><span className="lbl">{t('बाकी', 'due')}</span></span>;
}

/** Phone and tablet order row: glyph, name, garments, track + status word, money. */
export function OrderRow({ o, lang, onOpen, selected, detail }: { o: Order; lang: Lang; onOpen: (o: Order) => void; selected?: boolean; detail?: 'due' | 'none' }) {
  const t = tr(lang);
  const late = isLate(o);
  const glyph = late ? 'late' : o.status === 'ready' ? 'ok' : '';
  return <button className={'row' + (selected ? ' sel' : '')} onClick={() => onOpen(o)} aria-current={selected || undefined}>
    <span className={'glyph ' + glyph}><I n={late ? 'alert' : STATUS_ICON[o.status]} s={20} /></span>
    <span className="body">
      <span className="nm">{nm(o.customerName, lang)}{o.homeName && <small>{nm(o.homeName, lang)}</small>}</span>
      <span className="sub">{garmentsLine(o, lang)}{detail !== 'none' && <> · {late ? <span className="late-t">{t(`${lateDays(o)} दिन लेट`, `${lateDays(o)} d late`)}</span> : dueText(o, lang)}</>}</span>
      <span className="meta"><StatusLine o={o} lang={lang} /></span>
    </span>
    <Money o={o} lang={lang} />
  </button>;
}

/** A measurement the way a tailor writes it: 34 with a stacked ½. */
export function Num({ v }: { v: number | undefined }) {
  if (v === undefined) return <>—</>;
  const whole = Math.floor(v + 1e-9);
  const frac = Math.round((v - whole) * 8) / 8;
  const F: Record<number, [string, string]> = { .25: ['1', '4'], .5: ['1', '2'], .75: ['3', '4'], .125: ['1', '8'], .375: ['3', '8'], .625: ['5', '8'], .875: ['7', '8'] };
  const f = F[frac];
  return <span className="num">{whole}{f && <span className="fr"><i>{f[0]}</i><i>{f[1]}</i></span>}</span>;
}

export const garmentName = garmentLabel;

export function Sheet({ title, onClose, children, label }: { title: string; onClose: () => void; children: ReactNode; label?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const opener = document.activeElement;
    ref.current?.querySelector<HTMLElement>('button, input, select, textarea')?.focus();
    return () => { if (opener instanceof HTMLElement && opener.isConnected) opener.focus(); };
  }, []);
  return <div className="scrim" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="sheet" role="dialog" aria-modal="true" aria-label={label ?? title} ref={ref} onKeyDown={e => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); return; }
      if (e.key !== 'Tab') return;
      const controls = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]')).filter(el => el.getClientRects().length);
      const first = controls[0], last = controls.at(-1);
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    }}>
      <div className="grab" />
      <div className="hstack" style={{ marginBottom: 8 }}><h2 style={{ margin: 0, flex: 1 }}>{title}</h2>
        <button className="btn btn-quiet btn-sm" onClick={onClose} aria-label="Close"><I n="close" s={20} /></button></div>
      {children}
    </div>
  </div>;
}

// ---- Undo toasts: every write can be taken back for 10 seconds (and later from history) ----
interface Toast { id: number; text: string; undo?: () => void | Promise<void>; undoLabel?: string }
const ToastCtx = createContext<(t: Omit<Toast, 'id'>) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function Toasts({ children, lang }: { children: ReactNode; lang: Lang }) {
  const [list, setList] = useState<Toast[]>([]);
  const push = useCallback((t: Omit<Toast, 'id'>) => {
    const id = Date.now() + Math.random();
    setList((l) => [...l.slice(-2), { ...t, id }]);
    setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), 10_000);
  }, []);
  return <ToastCtx.Provider value={push}>{children}
    <div className="toasts" role="status" aria-live="polite">{list.map((x) => <div className="toast" key={x.id}><span>{x.text}</span>
      {x.undo && <button className="btn btn-quiet" onClick={async () => { await x.undo!(); setList((l) => l.filter((y) => y.id !== x.id)); push({ text: lang === 'hi' ? 'वापस हो गया' : 'Undone' }); }}>
        <I n="undo" s={18} />{x.undoLabel ?? (lang === 'hi' ? 'वापस लो' : 'Undo')}</button>}
      <i className="count" /></div>)}</div>
  </ToastCtx.Provider>;
}

export const relTime = (at: number, lang: Lang, now = Date.now()) => {
  const d = new Date(at);
  const days = Math.floor((new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5);
  const time = d.toLocaleTimeString(lang === 'hi' ? 'hi-IN' : 'en-IN', { hour: 'numeric', minute: '2-digit' });
  if (days === 0) return (lang === 'hi' ? 'आज ' : 'Today ') + time;
  if (days === 1) return (lang === 'hi' ? 'कल ' : 'Yesterday ') + time;
  return d.toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: lang === 'hi' ? 'long' : 'short' }) + ' · ' + time;
};

const AV = ['#F2C230', '#CFE3D6', '#D8DEF5', '#F3D0C8', '#E5D6F0', '#D9E8EC'];
/** A round initials badge, colour picked from the name so the same person always looks the same. */
export function Avatar({ name }: { name: string }) {
  const ini = nm(name, 'en').trim().split(/\s+/).slice(0, 2).map((w) => [...w][0] ?? '').join('').toUpperCase();
  let h = 0; for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return <span className="avatar" style={{ background: AV[h % AV.length] }} aria-hidden="true">{ini || '·'}</span>;
}
export const Who = ({ name, lang }: { name: string; lang: Lang }) => <span className="who"><Avatar name={nm(name, lang)} /><b>{nm(name, lang)}</b></span>;
/** The garments of an order as small pictures plus the usual "2 blouses + petticoat" line. */
export function ItemsCell({ o, lang }: { o: Order; lang: Lang }) {
  const seen = [...new Set(o.items.map((i) => i.garment).filter(Boolean))].slice(0, 2) as string[];
  return <span className="thumbs">{seen.map((g) => <GarmentThumb key={g} garment={g} size={26} />)}<span>{garmentsLine(o, lang)}</span></span>;
}
