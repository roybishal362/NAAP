import { it } from 'node:test';
import assert from 'node:assert/strict';
import { fittingPhrase } from './dictation.ts';
import { parse } from './parse.ts';
import { Utterances, wave } from './utterances.ts';
import { bookedOn, eventsOn, priority, reminderFile } from './schedule.ts';
import type { Order } from './db.ts';

it('carries a field across a pause and applies a later explicit Hindi or English correction',()=>{
  const pending = fittingPhrase('छाती',{item:0},false).next!;
  assert.equal(pending.awaiting,true);
  assert.equal(fittingPhrase('३२ इंच',{item:0,...pending},false).result.items[0].measurements.chest,32);
  for (const phrase of ["No, it's 27", 'नहीं सत्ताईस']) {
    assert.equal(fittingPhrase(phrase,{item:0,field:'chest'},true).result.items[0].measurements.chest,27);
  }
  assert.equal(fittingPhrase('Waste 25 inches',{item:0},true).result.items[0].measurements.waist,25);
  assert.deepEqual(fittingPhrase('waist 25, no 27',{item:0},false).result.items[0].measurements,{waist:27});
  assert.deepEqual(fittingPhrase('35',{item:0,field:'chest'},true).result.items[0].measurements,{});
});
it('captures natural field introductions and waits for a value across speech boundaries',()=>{
  const read = (text:string) => fittingPhrase(text,{item:0},false);
  assert.deepEqual(read('छाती का नाप बत्तीस इंच है').result.items[0].measurements,{chest:32});
  assert.deepEqual(read('कमर का नाप 32 है और कंधा 14').result.items[0].measurements,{waist:32,shoulder:14});
  assert.deepEqual(read('chest ka measurement 35 kamar ka naap 28').result.items[0].measurements,{chest:35,waist:28});
  for (const phrase of ['the chest is','छाती का नाप है']) {
    const next=read(phrase).next!;
    assert.deepEqual(next,{field:'chest',awaiting:true});
    assert.equal(fittingPhrase('thirty five inches',{item:0,...next},false).result.items[0].measurements.chest,35);
  }
  assert.equal(read('32 inches').unassignedValue,32);
  assert.equal(read('32 or 34').unassignedValue,undefined);
  assert.equal(read('Priya ka naap').result.lookupName,'Priya');
});
it('keeps revisions attached to their field while dictation continues',()=>{
  const read=(text:string)=>fittingPhrase(text,{item:0},true);
  assert.deepEqual(read('छाती बत्तीस नहीं चौंतीस कमर अट्ठाईस').result.items[0].measurements,{chest:34,waist:28});
  assert.deepEqual(read('chest 32 waist 28 no 27 shoulder 14').result.items[0].measurements,{chest:32,waist:27,shoulder:14});
  assert.deepEqual(read('chest 32 no 33 actually 34').result.items[0].measurements,{chest:34});
  assert.deepEqual(read('chest 32 price 400 no 500').result.items[0].measurements,{chest:32});
  assert.equal(read('chest 32 inches or 34').result.items[0].measurements.chest,undefined);
  assert.equal(read('blouse chest 32 then kurti').next,undefined);
  assert.equal(read('chest 34 upper chest 32').next?.field,'upper_chest');
  assert.equal(read('chest 32 waist 28 chest 34').next?.field,'chest');
});
it('asks for clarification when a speaker offers two possible values',()=>{
  const {result} = fittingPhrase('chest 32 or 34',{item:0},true);
  assert.equal(result.items[0].measurements.chest,undefined);
  assert.ok(result.warnings.includes('unassigned-number'));
  assert.equal(fittingPhrase('we are going tomorrow',{item:0},true).result.delivery,undefined);
});
it('parses Hindi recognizer output with fractions, spoken revisions and sleeve length',()=>{
  const read=(x:string)=>fittingPhrase(x,{item:0},false).result.items[0];
  assert.equal(read('ब्लाउज की छाती साढ़े छत्तीस इंच है').measurements.chest,36.5);
  assert.equal(read('कमर पहले पच्चीस थी नहीं अब सत्ताईस इंच कर दो').measurements.waist,27);
  assert.deepEqual(read('कंधा चौदह इंच और बाजू की लम्बाई ग्यारह इँच रखना').measurements,{shoulder:14,sleeve_length:11});
  assert.equal(read('ब्लाउज में अस्तर चाहिए और लैस नहीं चाइए').requirements?.lace,'no');
});
it('keeps mixed-language spoken tens and written fractions exact',()=>{
  const measure=(text:string)=>fittingPhrase(text,{item:0},false).result.items[0].measurements.chest;
  for (const phrase of ['chest thirty-two and a half','चेस्ट थर्टी टू और आधा','chest 32½','छाती ३२ १/२']) assert.equal(measure(phrase),32.5);
});
it('finds speech boundaries when a steady fan is running before the mic opens',()=>{
  const chunks:Float32Array[][]=[];
  const gate=new Utterances(frames=>chunks.push(frames));
  const fan=new Float32Array(640).fill(.012);
  for (let i=0;i<120;i++) gate.push(fan);
  chunks.length=0;
  for (let i=0;i<22;i++) gate.push(new Float32Array(640).fill(i%2?.09:.04));
  for (let i=0;i<50;i++) gate.push(fan);
  assert.equal(chunks.length,1);
  assert.equal(gate.hearing,false);
});
it('background chatter cannot rename a customer or confirm a bill',()=>{
  for (const phrase of ['the phone rang','we need tea','yes tell her'])
    assert.equal(fittingPhrase(phrase,{item:0},true).result.name,undefined);
  assert.notEqual(fittingPhrase('yes tell her',{item:0},true).result.intent,'confirm');
  assert.equal(fittingPhrase('हाँ ठीक है',{item:0},true).result.intent,'confirm');
  assert.equal(fittingPhrase('नाप दोहराओ',{item:0,field:'waist'},true).repeatLast,true);
  assert.equal(fittingPhrase('done',{item:0},true).result.intent,'finish');
});
it('keeps lining, lace, blouse cups and sleeve cuffs independent and preserves undecided requests',()=>{
  for (const text of ['astar chahiye lace nahi chahiye breast cuffs chahiye sleeve cuffs nahi',
    'अस्तर चाहिए लेस नहीं चाहिए ब्रेस्ट कफ चाहिए बाजू के कफ नहीं']) {
    assert.deepEqual(parse(text).items[0].requirements,{lining:'yes',lace:'no',cups:'yes',cuffs:'no'});
  }
  const undecided=parse('astar chahiye ki nahi').items[0].requirements!;
  assert.equal(undecided.lining,undefined); assert.match(undecided.instructions!,/ki nahi/);
});
it('keeps a five-minute fitting alive through silence, emits phrases in order and flushes the last word on stop',()=>{
  const utterances:Float32Array[][]=[];
  const gate = new Utterances(frames => utterances.push(frames));
  const noise = new Float32Array(640).fill(0.0008);
  const speech = new Float32Array(640).fill(0.05);
  for (let i=0;i<7900;i++) gate.push(i%1750 >= 50 && i%1750 < 70 ? speech : noise);
  for (let i=0;i<8;i++) gate.push(speech);
  gate.flush();
  assert.equal(utterances.length,6);
  for (const frames of utterances) {
    assert.ok(frames.length<50);
    const wav = new DataView(wave(frames,16000)); assert.equal(wav.getUint32(24,true),16000);
    assert.equal(wav.getUint32(40,true),frames.length*1280);
  }
});
it('indexes booking and delivery separately, keeps delivered history, and exports a day-before reminder',()=>{
  const order:Order={id:1,customerId:2,customerName:'Tara',createdAt:new Date(2026,11,2,10).getTime(),updatedAt:0,items:[],delivery:'2026-12-07',status:'cutting'};
  const today=new Date(2026,11,2);
  assert.equal(bookedOn(order),'2026-12-02');
  assert.equal(eventsOn([order],'2026-12-02')[0].booked,true);
  assert.equal(eventsOn([order],'2026-12-07')[0].due,true);
  assert.equal(priority(order,today),'planned');
  assert.equal(priority({...order,rush:true},today),'rush');
  assert.match(reminderFile(order,'en')!,/DTSTART;VALUE=DATE:20261207/);
  assert.match(reminderFile(order,'en')!,/TRIGGER:-P1D/);
  const delivered={...order,status:'delivered' as const};
  assert.equal(eventsOn([delivered],'2026-12-07').length,1);
  assert.equal(priority(delivered,new Date(2027,1,1)),'complete');
});
