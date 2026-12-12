import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stitchingQuote, unbasedStitching } from './stitchingQuote.ts';
import { fittingIntroduction, fittingPhrase } from './dictation.ts';
import { savedFits } from './fittingMemory.ts';
import { garmentTarget } from './garmentTarget.ts';
import { specialistJobs } from './fittingRouter.ts';
import { fitClarification } from './fittingQuestions.ts';
import { keepUnsaved } from './unsaved.ts';
import { fittingRecordLines } from './fittingRecord.ts';
import { validatedReview } from './reviewWork.ts';
import type { Order } from './db.ts';

const read=(s:string)=>fittingPhrase(s,{item:0},false).result;
for (const [words,name,garment] of [
  ['Chalo Meena ji ka blouse naap lete hain','Meena','blouse'],
  ['अब सूरज जी का कुर्ता का माप ले रहे हैं','सूरज','कुर्ता'],
]) test(words,()=>assert.deepEqual(fittingIntroduction(words),{name,tail:garment}));
for (const [words,measurements] of [
  ['Length 40 inches, shoulder 38.1 centimetres',{length:40,shoulder:15}],
  ['shoulder 38.1cm length 40 inches',{length:40,shoulder:15}],
  ['shoulder 40 cm no 38.1 cm waist 32',{shoulder:15,waist:32}],
  ['chest 40 inches advance 40 rupees',{chest:40}],
] as const) test(words,()=>assert.deepEqual(read(words).items[0].measurements,measurements));
test('front and back neck instructions have separate destinations',()=>{
  assert.deepEqual(read('Aage U, peeche V, lace mat lagana').items[0].requirements,{neckShape:'u',backStyle:'v',lace:'no'});
  assert.ok(fitClarification('thoda short chahiye','en')?.includes('sleeves'));
  assert.ok(fitClarification('यू','hi')?.includes('पीछे'));
});
const blouses=[{garment:'blouse',quantity:7,measurements:{}}];
for (const words of ['Har blouse ki silai 500 rupaye','Stitching 500 per item','हर ब्लाउज की सिलाई पांच सौ रुपये'])
  test(words,()=>assert.deepEqual(stitchingQuote(words,blouses),{count:7,rate:500,total:3500}));
test('never extrapolate a conditional price, a mixed charge or one garment rate to another garment',()=>{
  for (const text of ['If stitching 500 per item','stitching 500 or 600 per item','shipping 500 each','stitching 500 per item discount 10','stitching 500 per item except red']){
    assert.ok(!stitchingQuote(text,blouses) || stitchingQuote(text,blouses)==='clarify',text);
  }
  assert.equal(stitchingQuote('har blouse ki silai 500',[...blouses,{garment:'kurti',quantity:1,measurements:{}}]),'clarify');
  assert.equal(unbasedStitching('silai 500',blouses),500);
  assert.equal(unbasedStitching('total stitching 3500',blouses),undefined);
});
test('scope history to the person and preserve individual piece measurements',()=>{
  const past=(id:number,chest:number):Order=>({id,customerId:id,customerName:'Meena',createdAt:1,updatedAt:2,status:'new',
    items:[{garment:'blouse',quantity:2,measurements:{chest,waist:30},pieceMeasurements:{2:{waist:32}}}]});
  const choices=savedFits(1,[past(1,36),past(2,40)]);
  assert.deepEqual(choices.map(c=>[c.order,c.piece,c.measurements]),[[1,undefined,{chest:36,waist:30}],[1,2,{chest:36,waist:32}]]);
});
test('reject a piece range without choosing its first member',()=>{
  for (const address of ['group 1 piece 2 and 3 chest 36','group 1 piece 2 to 4 chest 36'])
    assert.deepEqual(garmentTarget(address,blouses,0).groups,[]);
});
test('private speech stays out of the instruction, summary and specialist text',()=>{
  for (const raw of ['Add a pocket for my phone, the surprise gift is copper mango',
    'Add a pocket for my phone and my train is late','Instructions: left pocket for my phone, my appointment is at noon']) {
    const item=read(raw).items[0];assert.match(item.requirements?.instructions??'',/pocket/i);
    assert.doesNotMatch(JSON.stringify(item)+JSON.stringify(fittingRecordLines({active:0,items:[item]},'en')),/copper|train|appointment/i);
  }
  assert.deepEqual(specialistJobs(['Chest 36, my train is late','Keep the seam inside my private bag']).map(j=>j.text),['Chest 36']);
  assert.equal(validatedReview('Add lace for my appointment',[{role:'design',quote:'Add lace for my appointment'}]),undefined);
});
test('a filled recovery store reports failure and leaves the previous draft intact',()=>{
  let previous='old';
  const store={getItem:()=>previous,setItem(){throw new Error('quota');},removeItem(){previous='';}};
  assert.equal(keepUnsaved({items:blouses,active:0},1,store),false);
  assert.equal(previous,'old');
});
