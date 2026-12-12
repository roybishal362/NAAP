import { catalogueTemplates } from './designTemplates.ts';
import type { Charges, Material } from './billing.ts';
import type { Draft } from './draft.ts';
import type { Item } from './parse.ts';
import { requirementLines, type Requirements } from './requirements.ts';

export interface Design extends Pick<Charges,'price'> {
  id?: number;
  code?: string;
  requirements?: Requirements;
  title: string;
  garment: string;
  description: string;
  kind: 'portfolio' | 'offering';
  photo?: string;
  /** A built-in design's picture (a static file under /catalogue/designs), never stored with the shop's data. */
  image?: string;
  referencePhotoId?: string;
  materials: Material[];
  updatedAt: number;
}

export function designCode(design: Design) {
  return design.code ?? (design.id === undefined ? undefined : 'S-' + String(design.id).padStart(3,'0'));
}

export function hasItemDetails(item: Item) {
  return !!(item.sketch?.length || item.piecePhotos?.length || item.clothPhotoId || (item.quantity ?? 1) > 1 || item.decisions?.length || item.referencePhotoId || item.referenceDetail || item.garment || item.design?.trim() || item.catalogueTitle || Object.keys(item.measurements).length || requirementLines(item.requirements,'en').length);
}

/** Applying a design is an explicit edit to this garment. Keep its fitting, cloth and history. */
export function applyDesignToItem(current: Item, design: Design): Item {
  const code = designCode(design);
  const catalogueTitle = code ? code + ' · ' + design.title : design.title;
  const previousCode = current.catalogueTitle?.split(' · ')[0];
  const previous = previousCode && catalogueTemplates('en').find(d => d.code === previousCode);
  const requirements = { ...current.requirements };
  if (previous && previous.code !== design.code) {
    for (const key of Object.keys(previous.requirements ?? {}) as (keyof Requirements)[]) {
      if (requirements[key] === previous.requirements?.[key]) delete requirements[key];
    }
  }
  Object.assign(requirements,design.requirements);
  return {
    ...current, garment: design.garment, catalogueTitle, design: design.description,
    requirements: Object.keys(requirements).length ? requirements : undefined,
    ...(design.referencePhotoId && { referencePhotoId: design.referencePhotoId }),
  };
}

/** Copy the quote at selection time. Later catalogue changes apply to future orders. */
export function addDesign(draft: Draft, design: Design): Draft {
  const next = structuredClone(draft);
  const current = next.items[next.active];
  if (current && (!hasItemDetails(current) || (current.garment === design.garment && !current.catalogueTitle && !current.design))) {
    next.items[next.active] = applyDesignToItem(current, design);
  } else {
    next.items.push(applyDesignToItem({ measurements: {} }, design));
    next.active = next.items.length - 1;
  }
  if (design.price !== undefined) next.price = (Math.round((next.price ?? 0)*100) + Math.round(design.price*100))/100;
  next.materials = [...(next.materials ?? []), ...structuredClone(design.materials)];
  return next;
}
