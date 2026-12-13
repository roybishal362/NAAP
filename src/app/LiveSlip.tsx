// The slip as it is being written: on a laptop the fitting's right-hand column shows the order exactly as the
// cutter will read it, filling in while the tailor speaks. Nothing here is editable; tapping a value on the
// drawing or a cell on the board is how values change.
import { billTotals, money } from '../lib/billing.ts';
import type { Draft } from '../lib/draft.ts';
import { fieldLabel, fmtDate, fmtNum, garmentFields, garmentLabel, type Lang } from '../lib/format.ts';
import type { FieldKey } from '../lib/vocab.ts';
import { Logo } from '../ui/logo.tsx';
import { GarmentThumb } from './GarmentFigure.tsx';

export function LiveSlip({ draft, lang, landed }: { draft: Draft; lang: Lang; landed: string | null }) {
  const hi = lang === 'hi';
  const items = draft.items.filter((it) => it.garment || Object.keys(it.measurements).length);
  return <section className="live-slip" aria-label={hi ? 'बनती हुई पर्ची' : 'Slip being written'}>
    <header><Logo size={22} word print /><span>{hi ? 'पर्ची, अभी लिखी जा रही है' : 'Slip, being written'}</span></header>
    <div className="ls-who"><b>{draft.customerName ?? (hi ? 'ग्राहक का नाम' : 'Customer name')}</b>
      {draft.delivery && <span>{hi ? 'डिलीवरी' : 'Delivery'} · {fmtDate(draft.delivery, lang)}</span>}</div>
    {!items.length && <p className="ls-empty">{hi ? 'कपड़ा और नाप बोलिए। पर्ची यहाँ अपने-आप भरती जाएगी।' : 'Say the garment and the numbers. The slip fills in here as you speak.'}</p>}
    {items.map((it) => {
      const idx = draft.items.indexOf(it);
      const keys = [...new Set([...garmentFields(it.garment), ...(Object.keys(it.measurements) as FieldKey[])])];
      return <div className="ls-item" key={idx} data-active={idx === draft.active || undefined}>
        <h3><GarmentThumb garment={it.garment} size={26} />{garmentLabel(it.garment, lang)}{(it.quantity ?? 1) > 1 && ` × ${it.quantity}`}{it.price !== undefined && ` · ₹${it.price}`}<small>{hi ? 'इंच' : 'inches'}</small></h3>
        <dl>{keys.map((k) => {
          const v = it.measurements[k];
          return <div key={k} data-empty={v === undefined || undefined} data-new={landed === idx + '.' + k || undefined}>
            <dt>{fieldLabel(k, lang)}</dt><dd>{v === undefined ? '—' : fmtNum(v)}</dd></div>;
        })}</dl>
      </div>;
    })}
    {(billTotals(draft).total !== undefined || draft.advance !== undefined) && <div className="ls-money">
      {draft.price !== undefined && <span>{hi ? 'सिलाई' : 'Stitching'} <b>₹{draft.price}</b></span>}
      {draft.shipping !== undefined && <span>{hi ? 'डिलीवरी शुल्क' : 'Shipping'} <b>{money(draft.shipping)}</b></span>}
      {(draft.materials?.length || draft.shipping !== undefined) ? <span>{hi ? 'कुल' : 'Total'} <b>{money(billTotals(draft).total ?? 0)}</b></span> : null}
      {draft.advance !== undefined && <span>{hi ? 'एडवांस' : 'Advance'} <b>₹{draft.advance}</b></span>}
    </div>}
  </section>;
}
