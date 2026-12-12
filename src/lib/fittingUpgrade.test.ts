import { Conversation } from './conversation.ts';
import { originalMeasurements, withLog } from './history.ts';
import { emptyDraft } from './draft.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { specialistJobs } from './fittingRouter.ts';
import { resolveFittingCustomer, rememberedFits } from './fittingMemory.ts';
import { garmentTarget, chosenPosition, groupInstruction } from './garmentTarget.ts';
import { photoCount, piecePhotos, validPhotoLinks } from './piecePhotos.ts';
import { fittingPhrase } from './dictation.ts';
import { fittingRecordLines } from './fittingRecord.ts';
import { screenSpeech } from './translit.ts';
import { applyWork, hearWork } from './workTurn.ts';
import { nameKey } from './translit.ts';
import { selectQuestion } from './fittingQuestions.ts';
import type { Order, Customer } from './db.ts';
import type { Item } from './parse.ts';

const silk='a'.repeat(64),lace='b'.repeat(64);
const groups:Item[]=[
  {groupId:'group-blouse-a',garment:'blouse',quantity:3,measurements:{chest:34},piecePhotos:[{id:silk,kind:'fabric',label:'Blue silk'}]},
  {groupId:'group-blouse-b',garment:'blouse',measurements:{chest:36},piecePhotos:[{id:lace,kind:'lace',label:'Blue lace'}]},
];
const customer=(id:number,name:string,phone:string):Customer=>({id,name,key:nameKey(name),phone,createdAt:1});
const meena=customer(1,'Meena','9000000001'), other=customer(2,'Meena','9000000002');
test('specialists receive just their clauses and can share a mixed clause',()=>{
  const jobs=specialistJobs(['Chest 34.','My train is late.','Shipping 75.','Add lace.']);
  assert.deepEqual(jobs.map(j=>[j.role,j.text]),[['measurements','Chest 34.'],['billing','Shipping 75.'],['design','Add lace.']]);
  assert.deepEqual(specialistJobs(['Chest 34 and shipping 75']).map(j=>j.role),['measurements','billing']);
});
test('resolve identity without disclosing another person’s measurements',()=>{
  assert.equal(resolveFittingCustomer([meena,other],{customerName:'Meena'}).choose,true);
  assert.equal(resolveFittingCustomer([meena,other],{customerName:'Meena',phone:other.phone}).customer,other);
  assert.equal(resolveFittingCustomer([meena,other],{customerId:8}).choose,true);
  const past=(id:number,value:number,at:number,good=false):Order=>({customerId:id,customerName:'Meena',uid:'order-'+at,items:[{garment:'blouse',measurements:{chest:value}}],status:'new',createdAt:at,updatedAt:at,...(good && {fitted:[{at,item:0}]})});
  const fits=rememberedFits(1,[past(1,34,10,true),past(1,39,15),past(2,28,20,true)]);
  assert.equal(fits.blouse.measurements.chest,34);assert.equal(fits.blouse.kind,'fitted');assert.equal(fits.kurta,undefined);
});
test('fitting introduction in Hindi and Hinglish and a third-party mention',()=>{
  for(const text of ['Chalo Meena ji ka naap lete hain','चलो मीना जी का नाप लेते हैं']){
    const result=fittingPhrase(text,{item:0},false).result;
    assert.ok(result.name==='Meena' || result.name==='मीना',JSON.stringify(result));
  }
  assert.equal(fittingPhrase('Meena suggested the lace',{item:0},false).result.name,undefined);
  assert.equal(fittingPhrase('save order',{item:0},true).result.intent,'confirm');
});
test('natural spoken identities preserve the original name and route same-breath measurements',()=>{
  for(const [words,name] of [
    ['Suraj ji ka maap le rahe hain','Suraj'],['आज हम सूरज जी का माप ले रहे हैं।','सूरज'],
    ['Aaj hum Asha Devi ji ka naap le rahe hain, chest 38','Asha Devi'],
    ['अब मीना जी का नाप ले रहे हैं, छाती 38','मीना'],["We're taking Suraj's measurements, chest 38",'Suraj']
  ]) {
    const result=fittingPhrase(words,{item:0},false).result;
    assert.equal(result.name,name,words);
    if(words.includes('38')) assert.equal(result.items[0].measurements.chest,38);
  }
  assert.equal(fittingPhrase('Nahing, kamar ikhtis.',{item:0},true).result.items[0].measurements.waist,31);
  assert.equal(fittingPhrase('ikhtis',{item:0},true).result.items[0].measurements.waist,undefined);
  const conv=new Conversation('en'), d=emptyDraft();
  const first=conv.hear('Suraj ji',d,'listening');
  assert.equal(first.proposal?.result.name,'Suraj');
  assert.equal(conv.hear('ka maap le rahe hain',d,'listening').draft.customerName,'Suraj');
  const split=new Conversation('en');
  split.hear('सूरज जी का',d,'listening');
  assert.equal(split.hear('माप ले रहे हैं',d,'listening').draft.customerName,'सूरज');
  const finish=new Conversation('en');finish.nameOpen=true;
  const extended=finish.hear('Suraj ji ka maap le rahe hain chest 38',d,'listening').draft;
  assert.equal(extended.customerName,'Suraj');assert.equal(extended.items[0].measurements.chest,38);
  const existing={...d,customerName:'Asha'};
  assert.deepEqual(conv.hear('Suraj ji ka maap le rahe hain chest 38',existing,'listening').draft,existing);
  assert.equal(conv.hearUncertain('सूरज जी का माप ले रहे हैं',d).proposal?.result.name,'सूरज');
  assert.equal(screenSpeech('सूरज जी का माप · chest 38','en'),'suraj ji ka map · chest 38');
  assert.equal(fittingPhrase('क्या हम सूरज जी का माप ले रहे हैं?',{item:0},false).result.name,undefined);
});
test('garment addresses never become quantities and a piece-specific fit survives subsequent group edits',()=>{
  const items=structuredClone(groups);items[0].piecePhotos![0].label='Purple silk';
  assert.deepEqual(garmentTarget('Purple wale ki kamar 32',items,1).groups,[0]);
  assert.deepEqual(garmentTarget('परपल वाले की कमर 32',items,1).groups,[0]);
  assert.deepEqual(garmentTarget('unknown wale ki kamar 32',items,1).groups,[]);
  const words='Group one, piece two, chest thirty-seven';
  const target=garmentTarget(words,items,1);
  assert.equal(target.piece,2);assert.deepEqual(target.groups,[0]);
  const result=hearWork(groupInstruction(words),1)!.result;
  assert.equal(result.items[0].quantity,undefined);
  let next=applyWork({items},1,[{...result,workGroupId:items[0].groupId,workPiece:target.piece}]);
  assert.equal(next.items[0].quantity,3);assert.equal(next.items[0].measurements.chest,34);
  assert.deepEqual(next.items[0].pieceMeasurements,{2:{chest:37}});
  assert.deepEqual(next.items[1],items[1]);
  const log=withLog({...emptyDraft(),items},{...emptyDraft(),items:next.items},'voice',undefined,20);
  assert.equal(log.changes?.find(c=>c.field==='chest')?.piece,2);
  assert.equal(originalMeasurements({...log,status:'new',createdAt:10,updatedAt:20},0).chest,34);
  next=applyWork(next,0,[{...result,items:[{measurements:{waist:30},quantity:1}]}]);
  assert.equal(next.items[0].quantity,3);
  for(const phrase of ['group 1 piece 4 chest 40','group 1 piece -2 chest 40','group 1 chest 30 group 2 chest 35'])
    assert.deepEqual(garmentTarget(phrase,items,1).groups,[],phrase);
  const detail={...items[0],piecePhotos:[{...items[0].piecePhotos![0],piece:2}]};
  assert.equal(garmentTarget('purple wale ki kamar 32',[detail],0).piece,2);
});
test('two blue garments require a choice and a late result cannot write to a disappeared group',()=>{
  assert.deepEqual(garmentTarget('blue blouse waist 31',groups,0).groups,[0,1]);
  assert.deepEqual(garmentTarget('second blouse waist 31',groups,0).groups,[1]);
  assert.deepEqual(garmentTarget('green blouse waist 31',groups,0).groups,[]);
  assert.equal(garmentTarget('piece 2 chest 37',groups,0).pieceOnly,true);
  assert.equal(chosenPosition('दूसरा'),2);
  const turn={intent:'order' as const,items:[{measurements:{waist:31.5}}],workGroupId:groups[1].groupId,warnings:[],removals:[]};
  const result=applyWork({items:groups},0,[turn]);
  assert.equal(result.items[1].measurements.waist,31.5);assert.equal(result.items[0].measurements.waist,undefined);
  assert.deepEqual(applyWork({items:[groups[0]]},0,[turn]).items,[groups[0]]);
});
test('legacy cloth, piece limits, duplicate links and reviewed summaries',()=>{
  assert.equal(piecePhotos({measurements:{},clothPhotoId:silk})[0].id,silk);
  assert.equal(photoCount([...groups,groups[0]]),2);
  assert.equal(validPhotoLinks([{id:silk,kind:'fabric',piece:2}],1),false);
  assert.equal(validPhotoLinks([{id:silk,kind:'lace'},{id:silk,kind:'trim'}],3),false);
  const lines=fittingRecordLines({active:0,items:groups,price:500,advance:0,changes:[{at:1,source:'voice',item:0,field:'chest',heard:'private aside'}]},'en');
  assert.match(lines.join(' '),/Chest 34/);assert.match(lines.join(' '),/Advance ₹0/);assert.doesNotMatch(lines.join(' '),/private aside/);
});
test('the verifier only returns questions in the authorized set',async()=>{
  const previous=globalThis.fetch;
  try {globalThis.fetch=async()=>Response.json({choice:'save'});assert.equal(await selectQuestion('shipping and lace',['billing','design'],new AbortController().signal),'billing');}
  finally {globalThis.fetch=previous;}
});

test('a bare honorific asks for the customer before assigning the name',()=>{
  const convo=new Conversation('en'),draft=emptyDraft();
  const offered=convo.hear('Meena ji',draft,'listening',false,true);
  assert.equal(offered.draft.customerName,undefined);
  assert.match(convo.prompt(draft) ?? '',/Is this fitting for Meena/);
  const accepted=convo.hear('yes',draft,'listening',false,true);
  assert.equal(accepted.draft.customerName,'Meena');
});
test('moving garment groups preserves each measurement change on its own garment',()=>{
  const before={items:groups,changes:[{at:4,source:'voice' as const,item:1,field:'chest' as const,to:36}]};
  const moved=withLog(before,{...before,items:[groups[1],groups[0]]},'tap');
  assert.deepEqual(moved.changes,[{...before.changes[0],item:0}]);
});
