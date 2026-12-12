import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupCatalogueClauses, readBatchPlan, applyBatches, SpokenGroups } from './batchPlan.ts';
import { applyDesignToItem } from './catalogue.ts';
import { cataloguePhotos } from './cataloguePhotos.ts';
import { catalogueTemplates } from './designTemplates.ts';
import { emptyDraft } from './draft.ts';
import { GARMENTS } from './vocab.ts';
import { applyWork, conversationPhrases, hearWork, isReadbackEcho, workReadback } from './workTurn.ts';
import { monthGrid } from './orderCalendar.ts';
import { validatedReview } from './reviewWork.ts';
import { featuresFor } from './requirements.ts';

test('three catalogue groups reuse the fit without duplicating private cloth or the order quote', () => {
  const reading=readBatchPlan('7 blouses, three BL-01, three BL-02, one BL-03');
  assert.ok(reading && 'plan' in reading);
  const original={...emptyDraft(), price:1500, items:[{garment:'blouse',measurements:{chest:34},clothPhotoId:'a'.repeat(64)}]};
  const next=applyBatches(original,reading.plan,'en');
  assert.deepEqual(next.items.map(i=>i.quantity),[3,3,1]);
  assert.deepEqual(next.items.map(i=>i.measurements.chest),[34,34,34]);
  assert.equal(next.items[0].clothPhotoId,original.items[0].clothPhotoId);
  assert.equal(next.items[1].clothPhotoId,undefined);
  assert.equal(next.price,1500);
  next.items[1].measurements.chest=36;
  assert.equal(original.items[0].measurements.chest,34);
  assert.equal(next.items[0].measurements.chest,34);
  assert.deepEqual(readBatchPlan('8 blouses, 3 BL-01, 3 BL-02, 1 BL-03'),{invalid:true});
  assert.deepEqual(readBatchPlan('3 BL-01 or 3 BL-02?'),{invalid:true});
});
test('the microphone can split a catalogue request between codes without changing its announced total', () => {
  const speech = new SpokenGroups();
  const first='7. Blouses. 3BL01, 3BL02.';
  assert.deepEqual(speech.read(first,0,0),{remaining:1});
  assert.deepEqual(speech.read('and 1BL03.',0,1000),readBatchPlan('7 blouses, 3 BL-01, 3 BL-02, 1 BL-03'));
  speech.read(first,0,2000);
  assert.equal(speech.read('Shipping eighty.',0,2500),undefined);
  assert.deepEqual(speech.read('1BL03.',0,3000),readBatchPlan('1 BL-03'));
  speech.read(first,0,5000);
  assert.deepEqual(speech.read('1BL03.',1,5100),readBatchPlan('1 BL-03'));
  const mixed=groupCatalogueClauses(conversationPhrases('Chest 34. 7. Blouses. 3BL01, 3BL02. And 1BL03. Shipping 75.'));
  assert.deepEqual(mixed,['Chest 34.','7. Blouses. 3BL01, 3BL02. And 1BL03.','Shipping 75.']);
  const turns=mixed.map(s=>hearWork(s,0)?.result);
  assert.ok(turns.every(Boolean));
  const fitted=applyWork({items:[{garment:'blouse',measurements:{}}]},0,turns.filter(r=>r!==undefined));
  assert.deepEqual(fitted.items.map(i=>[i.quantity,i.measurements.chest]),[[3,34],[3,34],[1,34]]);
  assert.equal(fitted.shipping,75);
});
test('the design library has distinct codes, relevant fields and a credited photograph for each supported garment', () => {
  const designs=catalogueTemplates('en');
  assert.equal(new Set(designs.map(d=>d.code)).size,designs.length);
  for (const g of GARMENTS) {
    assert.ok(designs.some(d=>d.garment===g.key));
    assert.ok(cataloguePhotos[g.key].source.startsWith('https://'));
  }
  for (const design of designs) for (const key of Object.keys(design.requirements ?? {})) assert.ok(featuresFor(design.garment).some(k=>k===key));
  const first=applyDesignToItem({measurements:{},requirements:{lining:'no'}},designs[0]);
  const second=applyDesignToItem(first,designs[1]);
  assert.equal(second.requirements?.bodiceCut,undefined);
  assert.equal(second.requirements?.lining,'no');
});
test('shipping, deposits and unit rates stay distinct, and a question never becomes a design choice', () => {
  const value={...emptyDraft(),items:[{garment:'blouse',measurements:{chest:34}}]};
  const turns=['Stitching 1500','Shipping 75','No advance','material cotton 2 meters at 80'].map(s=>hearWork(s,0)?.result);
  assert.ok(turns.every(Boolean));
  const next=applyWork(value,0,turns.filter(t=>t!==undefined));
  assert.deepEqual([next.price,next.shipping,next.advance],[1500,75,0]);
  assert.deepEqual(next.materials,[{name:'cotton',quantity:2,unit:'m',rate:80}]);
  assert.equal(hearWork('Should we use full sleeves?',0)?.question,true);
  assert.equal(hearWork('Stitching 500 per blouse',0),undefined);
  assert.equal(hearWork('Stitching -50',0),undefined);
  assert.equal(hearWork('Stitching minus 50',0),undefined);
  assert.equal(next.items[0].measurements.chest,34);
});
test('cloud reviewers must quote evidence, retain negative wording, and decline a conflicting price or measurement', () => {
  const phrase='Keep the seam inside. Shipping 75. Chest 34.';
  const rows=[{role:'design',quote:'Keep the seam inside'}, {role:'billing',quote:'Shipping 75',valueWords:'75',field:'shipping'},
    {role:'measurements',quote:'Chest 34',field:'chest',fieldWords:'Chest',valueWords:'34'}];
  const result=validatedReview(phrase,rows);
  assert.deepEqual(result?.items[0],{measurements:{chest:34},design:'Keep the seam inside'});
  assert.equal(result?.shipping,75);
  assert.equal(validatedReview('What if we use cotton?',rows),undefined);
  assert.equal(validatedReview(phrase,[{...rows[1],valueWords:'500'}]),undefined);
  assert.equal(validatedReview('Shipping 55. Shipping 75.',[rows[1],{...rows[1],quote:'Shipping 55',valueWords:'55'}]),undefined);
  assert.equal(validatedReview('Shipping 750',[{...rows[1],quote:'Shipping 750',valueWords:'75'}]),undefined);
  assert.equal(validatedReview('Do not add lace',[{role:'design',quote:'add lace'}]),undefined);
  assert.equal(validatedReview('Chest 34',[{role:'billing',quote:'Chest 34',field:'advance',valueWords:'34'}]),undefined);
  assert.equal(validatedReview('Delivery charge 90',[{role:'billing',quote:'Delivery charge 90',field:'price',valueWords:'90'}]),undefined);
});
test('a billing read-back speaks the actual amounts, fits the voice service and distinguishes its own words from a reply',()=>{
  const prompt=workReadback(['Stitching ₹1,500','Shipping ₹75','Advance ₹0'],'en');
  assert.deepEqual(prompt,['Stitching 1500 rupees','Shipping 75 rupees, Advance 0 rupees','Add these details?']);
  assert.equal(isReadbackEcho('shipping seventy five', 'Shipping seventy five. Advance zero.'),true);
  assert.equal(isReadbackEcho('No. Shipping 95.',prompt.join(' ')),false);
  assert.equal(isReadbackEcho('Yes.',prompt.join(' ')),false);
  assert.deepEqual(workReadback(['शिपिंग ₹75'],'hi'),['शिपिंग 75 रुपये','लिख दूँ?']);
  assert.ok(workReadback(['lining '.repeat(100),'a'.repeat(420)],'en').every(part=>part.length<=400));
});
test('leap years and Monday-first boundaries give exact, selectable booking days', () => {
  const grid=monthGrid(new Date(2024,1,1,12));
  assert.equal(grid.filter(Boolean).length,29);
  assert.equal(grid[3],'2024-02-01');
  assert.equal(grid[31],'2024-02-29');
});
