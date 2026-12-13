import { GarmentNotes, type UpdateItem } from './GarmentNotes.tsx';
import { GarmentReference } from './GarmentReference.tsx';
import { useState } from 'react';
import { askPair, fieldLabel, fmtNum, garmentFields, garmentLabel, type Lang } from '../lib/format.ts';
import { FIELDS, type FieldKey } from '../lib/vocab.ts';
import type { Draft } from '../lib/draft.ts';
import type { Measurements } from '../lib/parse.ts';
import { requirementLines } from '../lib/requirements.ts';
import { Icon } from './icons.tsx';
import { Sheet } from './ui.tsx';
import { GarmentFigure } from './GarmentFigure.tsx';
import { figure } from '../lib/garments.ts';
import { examplePair, sayNumber } from '../lib/sampleFits.ts';

const common: FieldKey[] = ['chest','waist','shoulder','length'];

type Props = {
  update: UpdateItem; draft: Draft; lang: Lang; landed: string | null; previous?: Measurements; flagged?: FieldKey; unchecked?: FieldKey[];
  provisional: Measurements; awaiting?: FieldKey; unclear: boolean; heardValue?: number; noWords: boolean;
  processing: boolean; onItem: (index:number)=>void; onEdit: (key:FieldKey, suggested?:number)=>void;
  /** Values carried over from the last fit that she has not re-taken or confirmed yet (shown in chalk). */
  carried?: FieldKey[]; onConfirmCarried?: ()=>void;
};

export function MeasurementBoard({update,draft,lang,landed,previous,flagged,unchecked=[],provisional,awaiting,unclear,heardValue,noWords,processing,onItem,onEdit,carried=[],onConfirmCarried}:Props) {
  const [picker,setPicker]=useState<'all'|'heard'|null>(null);
  const [photoView,setPhotoView]=useState(()=>{const it=draft.items[draft.active];return !!(it?.referencePhotoId || it?.catalogueTitle);});
  const hi=lang==='hi';
  const item=draft.items[draft.active];
  const values=item.measurements;
  const expected=item.garment ? garmentFields(item.garment) : common;
  const present=Object.keys(values) as FieldKey[];
  const pending=Object.keys(provisional) as FieldKey[];
  const visible=[...new Set([...expected.filter(k=>values[k]!==undefined),...present,...pending])];
  for (const key of expected) {
    if (visible.length>=4) break;
    if (!visible.includes(key)) visible.push(key);
  }
  const details = [item.catalogueTitle,item.design,...requirementLines(item.requirements,lang)].filter(Boolean);
  const missing=expected.filter(k=>!visible.includes(k));
  const latest=present.find(key=>landed===draft.active+'.'+key);
  // The field in focus on the picture: the one being asked for, a flagged one, the one that just landed, else the next empty one.
  const landedKey=present.find(key=>landed===draft.active+'.'+key);
  const focus:FieldKey|undefined=awaiting ?? flagged ?? landedKey ?? expected.find(k=>values[k]===undefined);
  const guide = focus === 'sleeve_length' ? (hi ? 'कंधे की सिलाई से बाजू के किनारे तक' : 'Shoulder seam to sleeve edge')
    : focus === 'length' && item.garment === 'kurti' ? (hi ? 'कंधे से नीचे के किनारे तक' : 'Shoulder to hem') : '';
  const taken=expected.filter(k=>values[k]!==undefined).length;
  // Naap asks for two measurements at once: the one being asked for (or the next empty one) and the one after it.
  const ask:FieldKey[]=askPair({garment:item.garment,measurements:values},awaiting);
  const askText=ask.map(k=>fieldLabel(k,lang));
  const ex=examplePair(item.garment, ask).map(sayNumber);
  const selectField=(key:FieldKey)=>{onEdit(key,picker==='heard'?heardValue:undefined);setPicker(null);};
  return <section id="fitting-measurements" className="measure-board" aria-labelledby="measure-title">
    <header><div><h2 id="measure-title">{hi?'नाप':'Measurements'}</h2>
      <p>{[draft.customerName,item.garment && garmentLabel(item.garment,lang),hi?'इंच':'Inches'].filter(Boolean).join(' · ')}</p></div>
      <button type="button" className="measure-add" aria-label={hi?'नाप जोड़ें':'Add measurement'} onClick={()=>setPicker('all')}><Icon name="plus" size={16}/>{hi?'नाप जोड़ें':'Add field'}</button></header>
    {draft.items.length>1 && <div className="measure-tabs">{draft.items.map((it,i)=><button type="button" key={i}
      aria-pressed={draft.active===i} onClick={()=>onItem(i)}>{garmentLabel(it.garment,lang)}{it.catalogueTitle ? ' · '+it.catalogueTitle.split(' · ')[0] : ' · '+(i+1)}{(it.quantity ?? 1)>1 && ' × '+it.quantity}</button>)}</div>}
    {item.garment && <div className="sheet-switch" role="group" aria-label={hi?'कपड़े का दृश्य':'Garment view'}>
      <button type="button" aria-pressed={!photoView} onClick={()=>setPhotoView(false)}>{hi?'नाप का चित्र':'Drawing'}</button>
      <button type="button" aria-pressed={photoView} onClick={()=>setPhotoView(true)}>{hi?'संदर्भ फ़ोटो':'Reference photo'}</button></div>}
    {photoView && item.garment ? <GarmentReference key={'photo-'+draft.active} item={item} lang={lang} update={update}/> : item.garment && figure(item.garment) && <div className="gf-row">
      <GarmentFigure garment={item.garment} values={values} sleeve={item.requirements?.sleeve} notes={item.decisions} carried={carried} active={focus} soon={ask.filter(k=>k!==focus)} lang={lang} onPick={k=>onEdit(k)}/>
      <div className="gf-side">
        <span className="gf-now">{awaiting ? (hi?'अब बोलिए':'Say now') : focus && values[focus]!==undefined ? (hi?'अभी लिखा':'Just taken') : (hi?'अगला नाप':'Next')}</span>
        {focus ? <><span className="gf-name">{fieldLabel(focus,lang)}</span>
          <span className="gf-big">{values[focus]!==undefined ? <>{fmtNum(values[focus]!)}<small>″</small></> : <span style={{opacity:.35}}>—</span>}</span>{guide && <small className="gf-guide">{guide}</small>}</>
          : <span className="gf-name">{hi?'सब नाप हो गए':'All taken'}</span>}
        {ask.length>1 && taken<expected.length && <div className="gf-ask"><div className="gf-ask-row">{ask.map((k,i)=><span key={k}><b>{i+1}</b>{fieldLabel(k,lang)}</span>)}</div>
          <small>{hi?`बोलिए: “${askText[0]} ${ex[0]}, ${askText[1]} ${ex[1]}” या सीधे “${ex[0]}, ${ex[1]}”। अपने शब्द भी चलेंगे।`:`Say “${askText[0]} ${ex[0]}, ${askText[1]} ${ex[1]}” or just “${ex[0]}, ${ex[1]}”. Your own words work too.`}</small></div>}
        <div className="gf-prog" role="progressbar" aria-valuemin={0} aria-valuemax={expected.length} aria-valuenow={taken}><i style={{width:`${expected.length?Math.round(taken/expected.length*100):0}%`}}/></div>
        <span className="gf-count">{hi?`${expected.length} में से ${taken} नाप`:`${taken} of ${expected.length} taken`}</span>
      </div>
    </div>}
    {present.length>4 && latest && <p className="measure-last" role="status">
      {hi?'आखिरी नाप':'Last recorded'} · {fieldLabel(latest,lang)} <strong>{fmtNum(values[latest]!)}″</strong>
    </p>}
    <div className="measure-grid" aria-live="polite" aria-atomic="false">
      {visible.map(k=>{
        const v=values[k], candidate=provisional[k], checking=candidate!==undefined && candidate!==v;
        const delta=v!==undefined && previous?.[k]!==undefined ? v-previous[k]! : 0;
        return <button type="button" key={k} className="measure-cell" data-field={k}
          data-state={checking?'pending':v===undefined?'empty':'captured'} data-latest={landed===draft.active+'.'+k} data-flagged={flagged===k} data-unchecked={v!==undefined && unchecked.includes(k)} data-carried={v!==undefined && !checking && carried.includes(k)}
          onClick={()=>onEdit(k)}>
          <span className="measure-label">{fieldLabel(k,lang)}</span>
          <strong>{v!==undefined ? fmtNum(v)+'″' : checking ? fmtNum(candidate)+'″' : '—'}</strong>
          {checking && <small>{hi?'जाँच जारी':'Checking'}{v!==undefined && ' · '+fmtNum(candidate)+'″'}</small>}
          {!checking && v!==undefined && carried.includes(k) && <small>{hi?'पिछला नाप':'Last fit'}</small>}
          {!checking && !carried.includes(k) && delta!==0 && <small>{delta>0?'+':'−'}{fmtNum(Math.abs(delta))}{hi?' पिछले नाप से':' vs last'}</small>}
        </button>;
      })}
    </div>
    {carried.length>0 && <div className="measure-carry" role="status"><Icon name="replay" size={16}/>
      <span>{hi?`${carried.length} नाप पिछली फिटिंग से। नया बोलें, या`:`${carried.length} values from the last fit. Say new ones, or`}</span>
      {onConfirmCarried && <button type="button" onClick={onConfirmCarried}>{hi?'सब पहले जैसा ✓':'All the same ✓'}</button>}</div>}
    {heardValue!==undefined ? <button type="button" className="measure-prompt" onClick={()=>setPicker('heard')}>
      {hi?fmtNum(heardValue)+' इंच सुना। नाप का नाम बोलें या चुनें।':'Heard '+fmtNum(heardValue)+' inches. Say the field or choose it.'}</button>
      : <p className="measure-feedback" role="status">{noWords ? (hi?'शब्द साफ़ नहीं थे। नाप दोबारा बोलें या जोड़ें।':'No clear words. Repeat the measurement or add it here.')
        : unclear ? (hi?'कौन सा नाप है? जैसे “छाती 32” बोलें।':'Repeat the field and value together, such as “chest 32”.')
        : awaiting ? (hi?fieldLabel(awaiting,lang)+' कितना है?':'Say the '+fieldLabel(awaiting,lang).toLowerCase()+' value.')
        : processing ? (hi?'बोला हुआ नाप जाँच रहे हैं…':'Checking the spoken measurements…')
        : !present.length && !pending.length ? (hi?'“छाती 32” बोलें या किसी नाप पर टैप करें।':'Say “chest 32” or tap a field.') : null}</p>}
    {!!details.length && <div className="measure-requests"><h3>{hi?'डिज़ाइन की माँग':'Design requests'}</h3>
      <ul>{details.map((line,i)=><li key={i}>{line}</li>)}</ul></div>}
    {!!item.garment && !!missing.length && <details className="measure-missing"><summary>{hi?'बाकी नाप':'Still to take'} · {missing.length}</summary>
      <div>{missing.map(k=><button type="button" key={k} onClick={()=>onEdit(k)}>{fieldLabel(k,lang)}</button>)}</div></details>}
    {item.garment && <GarmentNotes key={'notes-'+draft.active} item={item} lang={lang} update={update}/>}
    {picker && <Sheet title={picker!=='heard' || heardValue===undefined ? (hi?'नाप चुनें':'Choose a measurement') : (hi?fmtNum(heardValue)+' इंच किसका नाप है?':'Which field is '+fmtNum(heardValue)+' inches?')} onClose={()=>setPicker(null)}>
      <div className="measure-picker">{FIELDS.map(({key})=><button type="button" key={key} onClick={()=>selectField(key)}>{fieldLabel(key,lang)}</button>)}</div>
    </Sheet>}
  </section>;
}
