import { resolveFittingCustomer, reusableChoices, type DesignPreference } from './fittingMemory.ts';
import { dialNumber, type Contact, type Material, type Studio } from './billing.ts';
import { hasItemDetails, type Design } from './catalogue.ts';
import { minimumPieces, piecePhotos } from './piecePhotos.ts';
import { dbName } from './workspace.ts';
import Dexie, { type Table } from 'dexie';
import type { Item } from './parse.ts';
import { matchNames, nameKey } from './translit.ts';
import type { Draft } from './draft.ts';

import { newUid, STAGES, upgradeOrder, type OrderHistory, type Status } from './history.ts';

export type { Status };
export const STATUSES: Status[] = STAGES;

export interface FittingClip {blob:Blob;expiresAt:number}
/** The call's own audio (the counter microphone: tailor and customer), kept with its order until 30 days after
 *  delivery, to settle "we never said that". One part per microphone session; never in backups, never uploaded. */
export interface CallAudio { orderUid: string; at: number; parts: { blob: Blob; at: number; ms: number }[] }
export interface Customer extends Contact { designPreferences?:DesignPreference[]; id?: number; uid?: string; key: string; createdAt: number }
export interface Order extends OrderHistory {
  fittingRecord?:import('./fittingRecord.ts').FittingRecord;
  /** The tailor ↔ customer conversation behind this order (Naap's call), kept to settle "we never said that";
   *  `summary` = its important points. Removed `deleteAfterDays` after delivery (see dropOldConversations). */
  conversation?: { lines: { t: string; who: 'naap' | 'shop'; text: string }[]; summary?: string[]; deleteAfterDays: number };
  id?: number;
  customerId: number;
  customerName: string;
  address?: string;
  homeName?: string;
  materials?: Material[];
  studio?: Studio;
  phone?: string;
  items: Item[];
  price?: number;
  shipping?: number;
  advance?: number;
  delivery?: string;
  /** The trial (fitting) date agreed with the customer, YYYY-MM-DD. */
  trial?: string;
  orderedOn?: string;
  rush?: boolean;
  notes?: string;
  status: Status;
  createdAt: number;
  updatedAt: number;
}

class NaapDB extends Dexie {
  customers!: Table<Customer, number>;
  orders!: Table<Order, number>;
  designs!: Table<Design, number>;
  clips!: Table<FittingClip & {orderUid:string},string>;
  calls!: Table<CallAudio, string>;
  photos!: Table<{ id: string; data: string }, string>;
  constructor() {
    super(dbName);
    this.version(1).stores({
      customers: '++id, key, phone, createdAt',
      orders: '++id, customerId, status, delivery, createdAt',
    });
    this.version(2).stores({ designs: '++id, garment, kind, updatedAt' });
    // v3 (Dec 2026): stable ids, status timeline, payments, measurement change log, fit marks.
    // Additive only: no field is removed or rewritten, and IndexedDB runs the whole upgrade as one
    // transaction, so a failure leaves the v2 book exactly as it was.
    this.version(3).stores({ customers: '++id, key, phone, createdAt, uid', orders: '++id, customerId, status, delivery, createdAt, uid' })
      .upgrade(async (tx) => {
        await tx.table('customers').toCollection().modify((c: Customer) => { c.uid ??= newUid(); });
        await tx.table('orders').toCollection().modify((o: Order) => { Object.assign(o, upgradeOrder(o)); });
      });
    this.version(4).stores({ photos: 'id' });
    this.version(5).stores({ clips:'orderUid, expiresAt' });
    this.version(6).stores({ calls:'orderUid, at' });
  }
}

export const db = new NaapDB();
if (typeof window!=='undefined') {
  const expire=()=>{void db.clips.where('expiresAt').belowOrEqual(Date.now()).delete().catch(()=>{});};
  db.on('ready',()=>{queueMicrotask(expire);});
  window.addEventListener('pageshow',expire);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden) expire();});
  window.setInterval(expire,60000);
  const sweep=()=>{void sweepCallRecords().catch(()=>{});};
  db.on('ready',()=>{setTimeout(sweep,3000);});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden) sweep();});
  window.setInterval(sweep,3600000);
}

/** Days a call record (its transcript, important points and audio) is kept after the order is delivered. */
export const KEEP_AFTER_DELIVERY_DAYS = 30;
/** However long an order stays open, call audio never stays longer than this. */
export const CALL_AUDIO_MAX_DAYS = 180;
const DAY_MS = 864e5;
/** When an order's call record goes: 30 days after it was delivered. Undefined while the order is still open. */
export function recordGoesAt(o: Pick<Order, 'status' | 'statusHistory' | 'updatedAt'>): number | undefined {
  if (o.status !== 'delivered') return undefined;
  const at = [...(o.statusHistory ?? [])].reverse().find(h => h.status === 'delivered')?.at ?? o.updatedAt;
  return at + KEEP_AFTER_DELIVERY_DAYS * DAY_MS;
}
/** Deletes call records that are due: audio of orders delivered 30+ days ago (or deleted, or 180+ days old), and the
 *  transcript + important points of orders delivered 30+ days ago. Runs on open, on return to the app, and hourly. */
export async function sweepCallRecords(now = Date.now()) {
  let removed = 0;
  for (const c of await db.calls.toArray()) {
    const o = await db.orders.where('uid').equals(c.orderUid).first();
    const goes = o ? recordGoesAt(o) : now;
    if ((goes !== undefined && goes <= now) || c.at + CALL_AUDIO_MAX_DAYS * DAY_MS <= now) { await db.calls.delete(c.orderUid); removed++; }
  }
  const old = await db.orders.where('status').equals('delivered').filter(o => !!o.conversation).toArray();
  for (const o of old) {
    const goes = recordGoesAt(o);
    if (goes !== undefined && goes <= now) { await db.orders.update(o.id!, { conversation: undefined }); removed++; }
  }
  return removed;
}
/** Keeps a call's audio with the order it became. */
export async function saveCallAudio(orderUid: string, parts: CallAudio['parts'], at = Date.now()) {
  const kept = parts.filter(p => p.blob.size > 0).slice(0, 20);
  if (!kept.length || kept.reduce((s, p) => s + p.blob.size, 0) > 25e6) return false;
  await db.calls.put({ orderUid, at, parts: kept });
  return true;
}

/** Resolve an order only when the supplied contact details identify one customer. */
export function findContact(customers: Customer[], name: string, phone?: string, address?: string, homeName?: string) {
  const exact = customers.filter((c) => c.key === nameKey(name));
  const named = exact.length ? exact : matchNames(name, customers).filter((m) => m.score >= 0.85).map((m) => m.item);
  const number = dialNumber(phone);
  const candidates = named.filter((c) => (!number || !c.phone || dialNumber(c.phone) === number)
    && (!address || !c.address || c.address.trim().toLowerCase() === address.trim().toLowerCase())
    && (!homeName || !c.homeName || nameKey(c.homeName) === nameKey(homeName)));
  const withPhone = number ? candidates.filter((c) => dialNumber(c.phone) === number) : [];
  const matches = withPhone.length ? withPhone : candidates;
  return matches.length === 1 ? matches[0] : undefined;
}

export async function upsertCustomer(name: string, phone?: string, id?: number, details: Pick<Contact, 'address' | 'homeName'> = {}): Promise<Customer> {
  const found = id ? await db.customers.get(id) : findContact(await db.customers.toArray(), name, phone, details.address, details.homeName);
  const c: Customer = { ...found, uid: found?.uid ?? newUid(), name: found?.name ?? name, key: found?.key ?? nameKey(name), phone: phone?.trim() || found?.phone,
    address: details.address?.trim() || found?.address, homeName: details.homeName?.trim() || found?.homeName,
    createdAt: found?.createdAt ?? Date.now() };
  c.id = await db.customers.put(c);
  return c;
}

export async function saveContact(contact: Contact, id?: number) {
  const fields = { ...contact, name: contact.name.trim(), key: nameKey(contact.name.trim()) };
  if (!fields.name) throw new Error('Name required');
  if (id !== undefined) {
    if (!await db.customers.update(id, fields)) throw new Error('Customer missing');
    return id;
  }
  return db.customers.add({ ...fields, uid: newUid(), createdAt: Date.now() });
}

export async function saveDraft(d: Draft, fallbackName: string, studio: Studio = { shopName: 'Naap' }, record?:Pick<NonNullable<Order['fittingRecord']>,'lang'|'lines'>, clip?:FittingClip, preferenceGroup?:string): Promise<Order> {
  return db.transaction('rw', db.customers, db.orders, db.clips, db.photos, async () => {
    if (d.sessionUid) {
      const existing=await db.orders.where('uid').equals(d.sessionUid).first();
      if (existing) return existing;
    }
    const name=d.customerName?.trim() || fallbackName;
    const resolved=d.newCustomer && !d.customerId ? {customer:undefined,choose:false}
      : resolveFittingCustomer(await db.customers.toArray(),d);
    if (resolved.choose) throw new Error('Choose the customer for this order');
    let cust=resolved.customer;
    if (cust) cust=await upsertCustomer(cust.name,d.phone,cust.id,d);
    else {
      cust={uid:newUid(),name,key:nameKey(name),phone:d.phone,address:d.address,homeName:d.homeName,createdAt:Date.now()};
      cust.id=await db.customers.add(cust);
    }
    const kept=d.items.filter(hasItemDetails);
    const links=new Set(kept.flatMap(it=>[it.referencePhotoId,...piecePhotos(it).map(p=>p.id)].filter((id):id is string=>!!id)));
    if (links.size && (await db.photos.bulkGet([...links])).some(row=>!row?.data)) throw new Error('missing-photo');
    if (kept.some(it=>minimumPieces(it)>(it.quantity??1))) throw new Error('missing-piece');
    const changes=d.changes?.flatMap(c=>{
      const index=kept.indexOf(d.items[c.item]);
      return index<0 ? [] : [{...c,item:index}];
    });
    const now = Date.now();
    const o: Order = {
      customerId: cust.id!, customerName: cust.name, phone: cust.phone, address: cust.address, homeName: cust.homeName,
      studio: { shopName: studio.shopName.trim() || 'Naap', tailorName: studio.tailorName, shopPhone: studio.shopPhone, shopAddress: studio.shopAddress },
      items: kept,
      materials: d.materials, price: d.price, shipping: d.shipping, advance: d.advance, delivery: d.delivery, trial: d.trial, orderedOn: d.orderedOn, rush: d.rush, notes: d.notes,
      ...(record?.lines.length && {fittingRecord:{at:now,confirmedBy:'operator' as const,lang:record.lang,lines:[...record.lines]}}),
      status: 'new', createdAt: now, updatedAt: now,
      uid: d.sessionUid ?? newUid(), statusHistory: [{ at: now, status: 'new' }],
      ...(changes?.length && { changes: changes.map((c) => ({ ...c, at: Math.min(c.at, now) })) }),
    };
    o.id = await db.orders.add(o);
    const selected=preferenceGroup && kept.find(it=>it.groupId===preferenceGroup);
    if (selected && selected.garment) {
      const choices=reusableChoices(selected);
      if (choices) await db.customers.update(cust.id!,{designPreferences:[
        ...(cust.designPreferences ?? []).filter(p=>p.garment!==selected.garment),
        {garment:selected.garment,choices,at:now,orderUid:o.uid!}
      ]});
    }
    if (clip && clip.expiresAt>now && clip.expiresAt<=now+7*86400000 && clip.blob.size>0 && clip.blob.size<=1000000) {
      await db.clips.add({orderUid:o.uid!,blob:clip.blob,expiresAt:clip.expiresAt});
    }
    return o;
  });
}

/** Latest measurements per garment for a customer, newest order first. */
export async function latestMeasurements(customerId: number): Promise<{ garment?: string; measurements: Item['measurements']; date: number }[]> {
  const orders = await db.orders.where('customerId').equals(customerId).reverse().sortBy('createdAt');
  const seen = new Map<string, { garment?: string; measurements: Item['measurements']; date: number }>();
  for (const o of orders) for (const it of o.items) {
    if (!Object.keys(it.measurements).length) continue;
    const k = it.garment ?? '-';
    if (!seen.has(k)) seen.set(k, { garment: it.garment, measurements: it.measurements, date: o.createdAt });
  }
  return [...seen.values()];
}

/**
 * Change one saved order safely: re-reads it inside a transaction, applies a pure change from history.ts,
 * and refuses if someone else changed it since `expectedUpdatedAt` (another tab or the restore).
 */
export async function changeOrder(id: number, fn: (o: Order) => Order, expectedUpdatedAt?: number): Promise<Order> {
  return db.transaction('rw', db.orders, async () => {
    const current = await db.orders.get(id);
    if (!current) throw new Error('Order missing');
    if (expectedUpdatedAt !== undefined && current.updatedAt !== expectedUpdatedAt) throw new Error('Order changed');
    const next = fn(current);
    if (next !== current) await db.orders.put(next);
    return next;
  });
}

export interface Removed { customers: Customer[]; orders: Order[] }

/** Deletes an order for real and returns it, so the screen can offer Undo. */
export async function deleteOrder(id: number): Promise<Removed> {
  return db.transaction('rw', db.orders, db.clips, db.calls, db.photos, async () => {
    const o = await db.orders.get(id);
    if (!o) return { customers: [], orders: [] };
    if(o.uid) { await db.clips.delete(o.uid); await db.calls.delete(o.uid); }
    await db.orders.delete(id);
    return { customers: [], orders: [o] };
  });
}

/** Deletes a customer and every order of theirs (the right to be forgotten), returning them for Undo. */
export async function deleteCustomer(id: number): Promise<Removed> {
  return db.transaction('rw', db.customers, db.orders, db.clips, db.calls, db.photos, async () => {
    const c = await db.customers.get(id);
    const orders = await db.orders.where('customerId').equals(id).toArray();
    await db.clips.bulkDelete(orders.flatMap(o=>o.uid ? [o.uid] : []));
    await db.calls.bulkDelete(orders.flatMap(o=>o.uid ? [o.uid] : []));
    await db.orders.bulkDelete(orders.map((o) => o.id!));
    await db.customers.delete(id);
    return { customers: c ? [c] : [], orders };
  });
}

/** Undo for the two deletes above: puts the same records back with the same ids. */
export async function restoreRemoved(r: Removed) {
  await db.transaction('rw', db.customers, db.orders, async () => {
    if (r.customers.length) await db.customers.bulkPut(r.customers);
    if (r.orders.length) await db.orders.bulkPut(r.orders);
  });
}
