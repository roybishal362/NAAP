import { minimumPieces, validPhotoLinks } from '../lib/piecePhotos.ts';
import { newUid } from '../lib/history.ts';
import { useRef, useState, type FormEvent } from 'react';
import { billTotals, money, type Charges } from '../lib/billing.ts';
import { garmentLabel, pieceFitLines, type Lang } from '../lib/format.ts';
import { MaterialFields } from './materials.tsx';
import { useMaterialEditor } from './useMaterialEditor.ts';
import { applyDesignToItem, hasItemDetails } from '../lib/catalogue.ts';
import { choices, featuresFor, featureLabel, requirementLines } from '../lib/requirements.ts';
import { GARMENTS } from '../lib/vocab.ts';
import type { Item } from '../lib/parse.ts';
import { Sheet } from './ui.tsx';
import { Icon } from './icons.tsx';
import { garmentSummary } from '../lib/decisions.ts';
import { readSettings } from './settings.ts';
import { TemplatePicker } from './TemplatePicker.tsx';
import type { FittingChannel } from './fittingChannel.ts';
import { WorkConversation } from './WorkConversation.tsx';
import { GarmentWorkTools } from './GarmentWorkTools.tsx';

import { t } from './i18n.ts';
import type { WorkDetails } from './ledger.tsx';

export type WorkSheetProps = { channel?:FittingChannel; onVoiceApplied?:(work:WorkDetails,active:number,source:'voice'|'tap')=>void; initialInstruction?:string; speechLang?: string; engine?: 'local' | 'groq'; micDevice?: string; value: WorkDetails & Pick<Charges, 'payments'>; lang: Lang;
  onSave: (work: WorkDetails, finish?:boolean) => void | Promise<void>; onClose: () => void };

export default function WorkSheet({ value, lang, channel, onVoiceApplied, initialInstruction, speechLang, engine, micDevice, onSave, onClose }: WorkSheetProps) {
  const hi = lang === 'hi';
  const [preferences] = useState(readSettings);
  const [firstGroup]=useState('active' in value && typeof value.active==='number' ? value.active : 0);
  const firstInstruction=useRef(initialInstruction);
  const finishByVoice=useRef(false);
  const form=useRef<HTMLFormElement>(null);
  const [items, setItems] = useState<Item[]>(()=>(value.items.length ? value.items : [{ measurements: {} }]).map(it=>it.groupId ? it : {...it,groupId:newUid()}));
  const [selected, setSelected] = useState('active' in value && typeof value.active === 'number' ? value.active : 0);
  const active = Math.max(0, Math.min(selected, items.length - 1));
  const item = items[active];
  const materialEditor = useMaterialEditor(value.materials);
  const [price, setPrice] = useState(value.price?.toString() ?? '');
  const [shipping, setShipping] = useState(value.shipping?.toString() ?? '');
  const [advance, setAdvance] = useState(value.advance?.toString() ?? '');
  const [busy, setBusy] = useState(false);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [selectingDesign,setSelectingDesign] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [error, setError] = useState(false);
  const [copy, setCopy] = useState<'copied' | 'select'>();
  const settled = !busy && !mediaBusy && !voiceBusy && !selectingDesign;
  const amount = (s: string) => s === '' ? undefined : Number(s);
  const work = { items, materials: materialEditor.materials, price: amount(price), advance: amount(advance), shipping: amount(shipping) };
  const totals = billTotals({ ...work, payments: value.payments });
  const pieces = items.reduce((sum, it) => sum + (hasItemDetails(it) ? it.quantity ?? 1 : 0), 0);
  const brief = [item.catalogueTitle, garmentSummary(item, lang), (item.quantity ?? 1) > 1 && (hi ? `${item.quantity} पीस` : `${item.quantity} pieces`)].filter(Boolean).join('\n');
  const choose = (i: number) => { firstInstruction.current=undefined;setSelected(i); setCopy(undefined); };
  const update = (patch: Partial<Item>) => {
    setCopy(undefined);
    setItems(prev => prev.map((it, i) => i === active ? { ...it, ...patch } : it));
  };
  const add = (sameFit: boolean) => {
    if (!settled || items.length >= 20) return;
    const next: Item = sameFit ? { groupId:newUid(),garment: item.garment, measurements: { ...item.measurements } } : { groupId:newUid(), measurements: {} };
    if (!hasItemDetails(item) && !sameFit) return;
    const empty = items.findIndex(it => !hasItemDetails(it));
    if (empty >= 0) {
      setItems(prev => prev.map((it, i) => i === empty ? next : it));
      choose(empty);
    } else {
      setItems(prev => [...prev, next]);
      choose(items.length);
    }
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if ((!settled && !finishByVoice.current) || busy || mediaBusy || selectingDesign) return;
    if (items.some(it=>(it.quantity ?? 1)<minimumPieces(it))) {setError(true);return;}
    if (items.some(it=>it.piecePhotos && !validPhotoLinks(it.piecePhotos,it.quantity ?? 1))) {setError(true);return;}
    if (items.some(it => it.quantity !== undefined && (!Number.isInteger(it.quantity) || it.quantity < 1 || it.quantity > 999))) {
      setError(true); return;
    }
    setBusy(true);
    try {
      await onSave({ ...work, items: items.map(it => ({ ...it, design: it.design?.trim() || undefined })).filter(hasItemDetails) },finishByVoice.current);
    } catch { setError(true); setBusy(false); }
  };

  return <Sheet title={t('workDetails', lang)} onClose={onClose}><form ref={form} className="ledger-form work-form" onSubmit={submit}>
    <div className="work-groups" role="group" aria-label={hi ? 'कपड़ा चुनें' : 'Choose garment group'}>
      {items.map((it, i) => <button key={i} type="button" disabled={!settled} aria-pressed={active === i} onClick={() => choose(i)}>
        <span>{i + 1}</span>{garmentLabel(it.garment, lang)}{(it.quantity ?? 1) > 1 && ` × ${it.quantity}`}
      </button>)}
    </div>
    <WorkConversation initialInstruction={active===firstGroup ? firstInstruction.current : undefined} channel={channel} key={'conversation-'+active} lang={lang} speechLang={speechLang ?? preferences.speechLang} engine={engine ?? preferences.voiceEngine ?? 'groq'} micDevice={micDevice ?? preferences.micDevice} active={active} value={work} onBusyChange={setVoiceBusy} onFinish={channel ? ()=>{
      if (busy || mediaBusy || selectingDesign) return;
      finishByVoice.current=true;form.current?.requestSubmit();finishByVoice.current=false;
    } : undefined} onApply={(next,source) => {
      setCopy(undefined);
      const updated={...next,items:next.items.map(it=>it.groupId ? it : {...it,groupId:newUid()})};
      setItems(updated.items);onVoiceApplied?.(updated,active,source);
      if (next.price !== work.price) setPrice(next.price?.toString() ?? '');
      if (next.shipping !== work.shipping) setShipping(next.shipping?.toString() ?? '');
      if (next.advance !== work.advance) setAdvance(next.advance?.toString() ?? '');
      if (JSON.stringify(next.materials ?? []) !== JSON.stringify(work.materials)) materialEditor.replaceMaterials(next.materials ?? []);
    }} />
    <div className="work-item" key={active}>
      <div className="work-garment-line">
        <label className="form-field"><span>{t('garment', lang)}</span><select value={item.garment ?? ''} onChange={e => update({ garment: e.target.value || undefined })}>
          <option value="">—</option>{GARMENTS.map(g => <option key={g.key} value={g.key}>{garmentLabel(g.key,lang)}</option>)}</select></label>
        <label className="form-field"><span>{hi ? 'इस डिज़ाइन के पीस' : 'Pieces in this design'}</span>
          <input type="number" inputMode="numeric" step="1" min={minimumPieces(item)} max="999" placeholder="1" value={item.quantity ?? ''} onChange={e => {
            const n = e.target.valueAsNumber;
            if (!e.target.value || (Number.isInteger(n) && n >= 1 && n <= 999)) update({ quantity: e.target.value ? n : undefined });
          }} /></label>
      </div>
      {pieceFitLines(item,lang).map(line=><p key={line}>{line}</p>)}
      <TemplatePicker lang={lang} garment={item.garment} currentTitle={item.catalogueTitle} onBusyChange={setSelectingDesign} onChoose={(design, addQuote) => {
        setCopy(undefined);
        setItems(prev=>prev.map((it,i)=>i===active ? applyDesignToItem(it,design) : it));
        if (addQuote) {
          if (design.price !== undefined) setPrice(v=>String((Math.round((Number(v)||0)*100)+Math.round(design.price!*100))/100));
          if (design.materials.length) materialEditor.appendMaterials(design.materials);
        }
      }} />
      <label className="form-field"><span>{t('design', lang)}</span><textarea value={item.design ?? ''} rows={2} maxLength={1000} placeholder={t('designHint',lang)} onChange={e => update({design:e.target.value})} /></label>
      {item.catalogueTitle && <p className="catalogue-origin">{t('catalogue',lang)} · {item.catalogueTitle}</p>}
      <details className="requirements-fields">
        <summary>{t('requirements',lang)}{requirementLines(item.requirements,lang).length > 0 && ` · ${requirementLines(item.requirements,lang).length}`}</summary>
        <div className="feature-grid">{featuresFor(item.garment, item.requirements).map(key => <label className="form-field" key={key}><span>{featureLabel(key,lang)}</span>
          <select value={item.requirements?.[key] ?? ''} onChange={e => update({requirements:{ ...item.requirements, [key]:e.target.value || undefined }})}>
            <option value="">{t('unspecified',lang)}</option>{Object.entries(choices[key]).map(([code,label]) =>
              <option value={code} key={code}>{label[hi ? 1 : 0]}</option>)}</select></label>)}</div>
        <label className="form-field"><span>{featureLabel('instructions',lang)}</span><textarea rows={2} maxLength={1000} value={item.requirements?.instructions ?? ''}
          onChange={e => update({requirements:{ ...item.requirements, instructions:e.target.value }})} /></label>
      </details>
      <GarmentWorkTools items={items} item={item} lang={lang} onChange={update} onBusyChange={setMediaBusy} />
      <div className="work-brief-actions">
        {(item.design || requirementLines(item.requirements, lang).length > 0 || item.decisions?.length || item.catalogueTitle) ? <button type="button" className="text-button" onClick={async () => {
          try { await navigator.clipboard.writeText(brief); setCopy('copied'); } catch { setCopy('select'); }
        }}>{hi ? 'डिज़ाइन विवरण कॉपी करें' : 'Copy design brief'}</button> : null}
        {copy === 'copied' && <span role="status">{hi ? 'कॉपी हो गया' : 'Copied'}</span>}
        {copy === 'select' && <textarea aria-label={hi ? 'डिज़ाइन विवरण' : 'Design brief'} readOnly value={brief} onFocus={e => e.target.select()} autoFocus />}
      </div>
    </div>
    <div className="work-group-actions">
      {item.garment && <button type="button" className="secondary" disabled={!settled || items.length >= 20} onClick={() => add(true)}>{hi ? 'इसी नाप पर नया डिज़ाइन' : 'New design with this fit'}</button>}
      <button type="button" className="text-button" disabled={!settled || !hasItemDetails(item) || items.length >= 20} onClick={() => add(false)}><Icon name="plus" size={16} />{t('addGarment',lang)}</button>
      {active === items.length - 1 && active >= value.items.length && active > 0 && <button type="button" className="text-button" disabled={!settled} onClick={() => {
        setItems(prev => prev.slice(0,-1)); choose(active - 1);
      }}>{hi ? 'यह समूह हटाएँ' : 'Remove this group'}</button>}
    </div>
    <section className="work-billing"><h3>{hi ? 'पूरे ऑर्डर का बिल' : 'Order bill'}</h3>
      {pieces > 1 && <p>{hi ? `सभी ${pieces} पीस के लिए शुल्क डालें।` : `Enter charges for all ${pieces} pieces together.`}</p>}
      <MaterialFields editor={materialEditor} lang={lang} />
      <div className="charge-inputs">{([['stitchingFee',price,setPrice],['shipping',shipping,setShipping],['advance',advance,setAdvance]] as const).map(([label,v,change]) =>
        <label className="form-field" key={label}><span>{t(label,lang)} (₹)</span><input type="number" inputMode="decimal" step=".01" min="0" max="9999999.99" value={v} onChange={e => change(e.target.value)} /></label>)}</div>
      <button type="button" className="text-button" aria-pressed={advance === '0'} onClick={() => setAdvance('0')}>{hi ? 'एडवांस नहीं लिया' : 'No advance received'}{advance === '0' && ' ✓'}</button>
      <dl className="work-totals"><div><dt>{t('total',lang)}</dt><dd>{totals.total === undefined ? '—' : money(totals.total)}</dd></div>
        <div><dt>{t('balance',lang)}</dt><dd>{totals.balance === undefined ? '—' : money(totals.balance)}</dd></div></dl>
    </section>
    {error && <p role="alert">{t('saveError',lang)}</p>}
    <div className="sheet-actions"><button className="secondary" type="button" onClick={onClose}>{t('cancel',lang)}</button>
      <button className="primary" disabled={!settled}>{t('save',lang)}</button></div>
  </form></Sheet>;
}
