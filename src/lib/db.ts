import { dialNumber, type Contact, type Material, type Studio } from './billing.ts';
import { hasItemDetails, type Design } from './catalogue.ts';
import { dbName } from './workspace.ts';
import Dexie, { type Table } from 'dexie';
import type { Item } from './parse.ts';
import { matchNames, nameKey } from './translit.ts';
import type { Draft } from './draft.ts';

import { newUid, STAGES, upgradeOrder, type OrderHistory, type Status } from './history.ts';

export type { Status };
export const STATUSES: Status[] = STAGES;

export interface Customer extends Contact { id?: number; uid?: string; key: string; createdAt: number }
export interface Order extends OrderHistory {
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
  advance?: number;
  delivery?: string;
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
  }
}

export const db = new NaapDB();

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

export async function saveDraft(d: Draft, fallbackName: string, studio: Studio = { shopName: 'Naap' }): Promise<Order> {
  return db.transaction('rw', db.customers, db.orders, async () => {
    const name = d.customerName?.trim();
    let cust: Customer;
    if (name || d.customerId) {
      cust = await upsertCustomer(name || fallbackName, d.phone, d.customerId, d);
    } else {
      const samePhone = d.phone ? (await db.customers.toArray()).filter((c) => dialNumber(c.phone) === dialNumber(d.phone)) : [];
      if (samePhone.length === 1) cust = samePhone[0];
      else {
        cust = { uid: newUid(), name: fallbackName, key: nameKey(fallbackName), phone: d.phone, address: d.address, homeName: d.homeName, createdAt: Date.now() };
        cust.id = await db.customers.add(cust);
      }
    }
    const now = Date.now();
    const o: Order = {
      customerId: cust.id!, customerName: cust.name, phone: cust.phone, address: cust.address, homeName: cust.homeName,
      studio: { shopName: studio.shopName.trim() || 'Naap', tailorName: studio.tailorName, shopPhone: studio.shopPhone, shopAddress: studio.shopAddress },
      items: d.items.filter(hasItemDetails),
      materials: d.materials, price: d.price, advance: d.advance, delivery: d.delivery, orderedOn: d.orderedOn, rush: d.rush, notes: d.notes,
      status: 'new', createdAt: now, updatedAt: now,
      uid: newUid(), statusHistory: [{ at: now, status: 'new' }],
      ...(d.changes?.length && { changes: d.changes.map((c) => ({ ...c, at: Math.min(c.at, now) })) }),
    };
    o.id = await db.orders.add(o);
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
  return db.transaction('rw', db.orders, async () => {
    const o = await db.orders.get(id);
    if (!o) return { customers: [], orders: [] };
    await db.orders.delete(id);
    return { customers: [], orders: [o] };
  });
}

/** Deletes a customer and every order of theirs (the right to be forgotten), returning them for Undo. */
export async function deleteCustomer(id: number): Promise<Removed> {
  return db.transaction('rw', db.customers, db.orders, async () => {
    const c = await db.customers.get(id);
    const orders = await db.orders.where('customerId').equals(id).toArray();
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
