import type { Item } from './parse.ts';

export const photoLimit = 10;
export const photoKinds = ['fabric', 'lace', 'trim'] as const;
export interface PiecePhoto {
  id: string;
  kind: typeof photoKinds[number];
  piece?: number;
  label?: string;
}
export function piecePhotos(item: Item): PiecePhoto[] {
  return item.piecePhotos ?? (item.clothPhotoId ? [{id:item.clothPhotoId,kind:'fabric'}] : []);
}
/** A smaller quantity must still include every photographed or individually measured piece. */
export function minimumPieces(item:Item) {
  return Math.max(1,...piecePhotos(item).map(p=>p.piece ?? 1),...Object.keys(item.pieceMeasurements ?? {}).map(Number));
}
export function photoCount(items: Item[]) {
  return new Set(items.flatMap(item => piecePhotos(item).map(photo => photo.id))).size;
}
export function photoPatch(photos: PiecePhoto[]): Partial<Item> {
  return {piecePhotos:photos.length ? photos : undefined, clothPhotoId:photos[0]?.id};
}
export function validPhotoLinks(photos: unknown, quantity: number): photos is PiecePhoto[] {
  if (!Array.isArray(photos) || photos.length > photoLimit * Math.min(quantity + 1, 1000)) return false;
  const links = new Set<string>();
  return photos.every(p => {
    if (!p || typeof p.id !== 'string' || !/^[a-f0-9]{64}$/.test(p.id) || !photoKinds.includes(p.kind) ||
        (p.label !== undefined && (typeof p.label !== 'string' || p.label.length > 80)) ||
        (p.piece !== undefined && (!Number.isInteger(p.piece) || p.piece < 1 || p.piece > quantity))) return false;
    const key = p.id + '/' + (p.piece ?? 0);
    if (links.has(key)) return false;
    links.add(key);
    return true;
  });
}
