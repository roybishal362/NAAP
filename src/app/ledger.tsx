import { useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db.ts';
import { billTotals, materialAmount, money, type Charges, type Contact } from '../lib/billing.ts';
import { garmentLabel, type Lang } from '../lib/format.ts';
import { MaterialFields } from './materials.tsx';
import { useMaterialEditor } from './useMaterialEditor.ts';
import { hasItemDetails } from '../lib/catalogue.ts';
import { choices, features, featureLabel, requirementLines } from '../lib/requirements.ts';
import { GARMENTS } from '../lib/vocab.ts';
import type { Item } from '../lib/parse.ts';
import { t, type StrKey } from './i18n.ts';
import { Sheet } from './ui.tsx';
import { Icon } from './icons.tsx';

export function ContactSheet({ lang, initial, customerId, forOrder, onSave, onClose }: {
  lang: Lang; initial: Contact; customerId?: number; forOrder?: boolean;
  onSave: (c: Contact, id?: number) => void | Promise<void>; onClose: () => void;
}) {
  const [contact, setContact] = useState(initial);
  const [linkedId, setLinkedId] = useState(customerId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const customers = useLiveQuery(() => forOrder ? db.customers.orderBy('key').toArray() : [], [forOrder]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!contact.name.trim() || busy) return;
    setBusy(true);
    try { await onSave({ name: contact.name.trim(), phone: contact.phone?.trim(), address: contact.address?.trim(),
      homeName: contact.homeName?.trim(), preferences: contact.preferences?.trim() }, linkedId); }
    catch { setError(true); setBusy(false); }
  };
  const fields = [['name','namePh'], ['homeName','homeName'], ['phone','phonePh'], ['address','address'], ['preferences','preferences']] as const;
  return <Sheet title={t('customerDetails', lang)} onClose={onClose}><form className="ledger-form" onSubmit={submit}>
    {forOrder && !!customers?.length && <label className="form-field"><span>{lang === 'hi' ? 'मौजूदा ग्राहक चुनें' : 'Choose existing customer'}</span>
      <select value={linkedId ?? ''} onChange={(e) => {
        const c = customers.find((row) => row.id === Number(e.target.value));
        setContact(c ?? { name: '' }); setLinkedId(c?.id);
      }}><option value="">{t('newCustomer', lang)}</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.phone || c.address || '#' + c.id}</option>)}</select>
    </label>}
    {fields.filter(([k]) => !forOrder || k !== 'preferences').map(([k,label]) => <label className="form-field" key={k}>
      <span>{t(label, lang)}</span><input value={contact[k] ?? ''} required={k === 'name'} type={k === 'phone' ? 'tel' : 'text'}
        onChange={(e) => {
          if (forOrder && k === 'name' && linkedId) { setLinkedId(undefined); setContact({ name: e.target.value }); }
          else setContact({ ...contact, [k]: e.target.value });
        }} /></label>)}
    {error && <p role="alert">{t('saveError', lang)}</p>}
    <div className="sheet-actions"><button className="secondary" type="button" onClick={onClose}>{t('cancel',lang)}</button>
      <button className="primary" disabled={busy || !contact.name.trim()}>{t('save',lang)}</button></div>
  </form></Sheet>;
}

export interface WorkDetails extends Omit<Charges, 'payments'> { items: Item[] }

export function BillBreakdown({ value, lang, legacy = false, quote = false }: { value: Charges; lang: Lang; legacy?: boolean; quote?: boolean }) {
  const { total, balance } = billTotals(value);
  const rows: [StrKey, number | undefined][] = [
    [legacy ? 'price' : 'stitchingFee', value.price], [quote ? 'designPrice' : 'total', total], ['advance', value.advance], ['balance', balance],
  ];
  return <div className="bill-breakdown">
    {!!value.materials?.length && <section><h3>{t('materials', lang)}</h3>{value.materials.map((line,i) =>
      <div className="bill-material" key={i}><div><strong>{line.name}</strong><small>{line.quantity} {line.unit} × {money(line.rate)}</small></div><b>{money(materialAmount(line))}</b></div>)}</section>}
    <dl>{rows.filter(([key,amount]) => amount !== undefined && (!quote || (key !== 'balance' && key !== 'advance'))).map(([label,amount]) =>
      <div key={label} className={label === 'total' || label === 'designPrice' ? 'bill-total' : ''}><dt>{t(label, lang)}</dt><dd>{money(amount!)}</dd></div>)}</dl>
  </div>;
}

export function WorkSheet({ value, lang, onSave, onClose }: { value: WorkDetails; lang: Lang;
  onSave: (work: WorkDetails) => void | Promise<void>; onClose: () => void }) {
  const [items, setItems] = useState<Item[]>(value.items.length ? value.items : [{ measurements: {} }]);
  const materialEditor = useMaterialEditor(value.materials);
  const [price, setPrice] = useState(value.price?.toString() ?? '');
  const [advance, setAdvance] = useState(value.advance?.toString() ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const { materials } = materialEditor;
  const work = { items, materials, price: price === '' ? undefined : Number(price), advance: advance === '' ? undefined : Number(advance) };
  const updateItem = (index: number, patch: Partial<Item>) => setItems((prev) => prev.map((item,i) => i === index ? { ...item, ...patch } : item));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await onSave({ ...work, items: items.map((item) => ({ ...item, design: item.design?.trim() || undefined }))
        .filter(hasItemDetails) });
    } catch { setError(true); setBusy(false); }
  };
  return <Sheet title={t('workDetails', lang)} onClose={onClose}><form className="ledger-form" onSubmit={submit}>
    {items.map((item,i) => <div className="work-item" key={i}>
      <label className="form-field"><span>{t('garment', lang)} {i + 1}</span><select value={item.garment ?? ''} onChange={(e) => updateItem(i,{ garment: e.target.value || undefined })}>
        <option value="">—</option>{GARMENTS.map((g) => <option key={g.key} value={g.key}>{garmentLabel(g.key,lang)}</option>)}</select></label>
      <label className="form-field"><span>{t('design', lang)}</span><textarea value={item.design ?? ''} rows={2} placeholder={t('designHint',lang)}
        onChange={(e) => updateItem(i,{design: e.target.value})} /></label>
      {item.catalogueTitle && <p className="catalogue-origin">{t('catalogue',lang)} · {item.catalogueTitle}</p>}
      <details className="requirements-fields" open={!!item.catalogueTitle || !!requirementLines(item.requirements,lang).length || undefined}>
        <summary>{t('requirements',lang)}</summary>
        <div className="feature-grid">{features.map((key) => <label className="form-field" key={key}><span>{featureLabel(key,lang)}</span>
          <select value={item.requirements?.[key] ?? ''} onChange={(e) => updateItem(i,{ requirements: { ...item.requirements, [key]: e.target.value || undefined } })}>
            <option value="">{t('unspecified',lang)}</option>{Object.entries(choices[key]).map(([code,label]) =>
              <option value={code} key={code}>{label[lang === 'hi' ? 1 : 0]}</option>)}</select></label>)}</div>
        <label className="form-field"><span>{featureLabel('instructions',lang)}</span><textarea rows={2} value={item.requirements?.instructions ?? ''}
          onChange={(e) => updateItem(i,{ requirements: { ...item.requirements, instructions:e.target.value } })} /></label>
      </details>
    </div>)}
    <button className="text-button" type="button" onClick={() => setItems([...items,{ measurements: {} }])}><Icon name="plus" size={16} />{t('addGarment',lang)}</button>
    <MaterialFields editor={materialEditor} lang={lang} />
    <div className="charge-inputs">{([['stitchingFee',price,setPrice],['advance',advance,setAdvance]] as const).map(([label,v,change]) =>
      <label className="form-field" key={label}><span>{t(label,lang)} (₹)</span><input type="number" step=".01" min="0" value={v} onChange={(e) => change(e.target.value)} /></label>)}</div>
    <div className="material-footer"><strong>{t('total',lang)}</strong><b>{money(billTotals(work).total ?? 0)}</b></div>
    {error && <p role="alert">{t('saveError',lang)}</p>}
    <div className="sheet-actions"><button className="secondary" type="button" onClick={onClose}>{t('cancel',lang)}</button>
      <button className="primary" disabled={busy}>{t('save',lang)}</button></div>
  </form></Sheet>;
}
