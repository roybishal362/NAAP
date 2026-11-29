import { it } from 'node:test';
import assert from 'node:assert/strict';
import { parse } from './parse.ts';
import { applyParse, emptyDraft, hasContent } from './draft.ts';
import { addDesign, type Design } from './catalogue.ts';
import { billTotals } from './billing.ts';
import { readback, receiptText } from './format.ts';

it('copies catalogue pricing into an existing order and keeps the fitting and deposit', () => {
  const design: Design = { title:'Boat neck',garment:'blouse',description:'Cotton bodice',kind:'portfolio',price:500,materials:[{ name:'Lining',quantity:2,unit:'m',rate:75 }],updatedAt:1 };
  const prior = { ...emptyDraft(),customerName:'Rina',advance:100,price:50,items:[{garment:'blouse',measurements:{chest:36}}] };
  const order = addDesign(prior,design);
  design.materials[0].rate = 80;
  assert.equal(order.items.length,1);
  assert.equal(order.items[0].measurements.chest,36);
  assert.equal(order.items[0].catalogueTitle,'Boat neck');
  assert.equal(billTotals(order).balance,600);
  assert.equal(prior.price,50);
  const second = addDesign(order,design);
  const edited = applyParse(second,parse('blouse short sleeves')).draft;
  assert.equal(edited.items[1].requirements?.sleeve,'short');
  assert.equal(edited.items[0].requirements,undefined);
});

it('tracks the spoken requirements for each garment and changes them on correction', () => {
  const base = applyParse(emptyDraft(),parse('Priya blouse hath chota hona chaiye gala deep hona chaiye with cups, kurti without cuffs')).draft;
  assert.deepEqual(base.items[0].requirements,{sleeve:'short',neckline:'deep',cups:'yes'});
  assert.deepEqual(base.items[1].requirements,{cuffs:'no'});
  const revised = applyParse(base,parse('blouse कप नहीं चाहिए')).draft;
  assert.equal(revised.items[0].requirements?.cups,'no');
  assert.equal(revised.customerName,'Priya');
  const note = applyParse(revised,parse('instruction: Leave extra fabric at the side seam')).draft;
  assert.match(receiptText(note,'Studio','1'),/Leave extra fabric/);
  assert.match(readback(note,'hi'),/बिना कप/);
  assert.ok(hasContent(applyParse(emptyDraft(),parse('gala deep')).draft));
});

it('keeps questions and ambiguous terms as instructions and preserves numeric measurements', () => {
  for (const text of ['cups chaiye ki nhi','breast cuffs chaiye ki nhi','not short sleeves','no deep neck']) {
    const r = parse(text);
    assert.equal(r.intent,'order');
    assert.equal(r.name,undefined);
    assert.equal(r.items[0].requirements?.instructions,text);
    assert.ok(!r.items[0].requirements?.cups);
  }
  assert.deepEqual(parse('three quarter sleeves chest 36').items[0],{measurements:{chest:36},requirements:{sleeve:'threeQuarter'}});
  assert.equal(parse('mujhe gala deep hona chahiye').name,undefined);
  assert.equal(parse('I want a blouse with cups').name,undefined);
  assert.deepEqual(parse('short sleeves no cups').items[0].requirements,{sleeve:'short',cups:'no'});
});
