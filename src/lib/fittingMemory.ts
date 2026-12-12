import { features,type Requirements } from './requirements.ts';
import type { Item } from './parse.ts';
import { dialNumber } from './billing.ts';
import type { Customer, Order } from './db.ts';
import { repeatFit } from './history.ts';
import { closeNames, matchNames, nameKey } from './translit.ts';
import type { Draft } from './draft.ts';

type ContactKey = Pick<Draft, 'customerId'|'customerName'|'phone'|'address'|'homeName'>;
export function resolveFittingCustomer(customers:Customer[], contact:ContactKey): {customer?:Customer; choose:boolean; candidates?:Customer[]} {
  if (contact.customerId) {
    const customer=customers.find(c=>c.id===contact.customerId);
    return {customer,choose:!customer};
  }
  const phone=dialNumber(contact.phone);
  const name=nameKey(contact.customerName ?? '');
  if (!phone && !name) return {choose:false};
  let matches=customers.filter(c=>name ? c.key===name : !!phone && dialNumber(c.phone)===phone);
  if (phone) {
    const numbered=customers.filter(c=>dialNumber(c.phone)===phone);
    if (numbered.length) matches=name ? numbered.filter(c=>c.key===name) : numbered;
    if (numbered.length && !matches.length) return {choose:true,candidates:[]};
    matches=matches.filter(c=>!c.phone || dialNumber(c.phone)===phone);
  }
  if (matches.length>1 && contact.address) matches=matches.filter(c=>c.address?.trim().toLowerCase()===contact.address!.trim().toLowerCase());
  if (matches.length>1 && contact.homeName) matches=matches.filter(c=>nameKey(c.homeName ?? '')===nameKey(contact.homeName!));
  if (matches.length===1) return {customer:matches[0],choose:false};
  const named=!matches.length && !phone && name ? matchNames(contact.customerName!,customers).filter(m=>m.score>=0.85).map(m=>m.item) : [];
  // "गुड्डी की मम्मी" is what the shop calls Babita Devi: the nickname saved on her record is a candidate to confirm, never a silent link.
  const nicknamed=!matches.length && !named.length && !phone && name ? customers.filter(c=>c.homeName && closeNames(c.homeName,contact.customerName!)) : [];
  const candidates=matches.length ? matches : named.length ? named : nicknamed;
  return {choose:!!candidates.length,candidates};
}

/** Only history belonging to the resolved customer and the requested garment is eligible. */
export function rememberedFits(customerId:number, orders:Order[]) {
  const mine=orders.filter(o=>o.customerId===customerId);
  const garments=new Set(mine.flatMap(o=>o.items.map(i=>i.garment)));
  const fits:Record<string,NonNullable<ReturnType<typeof repeatFit>>>={};
  for (const garment of garments) {
    const fit=repeatFit(mine,garment);
    if (fit) fits[garment ?? '-']=fit;
  }
  return fits;
}

export interface SavedFit {garment:string;order?:number;group:number;piece?:number;at:number;title?:string;measurements:Item['measurements'];confirmed:boolean}
export function savedFits(customerId:number,orders:Order[]):SavedFit[] {
  const result:SavedFit[]=[];
  for (const order of orders.filter(o=>o.customerId===customerId).sort((a,b)=>b.updatedAt-a.updatedAt || (b.id??0)-(a.id??0))) {
    order.items.forEach((item,index)=>{
      if (!item.garment) return;
      const base={garment:item.garment,order:order.id,group:index+1,at:order.updatedAt,title:item.catalogueTitle};
      const mark=order.fitted?.find(f=>f.item===index);
      const confirmed=!!mark && !order.changes?.some(c=>c.item===index && c.piece===undefined && c.at>mark.at);
      if (Object.keys(item.measurements).length) result.push({...base,confirmed,measurements:{...item.measurements}});
      for (const [slot,overrides] of Object.entries(item.pieceMeasurements??{})) {
        if (+slot>=1 && +slot<=(item.quantity??1) && Object.keys(overrides).length) result.push({...base,piece:+slot,confirmed:false,measurements:{...item.measurements,...overrides}});
      }
    });
  }
  return result;
}
/** The same numbers saved on two orders are one fit to the tailor choosing between them: keep the newest (savedFits is newest first). */
export function distinctFits(fits:SavedFit[]):SavedFit[] {
  const seen=new Set<string>();
  return fits.filter(f=>{
    const key=JSON.stringify([f.garment,Object.entries(f.measurements).sort(([a],[b])=>a.localeCompare(b))]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
/** The newest whole-garment fit of this garment for a returning customer: what Naap offers back ("यही लगाएँ?"). */
export function lastFit(customerId:number,orders:Order[],garment?:string):SavedFit|undefined {
  return garment ? savedFits(customerId,orders).find(f=>f.garment===garment && f.piece===undefined) : undefined;
}
export interface DesignPreference {garment:string;choices:Requirements;at:number;orderUid:string}
export function reusableChoices(item:Item):Requirements|undefined {
  const entries=features.flatMap(key=>item.requirements?.[key] ? [[key,item.requirements[key]]] : []);
  return entries.length && item.garment ? Object.fromEntries(entries) : undefined;
}
