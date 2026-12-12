import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db.ts';
import { readPhoto, storePhoto } from '../lib/photos.ts';
import type { Item } from '../lib/parse.ts';
import { garmentLabel, type Lang } from '../lib/format.ts';
import type { UpdateItem } from './GarmentNotes.tsx';
import { imageForTitle, smallImage } from '../lib/designTemplates.ts';
import { DesignImage } from './DesignImage.tsx';

export function GarmentReference({ item, lang, update }: { item: Item; lang: Lang; update: UpdateItem }) {
  const hi = lang === 'hi';
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const photo = useLiveQuery(() => item.referencePhotoId ? db.photos.get(item.referencePhotoId) : undefined, [item.referencePhotoId]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [detail, setDetail] = useState(item.referenceDetail ?? '');
  /** Until the shop adds its own photo, the chosen catalogue design shows what is being made. */
  const designPicture = imageForTitle(item.catalogueTitle);
  return <section className="garment-reference">
    {photo && <img src={photo.data} loading="lazy" alt={item.referenceDetail || garmentLabel(item.garment, lang)} />}
    {!item.referencePhotoId && designPicture && <DesignImage src={smallImage(designPicture)} alt={item.catalogueTitle!} lang={lang} />}
    <label>{photo ? (hi ? 'फ़ोटो बदलें' : 'Replace photo') : (hi ? 'इस कपड़े की फ़ोटो जोड़ें' : 'Add this garment’s photo')}
      <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" disabled={busy} onChange={async e => {
        const file = e.target.files?.[0]; e.target.value = ''; if (!file) return;
        setBusy(true); setError(false);
        try {
          const id = await storePhoto(await readPhoto(file));
          if (live.current) await update(current => ({ ...current, referencePhotoId: id }));
        } catch { if (live.current) setError(true); }
        finally { if (live.current) setBusy(false); }
      }} /></label>
    {item.referencePhotoId && <form onSubmit={async e => {
      e.preventDefault(); try { await update(current => ({ ...current, referenceDetail: detail.trim() || undefined })); setError(false); }
      catch { setError(true); }
    }}><label>{hi ? 'इस फ़ोटो से कौन सी बात लेनी है?' : 'Which detail should the cutter use?'}
      <input maxLength={200} value={detail} onChange={e => setDetail(e.target.value)} /></label>
      <button className="btn btn-secondary" disabled={detail.trim() === (item.referenceDetail ?? '')}>{hi ? 'विवरण सहेजें' : 'Save detail'}</button></form>}
    {busy && <p role="status">{hi ? 'सहेज रहे हैं…' : 'Saving photo…'}</p>}
    {error && <p role="alert">{hi ? 'सहेज नहीं पाए। छोटी तस्वीर आज़माएँ।' : 'Could not save. Try again or choose a smaller image.'}</p>}
  </section>;
}

export function OrderReference(props: { item: Item; lang: Lang; update: UpdateItem }) {
  const [open, setOpen] = useState(false);
  return <details className="order-reference" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>{props.lang==='hi'?'संदर्भ फ़ोटो':'Reference photo'}</summary>
    {open && <GarmentReference {...props}/>}</details>;
}
