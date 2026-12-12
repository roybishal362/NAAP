import { applyDesignToItem } from './catalogue.ts';
import { catalogueTemplates } from './designTemplates.ts';
import type { Draft } from './draft.ts';
import { minimumPieces } from './piecePhotos.ts';
import type { Lang } from './format.ts';
import { WORDS } from './numbers.ts';
import { GARMENTS } from './vocab.ts';

export interface BatchPlan { garment:string; groups:{code:string; quantity:number}[] }
export type BatchReading = {plan:BatchPlan} | {invalid:true};

const number = (s:string) => /^\d{1,3}$/.test(s) ? Number(s) : WORDS[s];
const prefixes = new Set(catalogueTemplates('en').map(d=>d.code!.split('-')[0]));
type PartialGroup = {remaining:number};
const garmentWords=new Set(GARMENTS.flatMap(g=>[g.en.toLowerCase(),g.en.toLowerCase()+'s',g.hi,...g.syn]));

/** A run of catalogue codes is one proposal. A bad code or a mismatched total invalidates the entire run. */
function codeWords(text:string) {
  return text.toLowerCase().replace(/[०-९]/g,c=>String(c.charCodeAt(0)-0x966))
    .replace(/[০-৯]/g,c=>String(c.charCodeAt(0)-0x9e6))
    .replace(/(?:बी\s*एल|bee\s+ell|b\s+l)(?=\s|-)/giu,'bl')
    .replace(/\b([a-z]{2})[ -]+(?:zero|oh) (one|two|three|four|five|six|seven|eight|nine)\b/gu,(_,a,b)=>a+'-0'+WORDS[b]);
}

const codePattern=/(?<![a-z])([a-z]{2})[- ]*(\d{1,2})\b/gu;

/** Keep an announced count and its codes together, while leaving measurements and charges in their own clauses. */
export function groupCatalogueClauses(clauses:string[]) {
  const out:string[]=[];
  let run:string[]=[];
  for (const clause of clauses) {
    const words=codeWords(clause);
    if ([...words.matchAll(codePattern)].some(m=>prefixes.has(m[1].toUpperCase()))) {
      if (!run.length) {
        while (out.length) {
          const intro=codeWords(out.at(-1)!).replace(/[.,!।]/gu,' ').trim().split(/\s+/u);
          if (!intro.every(w=>garmentWords.has(w) || typeof number(w)==='number')) break;
          run.unshift(out.pop()!);
        }
      }
      run.push(clause);
    } else {
      if (run.length) {out.push(run.join(' '));run=[];}
      out.push(clause);
    }
  }
  if (run.length) out.push(run.join(' '));
  return out;
}

function readGroups(text:string): BatchReading | PartialGroup | undefined {
  const words=codeWords(text);
  // Speech recognition often joins the count to the code ("3BL01").
  const codes = [...words.matchAll(codePattern)].filter(m=>prefixes.has(m[1].toUpperCase()));
  if (!codes.length) return;
  if (/[?？]|\b(?:maybe|or|should|could|if|without|wrong|cancel|instead|not|no)\b|(?:^|\s)(?:या|अगर|क्या|नहीं|मत)(?:\s|$)/iu.test(words)) return {invalid:true};
  const designs=catalogueTemplates('en');
  const groups:BatchPlan['groups']=[];
  let garment='';
  let end=0;
  let total:number|undefined;
  for (const [index, match] of codes.entries()) {
    const code=match[1].toUpperCase()+'-'+match[2].padStart(2,'0');
    const design=designs.find(d=>d.code===code);
    if (!design || (garment && garment!==design.garment) || groups.some(g=>g.code===code)) return {invalid:true};
    const before=words.slice(end,match.index).replace(/[,.:;×]/gu,' ').trim().split(/\s+/u);
    const nums=before.map(number).filter(n=>typeof n === 'number');
    if (!index && nums.length===2) total=nums.shift();
    if (nums.length!==1 || !Number.isInteger(nums[0]) || nums[0]<1 || nums[0]>999) return {invalid:true};
    garment=design.garment;
    groups.push({code,quantity:nums[0]});
    end=match.index+match[0].length;
  }
  if (words.slice(end).replace(/[.,।!\s]/gu,'')) return {invalid:true};
  const pieces=groups.reduce((sum,g)=>sum+g.quantity,0);
  if (total!==undefined && total>pieces && total<=999) return {remaining:total-pieces};
  if (total!==undefined && total!==pieces) return {invalid:true};
  return {plan:{garment,groups}};
}

export function readBatchPlan(text:string):BatchReading|undefined {
  const batch=readGroups(text);
  return batch && 'remaining' in batch ? {invalid:true} : batch;
}

/** Keep only unfinished, counted groups across a natural pause. Any unrelated utterance cancels the fragment. */
export class SpokenGroups {
  private previous?:{text:string; item:number; time:number};
  clear() { this.previous=undefined; }
  read(text:string,item:number,time=Date.now()) {
    const prior=this.previous;
    this.clear();
    const current=readGroups(text);
    if (!current) return;
    let result=current;
    let source=text;
    if (prior && item===prior.item && time-prior.time<=10000 && 'plan' in current) {
      const joined=prior.text+' '+text;
      const combined=readGroups(joined);
      if (combined && !('invalid' in combined)) {source=joined;result=combined;}
      else if (combined) return combined;
    }
    if ('remaining' in result) this.previous={text:source,item,time};
    return result;
  }
}

export function batchDescription(plan:BatchPlan,lang:Lang) {
  const templates=catalogueTemplates(lang);
  return plan.groups.map(g=>g.quantity+' × '+g.code+' '+templates.find(d=>d.code===g.code)?.title).join(' · ');
}

export function applyBatches(draft: Draft, plan: BatchPlan, lang: Lang): Draft {
  const templates=catalogueTemplates(lang);
  const source=draft.items[draft.active];
  if (!source || (source.garment && source.garment!==plan.garment)) return draft;
  const reuse=(!source.design && !source.catalogueTitle) || source.catalogueTitle?.startsWith(plan.groups[0].code+' · ');
  if (draft.items.length+plan.groups.length-(reuse?1:0)>20) return draft;
  const next=structuredClone(draft);
  for (const [i,group] of plan.groups.entries()) {
    const design=templates.find(d=>d.code===group.code);
    if (!design || design.garment!==plan.garment) return draft;
    const current=i===0 && reuse ? source : {measurements:{...source.measurements}};
    const item={...applyDesignToItem(current,design),quantity:group.quantity};
    if (group.quantity<minimumPieces(current)) return draft;
    if (i===0 && reuse) next.items[next.active]=item;
    else next.items.push(item);
  }
  return next;
}
