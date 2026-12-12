import { useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db.ts';
import { billTotals, money } from '../lib/billing.ts';
import { CataloguePhoto } from './CataloguePhoto.tsx';
import { catalogueTemplates, smallImage } from '../lib/designTemplates.ts';
import { DesignImage } from './DesignImage.tsx';
import { designCode, type Design } from '../lib/catalogue.ts';
import { garmentLabel, type Lang } from '../lib/format.ts';
import { GARMENTS } from '../lib/vocab.ts';
import { figure } from '../lib/garments.ts';
import { GarmentSketch } from './GarmentFigure.tsx';
import { Icon } from './icons.tsx';
import { t } from './i18n.ts';
import { Sheet } from './ui.tsx';
import { BillBreakdown } from './ledger.tsx';
import { MaterialFields } from './materials.tsx';
import { useMaterialEditor } from './useMaterialEditor.ts';

export type DesignInput = Partial<Design>;

import { readPhoto } from '../lib/photos.ts';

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
    const design: Design = { title:title.trim(), garment, kind, description:description.trim(), price: price.trim() ? Number(price) : undefined, requirements:initial.requirements,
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
  const saved = useLiveQuery(() => db.designs.orderBy('updatedAt').reverse().toArray(), []);
  const [kind,setKind] = useState<Design['kind'] | 'all'>('all');
  const [selected,setSelected] = useState<string>();
  const [search, setSearch] = useState('');
  if (!saved) return <div aria-busy="true">…</div>;
  const order = (g: string) => GARMENTS.findIndex(x => x.key === g);
  const designs = [...saved, ...catalogueTemplates(lang).sort((a, b) => order(a.garment) - order(b.garment))];
  const code = (d: Design) => designCode(d)!;
  const design = designs.find(d => code(d) === selected);
  const reference = lang === 'hi' ? 'डिज़ाइन संदर्भ' : 'Design reference';
  if (design) return <div className="catalogue-detail">
    <button type="button" className="back-link" onClick={() => setSelected(undefined)}><Icon name="back" size={16}/>{t('allDesigns',lang)}</button>
    <article className="panel design-spread">
      {design.image ? <DesignImage src={design.image} alt={design.title} lang={lang} className="design-portrait-figure" />
        : design.code ? <CataloguePhoto garment={design.garment} lang={lang} /> : design.photo ? <img className="design-portrait" src={design.photo} alt={design.title} />
        : figure(design.garment) && <div className="design-portrait design-placeholder"><GarmentSketch garment={design.garment} /></div>}
      <div className="design-spec"><small>{code(design)} · {design.code ? reference : t(design.kind,lang)} · {garmentLabel(design.garment,lang)}</small><h2>{design.title}</h2>
        {design.description && <p>{design.description}</p>}<BillBreakdown value={design} lang={lang} quote />
        <div className="action-line">{onChoose && <button type="button" className="primary" onClick={() => onChoose(design)}>{t('useDesign',lang)}<Icon name="arrow" size={16}/></button>}
          {onEdit && !design.code && <button type="button" className="secondary" onClick={() => onEdit(design)}>{t('editDesign',lang)}</button>}</div>
      </div>
    </article></div>;
  const term = search.trim().toLocaleLowerCase();
  const visible = designs.filter(d => (kind === 'all' || (!d.code && d.kind === kind)) &&
    (!term || [code(d), d.title, garmentLabel(d.garment,lang)].join(' ').toLocaleLowerCase().includes(term)));
  return <>
    <label className="form-field catalogue-search"><span>{lang === 'hi' ? 'डिज़ाइन खोजें' : 'Find a design'}</span>
      <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder={lang === 'hi' ? 'नंबर, नाम या कपड़ा' : 'Code, name or garment'} /></label>
    {designs.length > 0 && <div className="catalogue-filters">{(['all','portfolio','offering'] as const).map((key) =>
      <button key={key} type="button" aria-pressed={key === kind} onClick={() => setKind(key)}>{t(key === 'all' ? 'allDesigns' : key,lang)}</button>)}</div>}
    {visible.length === 0 && <p className="panel quiet">{t(designs.length || customerView ? 'noMatchingDesigns' : 'emptyCatalogue',lang)}</p>}
    <div className="catalogue-grid">{visible.filter(d => !d.code || d.image).map((d) => <button type="button" key={code(d)} className="design-card panel" onClick={() => setSelected(code(d))}>
      {d.photo ? <img loading="lazy" src={d.photo} alt="" /> : d.image ? <span className="design-card-photo">
        <img loading="lazy" decoding="async" width="600" height="450" src={smallImage(d.image)} alt="" /><i>{lang === 'hi' ? 'AI चित्र' : 'AI image'}</i></span>
        : <div className="design-placeholder">{figure(d.garment) ? <GarmentSketch garment={d.garment} /> : <Icon name="hanger" size={54}/>}</div>}
      <div className="design-caption"><small>{code(d)} · {garmentLabel(d.garment,lang)}</small><h2>{d.title}</h2>
        <div><strong>{billTotals(d).total === undefined ? (d.code ? reference : '—') : money(billTotals(d).total!)}</strong><Icon name="arrow" size={16}/></div></div>
    </button>)}</div>
    <div className="catalogue-garments">{GARMENTS.map(g => {
      const styles = visible.filter(d => d.code && !d.image && d.garment === g.key);
      if (!styles.length) return null;
      return <section key={g.key} className="catalogue-group panel">
        <CataloguePhoto garment={g.key} lang={lang} />
        <div className="catalogue-group-styles"><h2>{garmentLabel(g.key,lang)}</h2>
          {styles.map(d => <button type="button" key={d.code} onClick={() => setSelected(d.code)}>
            <small>{d.code}</small><span>{d.title}</span><Icon name="arrow" size={16}/></button>)}
        </div>
      </section>;
    })}</div>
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
