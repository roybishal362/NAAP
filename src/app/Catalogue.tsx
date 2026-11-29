import { useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db.ts';
import { billTotals, money } from '../lib/billing.ts';
import type { Design } from '../lib/catalogue.ts';
import { garmentLabel, type Lang } from '../lib/format.ts';
import { GARMENTS } from '../lib/vocab.ts';
import { Icon } from './icons.tsx';
import { t } from './i18n.ts';
import { Sheet } from './ui.tsx';
import { BillBreakdown } from './ledger.tsx';
import { MaterialFields } from './materials.tsx';
import { useMaterialEditor } from './useMaterialEditor.ts';

export type DesignInput = Partial<Design>;

async function readPhoto(file: File) {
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

export function DesignEditor({ initial, lang, onClose, onSaved }: {
  initial: DesignInput; lang: Lang; onClose: () => void; onSaved: (design: Design) => void;
}) {
  const [title,setTitle] = useState(initial.title ?? '');
  const [garment,setGarment] = useState(initial.garment ?? '');
  const [kind,setKind] = useState<Design['kind']>(initial.kind ?? 'offering');
  const [description,setDescription] = useState(initial.description ?? '');
  const [price,setPrice] = useState(initial.price?.toString() ?? '');
  const [photo,setPhoto] = useState(initial.photo);
  const [loading,setLoading] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const editor = useMaterialEditor(initial.materials);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || loading || !title.trim()) return;
    setBusy(true);
    const design: Design = { title:title.trim(), garment, kind, description:description.trim(), price:Number(price),
      photo, materials:editor.materials, updatedAt:Date.now() };
    try {
      design.id = await db.transaction('rw',db.designs,async () => {
        if (!initial.id) return db.designs.add(design);
        const existing = await db.designs.get(initial.id);
        if (!existing || existing.updatedAt !== initial.updatedAt) throw new Error('changed');
        return db.designs.put({ ...design,id:initial.id });
      });
      onSaved(design);
    } catch (err) {
      setError(err instanceof Error && err.message === 'changed'
        ? (lang === 'hi' ? 'डिज़ाइन बदल चुका है। इसे बंद करके फिर खोलें।' : 'This design changed. Close and reopen the editor to see the latest version.')
        : t('saveError',lang));
      setBusy(false);
    }
  };
  return <Sheet title={t(initial.id ? 'editDesign' : 'addDesign',lang)} onClose={onClose}><form className="ledger-form" onSubmit={submit}>
    <label className="form-field"><span>{t('designTitle',lang)}</span><input value={title} required onChange={(e) => setTitle(e.target.value)} /></label>
    <div className="feature-grid"><label className="form-field"><span>{t('garment',lang)}</span><select value={garment} required onChange={(e) => setGarment(e.target.value)}>
      <option value="">—</option>{GARMENTS.map((g) => <option key={g.key} value={g.key}>{garmentLabel(g.key,lang)}</option>)}</select></label>
      <label className="form-field"><span>{t('kind',lang)}</span><select value={kind} onChange={(e) => setKind(e.target.value as Design['kind'])}>
        <option value="offering">{t('offering',lang)}</option><option value="portfolio">{t('portfolio',lang)}</option></select></label></div>
    <label className="form-field"><span>{t('description',lang)}</span><textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
    {photo && <div className="photo-preview"><img src={photo} alt={title} /><button type="button" className="text-button" onClick={() => setPhoto(undefined)}>{t('removePhoto',lang)}</button></div>}
    <label className="form-field"><span>{t('photo',lang)}</span><input type="file" accept="image/jpeg,image/png,image/webp,image/avif" disabled={loading} onChange={async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      e.target.value = '';
      setLoading(true); setError('');
      try { setPhoto(await readPhoto(file)); } catch { setError(t('photoError',lang)); } finally { setLoading(false); }
    }} /></label>
    <label className="form-field"><span>{t('stitchingFee',lang)} (₹)</span><input value={price} required type="number" min="0" step=".01" onChange={(e) => setPrice(e.target.value)} /></label>
    <MaterialFields editor={editor} lang={lang} />
    <div className="material-footer"><strong>{t('designPrice',lang)}</strong><b>{money(billTotals({price:Number(price), materials:editor.materials}).total ?? 0)}</b></div>
    {error && <p role="alert">{error}</p>}
    <div className="sheet-actions"><button type="button" className="secondary" onClick={onClose}>{t('cancel',lang)}</button>
      <button className="primary" disabled={busy || loading || !title.trim()}>{t('save',lang)}</button></div>
  </form></Sheet>;
}

export function DesignGallery({ lang, onChoose, onEdit, customerView = false }: {
  lang: Lang; onChoose?: (d: Design) => void; onEdit?: (d: Design) => void; customerView?: boolean;
}) {
  const designs = useLiveQuery(() => db.designs.orderBy('updatedAt').reverse().toArray(), []);
  const [kind,setKind] = useState<Design['kind'] | 'all'>('all');
  const [selected,setSelected] = useState<number>();
  if (!designs) return <div aria-busy="true">…</div>;
  const design = designs.find((d) => d.id === selected);
  if (design) return <div className="catalogue-detail">
    <button type="button" className="back-link" onClick={() => setSelected(undefined)}><Icon name="back" size={16}/>{t('allDesigns',lang)}</button>
    <article className="panel design-spread">
      {design.photo && <img className="design-portrait" src={design.photo} alt={design.title} />}
      <div className="design-spec"><small>{t(design.kind,lang)} · {garmentLabel(design.garment,lang)}</small><h2>{design.title}</h2>
        {design.description && <p>{design.description}</p>}<BillBreakdown value={design} lang={lang} quote />
        <div className="action-line">{onChoose && <button type="button" className="primary" onClick={() => onChoose(design)}>{t('useDesign',lang)}<Icon name="arrow" size={16}/></button>}
          {onEdit && <button type="button" className="secondary" onClick={() => onEdit(design)}>{t('editDesign',lang)}</button>}</div>
      </div>
    </article></div>;
  const visible = kind === 'all' ? designs : designs.filter((d) => d.kind === kind);
  return <>
    {designs.length > 0 && <div className="catalogue-filters">{(['all','portfolio','offering'] as const).map((key) =>
      <button key={key} type="button" aria-pressed={key === kind} onClick={() => setKind(key)}>{t(key === 'all' ? 'allDesigns' : key,lang)}</button>)}</div>}
    {visible.length === 0 && <p className="panel quiet">{t(designs.length || customerView ? 'noMatchingDesigns' : 'emptyCatalogue',lang)}</p>}
    <div className="catalogue-grid">{visible.map((d) => <button type="button" key={d.id} className="design-card panel" onClick={() => setSelected(d.id)}>
      {d.photo ? <img loading="lazy" src={d.photo} alt="" /> : <div className="design-placeholder"><Icon name="hanger" size={54}/></div>}
      <div className="design-caption"><small>{garmentLabel(d.garment,lang)} · {t(d.kind,lang)}</small><h2>{d.title}</h2>
        <div><strong>{money(billTotals(d).total ?? 0)}</strong><Icon name="arrow" size={16}/></div></div>
    </button>)}</div>
  </>;
}

export function Catalogue({ lang, onChoose, onShow }: { lang: Lang; onChoose: (d:Design) => void; onShow: () => void }) {
  const [editor,setEditor] = useState<DesignInput | null>(null);
  return <><header className="page-heading catalogue-header"><h1>{t('catalogue',lang)}</h1>
    <div className="action-line"><button className="secondary" onClick={onShow}>{t('customerView',lang)}</button>
      <button className="primary" onClick={() => setEditor({})}><Icon name="plus" size={16}/>{t('addDesign',lang)}</button></div></header>
    <DesignGallery lang={lang} onChoose={onChoose} onEdit={setEditor} />
    {editor && <DesignEditor initial={editor} lang={lang} onSaved={() => setEditor(null)} onClose={() => setEditor(null)} />}
  </>;
}
