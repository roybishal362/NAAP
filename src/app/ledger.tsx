import { lazy, Suspense, useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db.ts';
import { billTotals, materialAmount, money, type Charges, type Contact } from '../lib/billing.ts';
import type { Item } from '../lib/parse.ts';
import { garmentLabel, type Lang } from '../lib/format.ts';
import { t, type StrKey } from './i18n.ts';
import { Sheet } from './ui.tsx';
import type { WorkSheetProps } from './WorkSheet.tsx';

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

export function BillBreakdown({ value, lang, legacy = false, quote = false }: { value: Charges & { items?: { garment?: string; price?: number }[] }; lang: Lang; legacy?: boolean; quote?: boolean }) {
  const { total, balance } = billTotals(value);
  const rows: [StrKey, number | undefined][] = [
    [legacy ? 'price' : 'stitchingFee', value.price], ['shipping', value.shipping], [quote ? 'designPrice' : 'total', total], ['advance', value.advance], ['balance', balance],
  ];
  const priced = (value.items ?? []).filter(x => x.price !== undefined);
  return <div className="bill-breakdown">
    {priced.length > 1 && <section>{priced.map((x, i) => <div className="bill-material" key={i}><div><strong>{garmentLabel(x.garment, lang)}</strong></div><b>{money(x.price!)}</b></div>)}</section>}
    {!!value.materials?.length && <section><h3>{t('materials', lang)}</h3>{value.materials.map((line,i) =>
      <div className="bill-material" key={i}><div><strong>{line.name}</strong><small>{line.quantity} {line.unit} × {money(line.rate)}</small></div><b>{money(materialAmount(line))}</b></div>)}</section>}
    <dl>{rows.filter(([key,amount]) => amount !== undefined && (!quote || (key !== 'balance' && key !== 'advance'))).map(([label,amount]) =>
      <div key={label} className={label === 'total' || label === 'designPrice' ? 'bill-total' : ''}><dt>{t(label, lang)}</dt><dd>{money(amount!)}</dd></div>)}</dl>
  </div>;
}

const WorkEditor = lazy(() => import('./WorkSheet.tsx'));
export function WorkSheet(props: WorkSheetProps) {
  return <Suspense fallback={<Sheet title={t('workDetails',props.lang)} onClose={props.onClose}><p role="status">…</p></Sheet>}><WorkEditor {...props} /></Suspense>;
}
