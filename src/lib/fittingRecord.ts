import type { Draft } from './draft.ts';
import { fieldLabel, garmentLabel, pieceFitLines, type Lang } from './format.ts';
import { requirementLines } from './requirements.ts';
import { money } from './billing.ts';
import type { FieldKey } from './vocab.ts';
import { hasItemDetails } from './catalogue.ts';

export interface FittingRecord {
  at:number;
  confirmedBy:'operator';
  lang:Lang;
  lines:string[];
}

/** A reviewed snapshot. Only fields the tailor can inspect at checkout can become part of the record. */
export function fittingRecordLines(draft:Draft,lang:Lang):string[] {
  const lines=draft.items.filter(hasItemDetails).map((item,i)=>{
    const label=garmentLabel(item.garment,lang);
    const measurements=Object.entries(item.measurements).map(([k,v])=>fieldLabel(k as FieldKey,lang)+' '+v+'″');
    return [String(i+1)+'. '+label+' × '+(item.quantity ?? 1),item.catalogueTitle,item.design,
      ...measurements,...pieceFitLines(item,lang),...requirementLines(item.requirements,lang)].filter(Boolean).join(' · ');
  });
  for (const [k,label] of [['price',lang==='hi'?'सिलाई':'Stitching'],['shipping',lang==='hi'?'शिपिंग':'Shipping'],['advance',lang==='hi'?'अग्रिम':'Advance']] as const) {
    if(draft[k]!==undefined) lines.push(label+' '+money(draft[k]!));
  }
  for(const m of draft.materials ?? []) lines.push(m.name+' · '+m.quantity+' '+m.unit+' × '+money(m.rate));
  return lines;
}
