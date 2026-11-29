import { dialNumber, type Contact, type Material, type Studio } from './billing.ts';
import { hasItemDetails, type Design } from './catalogue.ts';
import { previewId } from '../app/themes.ts';
import Dexie, { type Table } from 'dexie';
import type { Item } from './parse.ts';
import { matchNames, nameKey } from './translit.ts';
import type { Draft } from './draft.ts';

export type Status = 'new' | 'cutting' | 'stitching' | 'ready' | 'delivered';
export const STATUSES: Status[] = ['new', 'cutting', 'stitching', 'ready', 'delivered'];

export interface Customer extends Contact { id?: number; key: string; createdAt: number }
export interface Order {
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
  constructor() {
    super(previewId ? 'naap.preview.' + previewId : 'naap');
    this.version(1).stores({
      customers: '++id, key, phone, createdAt',
      orders: '++id, customerId, status, delivery, createdAt',
    });
    this.version(2).stores({ designs: '++id, garment, kind, updatedAt' });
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
  const c: Customer = { ...found, name: found?.name ?? name, key: found?.key ?? nameKey(name), phone: phone?.trim() || found?.phone,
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
  return db.customers.add({ ...fields, createdAt: Date.now() });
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
        cust = { name: fallbackName, key: nameKey(fallbackName), phone: d.phone, address: d.address, homeName: d.homeName, createdAt: Date.now() };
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
