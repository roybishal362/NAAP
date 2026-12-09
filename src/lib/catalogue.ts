import type { Charges, Material } from './billing.ts';
import type { Draft } from './draft.ts';
import type { Item } from './parse.ts';
import { requirementLines } from './requirements.ts';

export interface Design extends Pick<Charges,'price'> {
  id?: number;
  title: string;
  garment: string;
  description: string;
  kind: 'portfolio' | 'offering';
  photo?: string;
  referencePhotoId?: string;
  materials: Material[];
  updatedAt: number;
}

export function hasItemDetails(item: Item) {
  return !!(item.decisions?.length || item.referencePhotoId || item.referenceDetail || item.garment || item.design?.trim() || item.catalogueTitle || Object.keys(item.measurements).length || requirementLines(item.requirements,'en').length);
}

/** Copy the quote at selection time. Later catalogue changes apply to future orders. */
export function addDesign(draft: Draft, design: Design): Draft {
  const next = structuredClone(draft);
  const item: Item = { garment: design.garment, design: design.description, catalogueTitle: design.title, ...(design.referencePhotoId && { referencePhotoId: design.referencePhotoId }), measurements: {} };
  const current = next.items[next.active];
  if (current && !hasItemDetails(current)) next.items[next.active] = item;
  else if (current?.garment === design.garment && !current.catalogueTitle && !current.design) {
    next.items[next.active] = { ...current, ...item, measurements: current.measurements };
  } else {
    next.items.push(item);
    next.active = next.items.length - 1;
  }
  if (design.price !== undefined) next.price = (Math.round((next.price ?? 0)*100) + Math.round(design.price*100))/100;
  next.materials = [...(next.materials ?? []), ...structuredClone(design.materials)];
  return next;
}
