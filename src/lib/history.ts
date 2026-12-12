// Order history (data model v3). Pure functions, so every rule is unit-tested without a database:
// - status changes are appended, never overwritten, so a wrong tap can be undone and the timeline shown;
// - payments after the advance are kept as events (a refund is a negative event, never an edit);
// - every measurement change records old → new, when, how, and the words heard;
// - a garment's fit history splits into the first fitting, later alterations and the fit that worked.
import type { Item, Measurements } from './parse.ts';
import type { FieldKey } from './vocab.ts';

export type Status = 'new' | 'cutting' | 'stitching' | 'trial' | 'ready' | 'delivered';
/** The six steps, in order. Late is not a status: it is a due date passed before ready. */
export const STAGES: Status[] = ['new', 'cutting', 'stitching', 'trial', 'ready', 'delivered'];
export type ChangeSource = 'voice' | 'tap' | 'repeat' | 'import';
export type PaymentMethod = 'cash' | 'upi' | 'other';

export interface StatusEvent { at: number; status: Status }
export interface Payment { at: number; amount: number; method?: PaymentMethod; note?: string }
export interface Change { at: number; item: number; piece?:number; field: FieldKey; from?: number; to?: number; source: ChangeSource; heard?: string; reason?: string }
export interface FitMark { item: number; at: number; note?: string }
/** Something not agreed yet ("pocket depth?"). Shown on the slip and the cutter sheet until resolved. */
export interface Question { at: number; text: string; doneAt?: number; answer?: string; previousAnswers?: { at: number; text: string }[] }

/** The fields v3 adds to an order. All optional, so v2 orders stay valid as they are. */
export interface OrderHistory {
  uid?: string;
  statusHistory?: StatusEvent[];
  payments?: Payment[];
  changes?: Change[];
  fitted?: FitMark[];
  questions?: Question[];
  sharedAt?: number;
  assignee?: string;
}
interface Base extends OrderHistory { status: Status; items: Item[]; createdAt: number; updatedAt: number }

export const newUid = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** Upgrade a v2 order: a stable id and a status timeline that starts with what is known. */
export function upgradeOrder<T extends Base>(o: T): T {
  return { ...o, uid: o.uid ?? newUid(), statusHistory: o.statusHistory ?? [{ at: o.updatedAt ?? o.createdAt, status: o.status }] };
}

export function setStatus<T extends Base>(o: T, status: Status, now = Date.now()): T {
  if (o.status === status) return o;
  const history = o.statusHistory?.length ? o.statusHistory : [{ at: o.createdAt, status: o.status }];
  return { ...o, status, statusHistory: [...history, { at: now, status }], updatedAt: now };
}

/** Undo the last status change, back to the one before it. Returns the order unchanged if there is nothing to undo. */
export function undoStatus<T extends Base>(o: T, now = Date.now()): T {
  const h = o.statusHistory ?? [];
  if (h.length < 2) return o;
  const rest = h.slice(0, -1);
  return { ...o, status: rest[rest.length - 1].status, statusHistory: rest, updatedAt: now };
}

const MAX_AMOUNT = 1e7;
/** A payment (positive) or refund (negative) in whole rupees or paise precision. */
export function addPayment<T extends Base>(o: T, amount: number, now = Date.now(), method?: PaymentMethod, note?: string): T {
  if (!Number.isFinite(amount) || amount === 0 || Math.abs(amount) >= MAX_AMOUNT) throw new Error('Bad amount');
  const p: Payment = { at: now, amount: Math.round(amount * 100) / 100, ...(method && { method }), ...(note && { note }) };
  return { ...o, payments: [...(o.payments ?? []), p], updatedAt: now };
}

/** Measurement differences between two versions of the items, oldest field order first. */
export function diffMeasurements(before: Item[], after: Item[], source: ChangeSource, now = Date.now(), heard?: string, reason?: string): Change[] {
  const out: Change[] = [];
  const byGroup=new Map(before.filter(item=>item.groupId).map(item=>[item.groupId,item]));
  const stable=before.length>0 && before.every(i=>i.groupId) && after.every(i=>i.groupId);
  const n = stable ? after.length : Math.max(before.length, after.length);
  for (let i = 0; i < n; i++) {
    const previous=stable ? byGroup.get(after[i]?.groupId) : before[i];
    const current=after[i];
    function record(a:Measurements={},b:Measurements={},piece?:number) {
      const keys=new Set([...Object.keys(a),...Object.keys(b)] as FieldKey[]);
      for (const field of keys) {
        if (a[field]===b[field]) continue;
        out.push({at:now,item:i,field,...(piece!==undefined && {piece}),...(a[field]!==undefined && {from:a[field]}),...(b[field]!==undefined && {to:b[field]}),
          source,...(heard && {heard:heard.slice(0,200)}),...(reason && {reason:reason.slice(0,200)})});
      }
    }
    record(previous?.measurements,current?.measurements);
    const slots=new Set([...Object.keys(previous?.pieceMeasurements ?? {}),...Object.keys(current?.pieceMeasurements ?? {})]);
    for (const slot of slots) record(previous?.pieceMeasurements?.[+slot],current?.pieceMeasurements?.[+slot],+slot);
  }
  return out;
}

/** Change one garment's measurements after the order was saved (an alteration), logging every field. */
export function editMeasurements<T extends Base>(o: T, item: number, next: Measurements, source: ChangeSource, now = Date.now(), reason?: string, heard?: string): T {
  if (!o.items[item]) throw new Error('No such garment');
  const items = o.items.map((it, i) => i === item ? { ...it, measurements: { ...next } } : it);
  const changes = diffMeasurements(o.items, items, source, now, heard, reason);
  if (!changes.length) return o;
  return { ...o, items, changes: [...(o.changes ?? []), ...changes], updatedAt: now };
}

/** The tailor confirms this garment fitted well. It becomes the values a repeat order starts from. */
export function markFitted<T extends Base>(o: T, item: number, now = Date.now(), note?: string): T {
  if (!o.items[item]) throw new Error('No such garment');
  const fitted = (o.fitted ?? []).filter((f) => f.item !== item);
  return { ...o, fitted: [...fitted, { item, at: now, ...(note && { note }) }], updatedAt: now };
}

/** The measurements the order was first written with, rebuilt from the change log. */
export function originalMeasurements(o: Base, item: number): Measurements {
  return measurementsAt(o, item, o.createdAt);
}
function measurementsAt(o: Base, item: number, at: number): Measurements {
  const m: Measurements = { ...(o.items[item]?.measurements ?? {}) };
  const later = (o.changes ?? []).filter((c) => c.item === item && c.piece===undefined && c.at > at).sort((x, y) => y.at - x.at);
  for (const c of later) { if (c.from === undefined) delete m[c.field]; else m[c.field] = c.from; }
  return m;
}

export type FitKind = 'first' | 'alteration' | 'fitted';
export interface FitRow { kind: FitKind; at: number; orderUid?: string; measurements: Measurements; reason?: string }

/**
 * A customer's history for one garment, oldest first: each order's first fitting, each later alteration
 * (with its reason), and the moment the tailor marked it as fitting well.
 */
export function fitHistory(orders: Base[], garment: string | undefined): FitRow[] {
  const rows: FitRow[] = [];
  for (const o of [...orders].sort((a, b) => a.createdAt - b.createdAt)) {
    o.items.forEach((it, i) => {
      if ((it.garment ?? undefined) !== garment || !Object.keys(it.measurements).length) return;
      const m = originalMeasurements(o, i);
      rows.push({ kind: 'first', at: o.createdAt, orderUid: o.uid, measurements: { ...m } });
      const later = (o.changes ?? []).filter((c) => c.item === i && c.piece===undefined && c.at > o.createdAt).sort((x, y) => x.at - y.at);
      const groups = new Map<number, Change[]>();
      for (const c of later) groups.set(c.at, [...(groups.get(c.at) ?? []), c]);
      for (const [at, cs] of groups) {
        for (const c of cs) { if (c.to === undefined) delete m[c.field]; else m[c.field] = c.to; }
        rows.push({ kind: 'alteration', at, orderUid: o.uid, measurements: { ...m }, reason: cs.find((c) => c.reason)?.reason });
      }
      const fit = o.fitted?.find((f) => f.item === i);
      if (fit) rows.push({ kind: 'fitted', at: fit.at, orderUid: o.uid, measurements: measurementsAt(o,i,fit.at), reason: fit.note });
    });
  }
  return rows.sort((a, b) => a.at - b.at);
}

/** What a repeat order should start from: the last fit marked good, otherwise the latest measurements. Always provisional. */
export function repeatFit(orders: Base[], garment?: string) {
  const rows = fitHistory(orders, garment);
  return rows.filter(r => r.kind === 'fitted').at(-1) ?? rows.at(-1);
}
export function repeatBase(orders: Base[], garment: string | undefined): { measurements: Measurements; from: FitKind; at: number } | undefined {
  const pick = repeatFit(orders,garment);
  return pick && { measurements: { ...pick.measurements }, from: pick.kind, at: pick.at };
}

const MAX_LOG = 400;
/** Returns `next` with the measurement changes since `prev` appended to its log (used while the fitting is open). */
export function withLog<D extends { items: Item[]; changes?: Change[] }>(prev: D, next: D, source: ChangeSource, heard?: string, now = Date.now()): D {
  const found = diffMeasurements(prev.items, next.items, source, now, heard);
  const changes=next.changes ?? prev.changes ?? [];
  const moved=changes.length && prev.items.every(it=>it.groupId) && next.items.every(it=>it.groupId) &&
    prev.items.some((it,i)=>next.items[i]?.groupId!==it.groupId);
  if (!found.length && !moved) return next;
  const indices=new Map(next.items.map((it,i)=>[it.groupId,i]));
  const history=moved ? changes.flatMap(c=>{
    const index=indices.get(prev.items[c.item]?.groupId);
    return index===undefined ? [] : [{...c,item:index}];
  }) : changes;
  return { ...next, changes: [...history, ...found].slice(-MAX_LOG) };
}

export function isAgreed(note: Question) {
  return note.doneAt !== undefined && Boolean(note.answer?.trim());
}

export function agreedAnswer(note: Question, answer: string, at = Date.now()): Question {
  const value = answer.trim().slice(0, 300);
  if (!value || (isAgreed(note) && note.answer === value)) return note;
  const previousAnswers = isAgreed(note) ? [...note.previousAnswers ?? [], { at: note.doneAt!, text: note.answer! }] : note.previousAnswers;
  return { ...note, answer: value, doneAt: at, ...(previousAnswers && { previousAnswers }) };
}

export function decisionLine(note: Question, lang: 'hi' | 'en') {
  return isAgreed(note) ? note.text + ' — ' + note.answer : (lang === 'hi' ? 'पूछना बाकी · ' : 'Still to agree · ') + note.text;
}
