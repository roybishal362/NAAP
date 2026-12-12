import { readBatchPlan } from './batchPlan.ts';
import { applyParse, type Draft } from './draft.ts';
import { fittingPhrase, isNoise } from './dictation.ts';
import { fieldLabel, garmentLabel, type Lang } from './format.ts';
import { money, type Material } from './billing.ts';
import { requirementLines } from './requirements.ts';
import { normalize, type ParseResult, type Item } from './parse.ts';
import type { FieldKey } from './vocab.ts';

export type WorkValue = { items: Item[]; price?: number; advance?: number; shipping?: number; materials?: Material[] };

/** A dictation tool can insert several complete sentences. Preserve decimal points and in-sentence corrections. */
export function conversationPhrases(text:string) {
  return text.trim().match(/(?:\d\.\d|[^.!?।\n]|\.(?=\d))+[.!?।]*|[^\s]/gu)?.map(s=>s.trim()).filter(Boolean) ?? [];
}

export function workTurn(result:ParseResult) {
  return !!(result.items.some(i=>i.garment || i.quantity || i.design || i.requirements || Object.keys(i.measurements).length)
    || result.price !== undefined || result.advance !== undefined || result.shipping !== undefined || result.materials?.length);
}

export function workLines(r:ParseResult,lang:Lang) {
  const hi = lang === 'hi';
  const lines = r.items.flatMap(i=>[i.garment && garmentLabel(i.garment,lang),
    i.quantity === undefined ? undefined : i.quantity + (hi?' नग':' pcs'),
    ...Object.entries(i.measurements).map(([key,v])=>fieldLabel(key as FieldKey,lang)+' '+v+'″'),
    ...requirementLines(i.requirements,lang),i.design].filter((v):v is string=>Boolean(v)));
  if (r.price !== undefined) lines.push((hi?'सिलाई ':'Stitching ')+money(r.price));
  if (r.shipping !== undefined) lines.push((hi?'शिपिंग ':'Shipping ')+money(r.shipping));
  if (r.advance !== undefined) lines.push((hi?'अग्रिम ':'Advance ')+money(r.advance));
  for (const m of r.materials ?? []) lines.push(m.name+' · '+m.quantity+' '+m.unit+' × '+money(m.rate));
  return lines;
}

export const workConfirmation = {en:'Add these details?', hi:'लिख दूँ?'};

/** The first change can play while the rest of the read-back is synthesized. */
export function workReadback(lines:string[], lang:Lang) {
  const spoken = lines.map(line => line
    .replace(/₹([\d,.]+)/gu, (_, amount:string) => amount.replaceAll(',', '') + (lang==='hi'?' रुपये':' rupees'))
    .replace(/″/gu, lang==='hi'?' इंच':' inches'));
  const parts:string[]=[];
  for (const [index,line] of spoken.entries()) {
    const words=line.trim().split(/\s+/u);
    for (const [i,word] of words.entries()) {
      const previous=parts.at(-1);
      const separator=i===0?', ':' ';
      if (!previous || index===1 && i===0 || previous.length+separator.length+word.length>200) {
        // The voice endpoint accepts 400 characters. A pasted unbroken token can exceed that alone.
        parts.push(...(word.match(/[\s\S]{1,200}/gu) ?? []));
      } else parts[parts.length-1]=previous+separator+word;
    }
  }
  return [...parts,workConfirmation[lang]];
}

export function isReadbackEcho(words:string, prompt:string) {
  const phrase = normalize(words), source = normalize(prompt);
  return !!phrase && (' ' + source + ' ').includes(' ' + phrase + ' ');
}

/** Only the selected or explicitly named garment and quoted charges belong in this sheet. */
export function hearWork(words:string,index:number,lang:Lang='en') {
  const batch=readBatchPlan(words);
  if (batch) return 'plan' in batch ? {question:false,result:{intent:'order',items:[],warnings:[],removals:[],batchPlan:batch.plan,batchLang:lang} as ParseResult} : undefined;
  if (isNoise(words)) return;
  const phrase = fittingPhrase(words,{item:index},true);
  const result = phrase.proposal ?? phrase.result;
  if (phrase.relative || result.warnings.some(w=>w === 'unassigned-number' || w === 'incomplete-material' || w === 'order-total-needed')) return;
  if (!workTurn(result)) return;
  return {result, question:!!phrase.proposal};
}

export function applyWork(value:WorkValue, active:number, turns:ParseResult[]) {
  let d:Draft = {...value,active};
  for (const r of turns) {
    const previous=d.active;
    if (r.workGroupId) {
      const index=d.items.findIndex(i=>i.groupId===r.workGroupId);
      if (index<0) continue;
      d={...d,active:index};
    }
    const target=d.items[d.active];
    if (r.workGroupId && r.items.some(it=>it.garment && target.garment && it.garment!==target.garment)) {
      d={...d,active:previous};continue;
    }
    if (r.workPiece!==undefined) {
      const piece=r.workPiece;
      if (r.workGroupId && Number.isInteger(piece) && piece>=1 && piece<=(target.quantity ?? 1) && r.items.every(it=>!it.design && !it.requirements && it.quantity===undefined)) {
        const values=Object.assign({},...r.items.map(it=>it.measurements));
        const specific={...target.pieceMeasurements,[piece]:{...target.pieceMeasurements?.[piece],...values}};
        d={...d,items:d.items.map((it,i)=>i===d.active ? {...it,pieceMeasurements:specific} : it)};
        d=applyParse(d,{...r,items:[],removals:[],batchPlan:undefined}).draft;
      }
      d={...d,active:previous};continue;
    }
    const {items,price,advance,shipping,materials,batchPlan,batchLang} = r;
    d = applyParse(d,{items,price,advance,shipping,materials,batchPlan,batchLang,intent:'order',removals:[],warnings:[]}).draft;
    if (r.workGroupId) d={...d,active:previous};
  }
  const {items,price,advance,shipping,materials} = d;
  return {items,price,advance,shipping,materials};
}

