import { priceItems } from './itemPrices.ts';
import { minimumPieces } from './piecePhotos.ts';
import { applyBatches } from './batchPlan.ts';
import { hasItemDetails } from './catalogue.ts';
import type { Material } from './billing.ts';
import type { Item, ParseResult } from './parse.ts';
import type { FieldKey } from './vocab.ts';
import type { Change } from './history.ts';

export interface Draft {
  sessionUid?: string;
  newCustomer?: boolean;
  customerId?: number;
  customerName?: string;
  homeName?: string;
  address?: string;
  materials?: Material[];
  phone?: string;
  items: Item[];
  active: number; // index of the item new measurements go into
  price?: number;
  shipping?: number;
  advance?: number;
  delivery?: string;
  /** The trial (fitting) date, YYYY-MM-DD. */
  trial?: string;
  orderedOn?: string;
  rush?: boolean;
  notes?: string;
  /** What changed during the fitting and how (voice, tap, repeat); saved with the order. */
  changes?: Change[];
  /** The past order this one repeats (its fitted marks seeded the values). */
  repeatFrom?: number;
}

export const emptyDraft = (): Draft => ({ items: [{ measurements: {} }], active: 0 });

export interface ApplyOutcome { draft: Draft; changed: string[] } // changed keys, e.g. "0.chest", "name", "price"

/** Merges what was just spoken into the order being built. Later speech wins (that is how corrections work). */
export function applyParse(d: Draft, r: ParseResult): ApplyOutcome {
  if (r.batchPlan) {
    const next=applyBatches(d,r.batchPlan,r.batchLang ?? 'en');
    return {draft:next,changed:next===d ? [] : ['groups']};
  }
  const next: Draft = structuredClone(d);
  const changed: string[] = [];
  if (r.name && r.name !== next.customerName) {
    if (next.customerName) {
      delete next.customerId;
      delete next.newCustomer;
      delete next.phone;
      delete next.address;
      delete next.homeName;
    }
    next.customerName = r.name;
    changed.push('name');
  }
  if (r.phone) { next.phone = r.phone; changed.push('phone'); }
  if (r.price !== undefined) { next.price = r.price; changed.push('price'); }
  if (r.shipping !== undefined) { next.shipping = r.shipping; changed.push('shipping'); }
  if (r.materials?.length) {
    next.materials = [...next.materials ?? []];
    for (const line of r.materials) {
      const found = next.materials.findIndex(m => m.name.toLocaleLowerCase() === line.name.toLocaleLowerCase() && m.unit === line.unit);
      if (found < 0) next.materials.push({...line});
      else next.materials[found] = {...line};
    }
    changed.push('materials');
  }
  if (r.advance !== undefined) { next.advance = r.advance; changed.push('advance'); }
  if (r.delivery) { next.delivery = r.delivery; changed.push('delivery'); }
  if (r.notes) { next.notes = next.notes ? `${next.notes}; ${r.notes}` : r.notes; changed.push('notes'); }

  for (const it of r.items) {
    let idx = next.active;
    if (it.garment) {
      const found = next.items[next.active]?.garment === it.garment ? next.active : next.items.findIndex((x) => x.garment === it.garment);
      if (found >= 0) idx = found;
      else {
        const cur = next.items[next.active];
        // Reuse the current item if it has no garment yet; otherwise start a new garment.
        if (cur && !cur.garment) { cur.garment = it.garment; idx = next.active; }
        else { next.items.push({ garment: it.garment, measurements: {} }); idx = next.items.length - 1; }
      }
      if (next.items[idx].garment !== it.garment) next.items[idx].garment = it.garment;
      changed.push(`${idx}.garment`);
      next.active = idx;
    }
    if (it.quantity !== undefined && it.quantity>=minimumPieces(next.items[idx])) { next.items[idx].quantity = it.quantity; changed.push(idx+'.quantity'); }
    if (it.design) {
      const existing = next.items[idx].design?.split('\n') ?? [];
      if (!existing.includes(it.design)) { next.items[idx].design = [...existing,it.design].join('\n'); changed.push(idx+'.design'); }
    }
    if (it.requirements) {
      const prev = next.items[idx].requirements;
      const combined = { ...prev, ...it.requirements };
      if (prev?.instructions && it.requirements.instructions) combined.instructions = prev.instructions + '\n' + it.requirements.instructions;
      next.items[idx].requirements = combined;
    }
    for (const [k, v] of Object.entries(it.measurements)) {
      next.items[idx].measurements[k as FieldKey] = v as number;
      changed.push(`${idx}.${k}`);
    }
  }
  for (const k of r.removals) {
    if (k in next.items[next.active].measurements) { delete next.items[next.active].measurements[k]; changed.push(`${next.active}.${k}`); }
  }
  if (r.itemPrices?.length) { const p = priceItems(next, r.itemPrices); if (p !== next) { changed.push('price'); return { draft: p, changed }; } }
  return { draft: next, changed };
}

export const hasContent = (d: Draft) => !!d.materials?.length || d.price !== undefined || d.shipping !== undefined || d.items.some(hasItemDetails);
