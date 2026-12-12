import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db.ts';
import { designCode, type Design } from '../lib/catalogue.ts';
import { billTotals, money } from '../lib/billing.ts';
import { designWithPhoto } from '../lib/photos.ts';
import { catalogueTemplates, smallImage } from '../lib/designTemplates.ts';
import { DesignImage } from './DesignImage.tsx';
import { garmentLabel, type Lang } from '../lib/format.ts';
import { CataloguePhoto } from './CataloguePhoto.tsx';

export function TemplatePicker({ lang, garment, currentTitle, onChoose, onBusyChange }: {
  lang: Lang; garment?: string; currentTitle?:string; onChoose: (design: Design, addQuote:boolean) => void;
  onBusyChange:(busy:boolean)=>void;
}) {
  const hi = lang === 'hi';
  const [code, setCode] = useState('');
  const [quote, setQuote] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState(false);
  const saved = useLiveQuery(()=>db.designs.orderBy('updatedAt').reverse().toArray(),[]) ?? [];
  const templates = [...saved,...catalogueTemplates(lang)].filter(d => !garment || d.garment === garment);
  const picked = templates.find(d => designCode(d) === code);
  const total = picked && billTotals(picked).total;
  const canAddQuote = !!picked?.id && total !== undefined && !currentTitle?.startsWith(code+' · ');
  return <div className="work-template">
    <label className="form-field"><span>{hi ? 'कैटलॉग से डिज़ाइन' : 'Design from catalogue'}</span>
      <select disabled={busy} value={picked ? code : ''} onChange={e => {setCode(e.target.value);setQuote(false);setError(false);}}>
        <option value="">{hi ? 'डिज़ाइन चुनें' : 'Select a design'}</option>
        {templates.map(d => <option key={designCode(d)} value={designCode(d)}>{designCode(d)} · {!garment && garmentLabel(d.garment,lang) + ' · '}{d.title}</option>)}
      </select>
    </label>
    {picked && <div className="template-review">
      {picked.image ? <DesignImage src={smallImage(picked.image)} alt={picked.title} lang={lang} />
        : picked.code ? <CataloguePhoto garment={picked.garment} lang={lang}/> : picked.photo && <img className="shop-design-preview" src={picked.photo} alt={picked.title}/>}
      <p>{picked.description}</p>
      {canAddQuote && <label className="quote-choice"><input type="checkbox" checked={quote} onChange={e=>setQuote(e.target.checked)} />
        {hi ? 'मौजूदा बिल में जोड़ें' : 'Add this quote to the current bill'} · {money(total!)}</label>}
      <button type="button" className="secondary" disabled={busy} onClick={async () => {
        setBusy(true);onBusyChange(true);setError(false);
        try {onChoose(await designWithPhoto(picked),canAddQuote && quote);setCode('');setQuote(false);}
        catch {setError(true);}
        finally {setBusy(false);onBusyChange(false);}
      }}>{hi ? 'यह डिज़ाइन लगाएँ' : 'Use this design'}</button>
      {error && <p role="alert">{hi ? 'संदर्भ फ़ोटो नहीं जुड़ी। फिर कोशिश करें।' : 'Could not attach the design photo. Try again.'}</p>}
    </div>}
  </div>;
}
