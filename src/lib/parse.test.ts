import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parse } from './parse.ts';
import { foldNumbers } from './numbers.ts';

const TODAY = new Date(2026, 10, 29); // Sunday 29 Nov 2026
const P = (s: string) => parse(s, TODAY);
const m = (s: string) => P(s).items[0]?.measurements ?? {};

describe('numbers', () => {
  const v = (s: string) => foldNumbers(s.split(' ')).filter((t) => t.n !== undefined).map((t) => t.n);
  it('fractions', () => {
    assert.deepEqual(v('saade chautees'), [34.5]);
    assert.deepEqual(v('sava 12'), [12.25]);
    assert.deepEqual(v('paune 13'), [12.75]);
    assert.deepEqual(v('साढ़े 34'), [34.5]);
    assert.deepEqual(v('सवा बारह'), [12.25]);
    assert.deepEqual(v('पौने 13'), [12.75]);
    assert.deepEqual(v('34 point 5'), [34.5]);
    assert.deepEqual(v('34 aur aadha'), [34.5]);
    assert.deepEqual(v('14 and a half'), [14.5]);
    assert.deepEqual(v('dedh'), [1.5]);
  });
  it('money words', () => {
    assert.deepEqual(v('do sau'), [200]);
    assert.deepEqual(v('dhai sau'), [250]);
    assert.deepEqual(v('saade teen sau'), [350]);
    assert.deepEqual(v('ek hazaar do sau'), [1200]);
    assert.deepEqual(v('बारह सौ'), [1200]);
    assert.deepEqual(v('1200'), [1200]);
  });
});

describe('order utterances', () => {
  it('the core example (Hinglish, Latin script)', () => {
    const r = P('Priya, blouse, chest saade chautees, waist 28, Friday delivery, 200 advance');
    assert.equal(r.intent, 'order');
    assert.equal(r.name, 'Priya');
    assert.equal(r.items[0].garment, 'blouse');
    assert.deepEqual(r.items[0].measurements, { chest: 34.5, waist: 28 });
    assert.equal(r.delivery, '2026-12-04');
    assert.equal(r.advance, 200);
    assert.equal(r.price, undefined);
  });

  it('same order as Chrome hi-IN returns it (Devanagari)', () => {
    const r = P('प्रिया ब्लाउज छाती साढ़े 34 कमर 28 शुक्रवार डिलीवरी 200 एडवांस');
    assert.equal(r.name, 'प्रिया');
    assert.equal(r.items[0].garment, 'blouse');
    assert.deepEqual(r.items[0].measurements, { chest: 34.5, waist: 28 });
    assert.equal(r.delivery, '2026-12-04');
    assert.equal(r.advance, 200);
  });

  it('full blouse measurements spoken in a stream', () => {
    const r = P('blouse chhati 36 kamar 32 kandha 14 lambai 15 baju 11 baju golai 12 mudda 16 gala aage 7 gala peeche 9');
    assert.deepEqual(r.items[0].measurements, { chest: 36, waist: 32, shoulder: 14, length: 15, sleeve_length: 11, sleeve_round: 12, armhole: 16, neck_front: 7, neck_back: 9 });
    assert.deepEqual(r.warnings, []);
  });

  it('Hindi number words and fractions in Devanagari', () => {
    assert.deepEqual(m('छाती छत्तीस कमर बत्तीस कंधा साढ़े चौदह'), { chest: 36, waist: 32, shoulder: 14.5 });
  });

  it('price, advance and phone', () => {
    const r = P('Sunita kurti chest 38 price 800 advance 300 phone 98260 12345');
    assert.equal(r.name, 'Sunita');
    assert.equal(r.items[0].garment, 'kurti');
    assert.equal(r.price, 800);
    assert.equal(r.advance, 300);
    assert.equal(r.phone, '9826012345');
  });

  it('price said with rupaye, advance before its keyword', () => {
    const r = P('salwar kamar 30 lambai 38 mohri 14, silai saade chaar sau, sau rupaye advance');
    assert.deepEqual(r.items[0].measurements, { waist: 30, length: 38, bottom: 14 });
    assert.equal(r.price, 450);
    assert.equal(r.advance, 100);
  });

  it('two garments in one order', () => {
    const r = P('Meena blouse chest 34 waist 30, petticoat kamar 32 lambai 39');
    assert.equal((r.items).length, 2);
    assert.deepEqual(r.items[0], { garment: 'blouse', measurements: { chest: 34, waist: 30 } });
    assert.deepEqual(r.items[1], { garment: 'petticoat', measurements: { waist: 32, length: 39 } });
  });

  it('delivery by relative day and by date', () => {
    assert.equal(P('kurti parso chahiye').delivery, '2026-12-01');
    assert.equal(P('blouse 5 tareekh tak').delivery, '2026-12-05');
    assert.equal(P('blouse 2 तारीख').delivery, '2026-12-02');
    assert.equal(P('blouse agle hafte').delivery, '2026-12-06');
  });

  it('value before the field word ("28 ki kamar")', () => {
    assert.deepEqual(m('28 ki kamar'), { waist: 28 });
  });

  it('English speaker', () => {
    const r = P('Name Anita Sharma, shirt, chest 40, shoulder 17 and a half, sleeve 24, collar 15');
    assert.equal(r.name, 'Anita Sharma');
    assert.deepEqual(r.items[0].measurements, { chest: 40, shoulder: 17.5, sleeve_length: 24, collar: 15 });
  });

  it('fillers and repeats do not break it', () => {
    assert.deepEqual(m('umm chest matlab 34 nahi nahi chest 35'), { chest: 35 });
  });

  it('flags implausible values instead of dropping them', () => {
    const r = P('chest 340');
    assert.equal(r.items[0].measurements.chest, 340);
    assert.ok((r.warnings).includes('check:chest'));
  });

  it('"do" (give) is not read as a measurement when a real number follows', () => {
    assert.deepEqual(m('kamar likh do 30'), { waist: 30 });
  });

  it('"lining ke saath" does not become 60', () => {
    const r = P('note lining ke saath, back deep');
    assert.equal(r.notes, 'lining ke saath back deep');
    assert.deepEqual(r.items[0].measurements, {});
  });
});

describe('control intents', () => {
  it('confirm / deny / finish', () => {
    assert.equal(P('theek hai').intent, 'confirm');
    assert.equal(P('हाँ सही है').intent, 'confirm');
    assert.equal(P('nahi').intent, 'deny');
    assert.equal(P('ho gaya').intent, 'finish');
    assert.equal(P('बस').intent, 'finish');
  });
  it('correction is an order update, not a confirm', () => {
    const r = P('nahi chest 35 karo');
    assert.equal(r.intent, 'order');
    assert.deepEqual(r.items[0].measurements, { chest: 35 });
  });
  it('lookup', () => {
    assert.equal(P('Priya ka naap').intent, 'lookup');
    assert.equal(P('Priya ka naap').lookupName, 'Priya');
    assert.equal(P('प्रिया का नाप दिखाओ').lookupName, 'प्रिया');
    assert.equal(P('naap dikhao Sunita').lookupName, 'Sunita');
  });
  it('remove a field', () => {
    const r = P('baju golai hatao');
    assert.equal(r.intent, 'remove');
    assert.deepEqual(r.removals, ['sleeve_round']);
  });
});

describe('numbers 61–99', () => {
  it('reads every Hindi number word from 61 to 99, and keeps 50 and 85 apart', () => {
    const said: [string, number][] = [['इकसठ', 61], ['चौंसठ', 64], ['उनहत्तर', 69], ['बहत्तर', 72], ['उन्यासी', 79], ['छियासी', 86], ['पचासी', 85], ['पचास', 50], ['चौरानवे', 94], ['निन्यानवे', 99]];
    for (const [w, n] of said) assert.equal(parse('छाती ' + w).items[0].measurements.chest, n, w);
  });
});

describe('fractions said other ways (stress set, 8 Dec)', () => {
  it('“14 and three quarters” is 14.75', () => assert.equal(m('shoulder 14 and three quarters').shoulder, 14.75));
  it('“14 and a quarter” is still 14.25', () => assert.equal(m('shoulder 14 and a quarter').shoulder, 14.25));
  it('“चौंतीस साढ़े” (fraction after the number) is 34.5', () => assert.equal(m('छाती चौंतीस साढ़े').chest, 34.5));
  it('“सवा सौ” is 125 and “पौने दो सौ” is 175', () => {
    assert.equal(P('सिलाई सवा सौ').price, 125);
    assert.equal(P('सिलाई पौने दो सौ').price, 175);
    assert.equal(P('सिलाई डेढ़ सौ').price, 150);
  });
});

describe('dates with a month name', () => {
  it('“15 दिसंबर को डिलीवरी” is 15 Dec this year', () => assert.equal(P('15 दिसंबर को डिलीवरी').delivery, '2026-12-15'));
  it('a month already past is next year', () => assert.equal(P('डिलीवरी 10 नवंबर').delivery, '2027-11-10'));
  it('“delivery 5 january” works in English', () => assert.equal(P('delivery 5 january').delivery, '2027-01-05'));
  it('“31 फरवरी” is not a date', () => assert.equal(P('डिलीवरी 31 फरवरी').delivery, undefined));
});

describe('menswear pack', () => {
  it('new fields and garments, without stealing old words', () => {
    const r = parse('coat chest 40 pet 38 peeth 17 sleeve 25');
    assert.equal(r.items[0].garment, 'coat');
    assert.deepEqual(r.items[0].measurements, { chest: 40, stomach: 38, back_width: 17, sleeve_length: 25 });
    assert.deepEqual(parse('पैंट कमर 34 अंदर की लंबाई 30 राइज 11').items[0].measurements, { waist: 34, inseam: 30, rise: 11 });
    assert.deepEqual(parse('shirt cuff 9 collar 15').items[0].measurements, { cuff: 9, collar: 15 });
    assert.equal(parse('बंद गला छाती 40').items[0].garment, 'bandhgala', 'बंद गला is the garment, not the neck');
    assert.equal(parse('बंद गला छाती 40').items[0].measurements.neck, undefined);
    assert.equal(parse('वेस्ट कोट छाती 38').items[0].garment, 'waistcoat');
    assert.equal(parse('वेस्ट कोट छाती 38').items[0].measurements.waist, undefined);
    assert.equal(parse('पेटीकोट कमर 30').items[0].garment, 'petticoat', 'पेटीकोट is not पेट');
    assert.equal(parse('पेटीकोट कमर 30').items[0].measurements.stomach, undefined);
    assert.equal(parse('pyjama mohri 14').items[0].garment, 'pyjama');
    assert.deepEqual(parse('लंबाई 40').items[0].measurements, { length: 40 }, 'plain length is still length');
  });
});
