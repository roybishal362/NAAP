import { piecePhotos, photoCount, photoLimit, validPhotoLinks } from './piecePhotos.ts';
// Backup and restore of everything a shop keeps in Naap: customers, orders, catalogue designs, settings and the shop's own words.
// The file is the JSON that “Download backup” writes. Restoring replaces what is on this device.
//
// A backup file can come from anywhere (WhatsApp, an older Naap, a hand-edited file), so nothing in it is trusted:
// every record is rebuilt from known fields with the right types, sizes and ranges. A record that cannot be rebuilt
// refuses the whole file, so the shop's data is never half replaced. Unknown fields are dropped.
import { speechLocales } from '../../api/voice/_languages.js';
import type { Design } from './catalogue.ts';
import type { Material } from './billing.ts';
import { STATUSES, type Customer, type Order } from './db.ts';
import { isGarmentSketch } from './sketch.ts';
import type { Item } from './parse.ts';
import { features, type Requirements } from './requirements.ts';
import { FIELDS, type FieldKey } from './vocab.ts';
import { cleanWords, type MyWords } from './words.ts';
import { newUid, upgradeOrder, type Change, type ChangeSource, type FitMark, type Payment, type PaymentMethod, type Question, type StatusEvent } from './history.ts';

export interface RestorableSettings { shopName?: string; tailorName?: string; shopPhone?: string; shopAddress?: string; upiId?: string; brand?: string; lang?: 'hi' | 'en'; speechLang?: string; theme?: string; accent?: string }
export interface Backup {
  settings?: RestorableSettings;
  customers: Customer[];
  orders: Order[];
  designs: Design[];
  photos?: { id: string; data: string }[];
  /** the shop's own words for the measurements ("My words"); absent in older backups */
  words?: MyWords;
  exportedAt?: string;
}

export const MAX_BACKUP_BYTES = 25 * 1024 * 1024;
const MAX_PHOTO_CHARS = 3_000_000;   // about 2 MB of image
const FIELD_KEYS = new Set<string>(FIELDS.map(f => f.key));
const FEATURES = new Set<string>(features);

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isId = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0;
const isTime = (v: unknown): v is number => Number.isFinite(v) && (v as number) >= 0;
const text = (v: unknown, max: number) => typeof v === 'string' ? v.slice(0, max) : undefined;
const isoDay = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : undefined;
const amount = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 10_000_000 ? v : undefined;
const photo = (v: unknown) => typeof v === 'string' && v.length <= MAX_PHOTO_CHARS && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : undefined;
const fail = (why: string): never => { throw new Error(why); };
/** Drops undefined keys so a rebuilt record matches what Naap itself writes. */
const clean = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

function materials(v: unknown): Material[] | undefined {
  if (v === undefined) return undefined;
  if (!Array.isArray(v) || v.length > 50) fail('bad-material');
  return (v as unknown[]).map(m => {
    if (!isObj(m) || typeof m.name !== 'string') return fail('bad-material');
    const quantity = amount(m.quantity), rate = amount(m.rate);
    if (quantity === undefined || rate === undefined) return fail('bad-material');
    return { name: m.name.slice(0, 80), quantity, unit: text(m.unit, 20) ?? '', rate };
  });
}

function requirements(v: unknown): Requirements | undefined {
  if (!isObj(v)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, val] of Object.entries(v)) {
    if (typeof val !== 'string') continue;
    if (k === 'instructions') out[k] = val.slice(0, 1000);
    else if (FEATURES.has(k) && val.length <= 40) out[k] = val;
  }
  return Object.keys(out).length ? out as Requirements : undefined;
}

function item(v: unknown): Item {
  if (!isObj(v)) return fail('bad-order');
  const measurements: Item['measurements'] = {};
  if (isObj(v.measurements)) for (const [k, n] of Object.entries(v.measurements)) {
    if (FIELD_KEYS.has(k) && typeof n === 'number' && n > 0 && n < 100) (measurements as Record<string, number>)[k] = n;
  }
  if (v.quantity !== undefined && !(typeof v.quantity === 'number' && Number.isInteger(v.quantity) && v.quantity >= 1 && v.quantity <= 999)) return fail('bad-order');
  let pieceMeasurements:Item['pieceMeasurements'];
  if (v.pieceMeasurements!==undefined) {
    if (!isObj(v.pieceMeasurements) || Array.isArray(v.pieceMeasurements)) return fail('bad-order');
    pieceMeasurements={};
    for (const [slot,entry] of Object.entries(v.pieceMeasurements)) {
      const piece=Number(slot);
      if (String(piece)!==slot || !Number.isInteger(piece) || piece<1 || piece>Number(v.quantity ?? 1) || !isObj(entry) || Array.isArray(entry)) return fail('bad-order');
      const fit:Item['measurements']={};
      for (const [key,n] of Object.entries(entry)) {
        if (!FIELD_KEYS.has(key) || typeof n!=='number' || !(n>0 && n<100)) return fail('bad-order');
        fit[key as keyof typeof fit]=n;
      }
      pieceMeasurements[piece]=fit;
    }
  }
  if (v.sketch !== undefined && !isGarmentSketch(v.sketch)) return fail('bad-order');
  if (v.clothPhotoId !== undefined && !(typeof v.clothPhotoId === 'string' && /^[a-f0-9]{64}$/.test(v.clothPhotoId))) return fail('bad-photo');
  if (v.piecePhotos !== undefined && !validPhotoLinks(v.piecePhotos, Number(v.quantity ?? 1))) return fail('bad-photo');
  if (v.piecePhotos && v.clothPhotoId && v.piecePhotos[0]?.id !== v.clothPhotoId) return fail('bad-photo');
  return clean({ groupId: uid(v.groupId), pieceMeasurements, piecePhotos: v.piecePhotos, quantity: v.quantity as number | undefined, sketch: v.sketch as number[][][] | undefined, clothPhotoId: v.clothPhotoId as string | undefined, garment: text(v.garment, 40), design: text(v.design, 1000), catalogueTitle: text(v.catalogueTitle, 120),
    referencePhotoId: typeof v.referencePhotoId === 'string' && /^[a-f0-9]{64}$/.test(v.referencePhotoId) ? v.referencePhotoId : undefined,
    referenceDetail: text(v.referenceDetail, 200),
    decisions: events(v.decisions, e => {
      const q = question(e);
      if (!q || !uid(e.id) || (e.kind !== 'question' && e.kind !== 'discussion')) return undefined;
      return { ...q, id: e.id as string, kind: e.kind as 'question' | 'discussion' };
    }), requirements: requirements(v.requirements), measurements });
}

const uid = (v: unknown) => typeof v === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(v) ? v : undefined;
const MAX_EVENTS = 500;
/** A list of history events: refuses a malformed list rather than silently dropping part of a shop's history. */
function events<T>(v: unknown, one: (e: Record<string, unknown>) => T | undefined): T[] | undefined {
  if (v === undefined) return undefined;
  if (!Array.isArray(v) || v.length > MAX_EVENTS) return fail('bad-order');
  return v.map(e => (isObj(e) && isTime(e.at) && one(e)) || fail('bad-order'));
}
const statusEvent = (e: Record<string, unknown>): StatusEvent | undefined =>
  STATUSES.includes(e.status as Order['status']) ? { at: e.at as number, status: e.status as Order['status'] } : undefined;
const payment = (e: Record<string, unknown>): Payment | undefined => {
  const n = e.amount;
  if (typeof n !== 'number' || !Number.isFinite(n) || n === 0 || Math.abs(n) >= 10_000_000) return undefined;
  const method = e.method === 'cash' || e.method === 'upi' || e.method === 'other' ? e.method as PaymentMethod : undefined;
  return clean({ at: e.at as number, amount: n, method, note: text(e.note, 200) });
};
const measure = (n: unknown) => typeof n === 'number' && n > 0 && n < 100 ? n : undefined;
function change(items: number) {
  return (e: Record<string, unknown>): Change | undefined => {
    if (!Number.isInteger(e.item) || (e.item as number) < 0 || (e.item as number) >= items || !FIELD_KEYS.has(e.field as string)) return undefined;
    const source = e.source === 'voice' || e.source === 'tap' || e.source === 'repeat' || e.source === 'import' ? e.source as ChangeSource : undefined;
    if (!source || (e.piece!==undefined && (!isId(e.piece) || Number(e.piece)>999))) return undefined;
    return clean({ at: e.at as number, item: e.item as number, piece:e.piece as number|undefined, field: e.field as FieldKey, from: measure(e.from), to: measure(e.to), source,
      heard: text(e.heard, 200), reason: text(e.reason, 200) });
  };
}
function fitMark(items: number) {
  return (e: Record<string, unknown>): FitMark | undefined =>
    Number.isInteger(e.item) && (e.item as number) >= 0 && (e.item as number) < items ? clean({ item: e.item as number, at: e.at as number, note: text(e.note, 200) }) : undefined;
}

const question = (e: Record<string, unknown>): Question | undefined =>
  typeof e.text === 'string' && e.text.trim() ? clean({ at: e.at as number, text: e.text.slice(0, 300), doneAt: isTime(e.doneAt) ? e.doneAt : undefined, answer: text(e.answer, 300),
    previousAnswers: events(e.previousAnswers, a => typeof a.text === 'string' && a.text.trim() ? { at:a.at as number, text:a.text.slice(0,300) } : undefined) }) : undefined;

function customer(v: unknown): Customer {
  if (!isObj(v) || !isId(v.id) || typeof v.name !== 'string' || typeof v.key !== 'string' || !v.name.trim()) return fail('bad-customer');
  const designPreferences=events(v.designPreferences,e=>{
    const choices=requirements(e.choices);
    if(!choices || choices.instructions || !Object.keys(choices).length || !isTime(e.at) || !uid(e.orderUid) || typeof e.garment!=='string' || !e.garment) return undefined;
    return {choices,at:e.at,orderUid:e.orderUid as string,garment:e.garment.slice(0,40)};
  });
  return clean({ id: v.id, uid: uid(v.uid) ?? newUid(), key: v.key.slice(0, 120), name: v.name.slice(0, 80), homeName: text(v.homeName, 80), phone: text(v.phone, 20),
    designPreferences, address: text(v.address, 300), preferences: text(v.preferences, 1000), createdAt: isTime(v.createdAt) ? v.createdAt : Date.now() });
}

function order(v: unknown, customerIds: Set<number>): Order {
  if (!isObj(v) || !isId(v.id) || !isId(v.customerId) || typeof v.customerName !== 'string' || !Array.isArray(v.items)
    || v.items.length > 20 || !STATUSES.includes(v.status as Order['status'])) return fail('bad-order');
  if (!customerIds.has(v.customerId)) fail('orphan-order');
  const studio = isObj(v.studio) && typeof v.studio.shopName === 'string'
    ? clean({ shopName: v.studio.shopName.slice(0, 120), tailorName: text(v.studio.tailorName, 80), shopPhone: text(v.studio.shopPhone, 20), shopAddress: text(v.studio.shopAddress, 300) })
    : undefined;
  const record=v.fittingRecord;
  if (record!==undefined && (!isObj(record) || !isTime(record.at) || record.confirmedBy!=='operator' || !['hi','en'].includes(String(record.lang)) ||
      !Array.isArray(record.lines) || record.lines.length>500 || !record.lines.every(l=>typeof l==='string' && l.length<=10000))) return fail('bad-order');
  return clean({ fittingRecord:record as Order['fittingRecord'], id: v.id, customerId: v.customerId, customerName: v.customerName.slice(0, 80), address: text(v.address, 300), homeName: text(v.homeName, 80),
    phone: text(v.phone, 20), materials: materials(v.materials), studio, items: v.items.map(item), price: amount(v.price), shipping: amount(v.shipping), advance: amount(v.advance),
    delivery: isoDay(v.delivery), orderedOn: isoDay(v.orderedOn), rush: v.rush === true ? true : undefined, notes: text(v.notes, 1000),
    status: v.status as Order['status'], createdAt: isTime(v.createdAt) ? v.createdAt : Date.now(), updatedAt: isTime(v.updatedAt) ? v.updatedAt : Date.now(),
    uid: uid(v.uid), statusHistory: events(v.statusHistory, statusEvent), payments: events(v.payments, payment),
    changes: events(v.changes, change(v.items.length)), fitted: events(v.fitted, fitMark(v.items.length)), questions: events(v.questions, question),
    sharedAt: isTime(v.sharedAt) ? v.sharedAt : undefined, assignee: text(v.assignee, 80) }) as Order;
}

function design(v: unknown): Design {
  if (!isObj(v) || !isId(v.id) || typeof v.title !== 'string' || typeof v.garment !== 'string') return fail('bad-design');
  return clean({ id: v.id, title: v.title.slice(0, 120), garment: v.garment.slice(0, 40), description: text(v.description, 1000) ?? '',
    requirements: requirements(v.requirements), kind: v.kind === 'portfolio' ? 'portfolio' : 'offering', photo: photo(v.photo), materials: materials(v.materials) ?? [],
    price: amount(v.price), updatedAt: isTime(v.updatedAt) ? v.updatedAt : Date.now() }) as Design;
}

function settings(v: unknown): RestorableSettings | undefined {
  if (!isObj(v)) return undefined;
  // Only the shop's own details and look. Device choices (microphone, engine, onboarding) are never restored.
  return clean<RestorableSettings>({ shopName: text(v.shopName, 120), tailorName: text(v.tailorName, 80), shopPhone: text(v.shopPhone, 20), shopAddress: text(v.shopAddress, 300),
    upiId: typeof v.upiId === 'string' && /^[\w.-]{2,256}@[a-zA-Z][\w.-]{1,64}$/.test(v.upiId) ? v.upiId : undefined,
    brand: typeof v.brand === 'string' && /^#[0-9a-f]{6}$/i.test(v.brand) ? v.brand : undefined,
    lang: v.lang === 'hi' || v.lang === 'en' ? v.lang as 'hi' | 'en' : undefined, speechLang: speechLocales.find(l => l.code === v.speechLang)?.code,
    theme: text(v.theme, 40), accent: typeof v.accent === 'string' && /^#[0-9a-f]{6}$/i.test(v.accent) ? v.accent : undefined });
}

/** Parses and checks a backup file. Throws with a short reason when it is not a usable Naap backup. */
export function readBackup(raw: string): Backup {
  if (raw.length > MAX_BACKUP_BYTES) fail('too-big');
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return fail('not-json'); }
  if (!isObj(data) || !Array.isArray(data.customers) || !Array.isArray(data.orders)) return fail('not-naap');
  const customers = data.customers.map(customer);
  const customerIds = new Set(customers.map(c => c.id!));
  if (customerIds.size !== customers.length) fail('bad-customer');
  const orders = data.orders.map(o => upgradeOrder(order(o, customerIds)));  // an older backup gets ids and a timeline
  if (new Set(orders.map(o => o.id)).size !== orders.length) fail('bad-order');
  if (orders.some(o => o.items.some(i => i.piecePhotos) && photoCount(o.items) > photoLimit)) fail('bad-photo');
  const designs = (Array.isArray(data.designs) ? data.designs : []).map(design);
  if (new Set(designs.map(d => d.id)).size !== designs.length) fail('bad-design');
  if (data.photos !== undefined && !Array.isArray(data.photos)) fail('bad-photo');
  const photos = (Array.isArray(data.photos) ? data.photos : []).map((p: unknown) => {
    if (!isObj(p) || typeof p.id !== 'string' || !/^[a-f0-9]{64}$/.test(p.id) || !photo(p.data)) return fail('bad-photo');
    return { id: p.id, data: p.data as string };
  });
  const ids = new Set(photos.map(p => p.id));
  if (ids.size !== photos.length || orders.some(o => o.items.some(i => [i.referencePhotoId, ...piecePhotos(i).map(p=>p.id)].some(id => id && !ids.has(id))))) fail('bad-photo');
  const words = cleanWords(data.words);
  return { settings: settings(data.settings), customers, orders, designs, ...(photos.length && { photos }), ...(Object.keys(words).length && { words }), exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt.slice(0, 40) : undefined };
}

export const backupSummary = (b: Backup) => ({ customers: b.customers.length, orders: b.orders.length, designs: b.designs.length,
  names: b.customers.slice(0, 3).map(c => c.name), exportedAt: b.exportedAt?.slice(0, 10) });
