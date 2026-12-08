import { useState } from 'react';
import { fieldLabel, fmtNum, garmentFields, garmentLabel, type Lang } from '../lib/format.ts';
import { FIELDS, type FieldKey } from '../lib/vocab.ts';
import type { Draft } from '../lib/draft.ts';
import type { Measurements } from '../lib/parse.ts';
import { requirementLines } from '../lib/requirements.ts';
import { Icon } from './icons.tsx';
import { Sheet } from './ui.tsx';

const common: FieldKey[] = ['chest','waist','shoulder','length'];

type Props = {
  draft: Draft; lang: Lang; landed: string | null; previous?: Measurements; flagged?: FieldKey; unchecked?: FieldKey[];
  provisional: Measurements; awaiting?: FieldKey; unclear: boolean; heardValue?: number; noWords: boolean;
  processing: boolean; onItem: (index:number)=>void; onEdit: (key:FieldKey, suggested?:number)=>void;
  /** Values carried over from the last fit that she has not re-taken or confirmed yet (shown in chalk). */
  carried?: FieldKey[]; onConfirmCarried?: ()=>void;
};

export function MeasurementBoard({draft,lang,landed,previous,flagged,unchecked=[],provisional,awaiting,unclear,heardValue,noWords,processing,onItem,onEdit,carried=[],onConfirmCarried}:Props) {
  const [picker,setPicker]=useState<'all'|'heard'|null>(null);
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
  const selectField=(key:FieldKey)=>{onEdit(key,picker==='heard'?heardValue:undefined);setPicker(null);};
  return <section id="fitting-measurements" className="measure-board" aria-labelledby="measure-title">
    <header><div><h2 id="measure-title">{hi?'नाप':'Measurements'}</h2>
      <p>{[draft.customerName,item.garment && garmentLabel(item.garment,lang),hi?'इंच':'Inches'].filter(Boolean).join(' · ')}</p></div>
      <button type="button" className="measure-add" aria-label={hi?'नाप जोड़ें':'Add measurement'} onClick={()=>setPicker('all')}><Icon name="plus" size={16}/>{hi?'नाप जोड़ें':'Add field'}</button></header>
    {draft.items.length>1 && <div className="measure-tabs">{draft.items.map((it,i)=><button type="button" key={i}
      aria-pressed={draft.active===i} onClick={()=>onItem(i)}>{garmentLabel(it.garment,lang)} · {Object.keys(it.measurements).length}</button>)}</div>}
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
      {hi?fmtNum(heardValue)+' इंच सुना। किसका नाप है?':'Heard '+fmtNum(heardValue)+' inches. Choose the field.'}</button>
      : <p className="measure-feedback" role="status">{noWords ? (hi?'शब्द साफ़ नहीं थे। नाप दोबारा बोलें या जोड़ें।':'No clear words. Repeat the measurement or add it here.')
        : unclear ? (hi?'कौन सा नाप है? जैसे “छाती 32” बोलें।':'Repeat the field and value together, such as “chest 32”.')
        : awaiting ? (hi?fieldLabel(awaiting,lang)+' कितना है?':'Say the '+fieldLabel(awaiting,lang).toLowerCase()+' value.')
        : processing ? (hi?'बोला हुआ नाप जाँच रहे हैं…':'Checking the spoken measurements…')
        : !present.length && !pending.length ? (hi?'“छाती 32” बोलें या किसी नाप पर टैप करें।':'Say “chest 32” or tap a field.') : null}</p>}
    {!!details.length && <div className="measure-requests"><h3>{hi?'डिज़ाइन की माँग':'Design requests'}</h3>
      <ul>{details.map((line,i)=><li key={i}>{line}</li>)}</ul></div>}
    {!!item.garment && !!missing.length && <details className="measure-missing"><summary>{hi?'बाकी नाप':'Still to take'} · {missing.length}</summary>
      <div>{missing.map(k=><button type="button" key={k} onClick={()=>onEdit(k)}>{fieldLabel(k,lang)}</button>)}</div></details>}
    {picker && <Sheet title={picker!=='heard' || heardValue===undefined ? (hi?'नाप चुनें':'Choose a measurement') : (hi?fmtNum(heardValue)+' इंच किसका नाप है?':'Which field is '+fmtNum(heardValue)+' inches?')} onClose={()=>setPicker(null)}>
      <div className="measure-picker">{FIELDS.map(({key})=><button type="button" key={key} onClick={()=>selectField(key)}>{fieldLabel(key,lang)}</button>)}</div>
    </Sheet>}
  </section>;
}
