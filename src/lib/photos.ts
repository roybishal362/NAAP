import { db } from './db.ts';
import type { Design } from './catalogue.ts';

export async function readPhoto(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1,Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1,Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.fillStyle = '#fffdf8';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(img,0,0,canvas.width,canvas.height);
    return canvas.toDataURL('image/jpeg',0.85);
  } finally { URL.revokeObjectURL(url); }
}

export async function photoId(data: string) {
  if (data.length > 3_000_000) throw new Error('Photo too large');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}
export async function storePhoto(data: string, knownId?: string) {
  const id=knownId ?? await photoId(data);
  await db.photos.put({ id, data });
  return id;
}

export async function designWithPhoto(design: Design): Promise<Design> {
  return design.photo ? { ...design, referencePhotoId: await storePhoto(design.photo) } : design;
}
