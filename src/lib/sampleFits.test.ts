import { it } from 'node:test';
import assert from 'node:assert/strict';
import { parse, RANGES } from './parse.ts';
import { askNext, fieldLabel, garmentFields } from './format.ts';
import { fittingPhrase } from './dictation.ts';
import { FIGURE_GARMENTS } from './garments.ts';
import { HERO_LINE, SAMPLE_FITS, examplePair, sayLine, sayNumber, spokenSteps } from './sampleFits.ts';
import { setMyWords } from './words.ts';

setMyWords({}, false);

it('has a believable sample fitting for every garment the website can draw', () => {
  for (const g of FIGURE_GARMENTS) {
    const fit = SAMPLE_FITS[g];
    assert.ok(fit, `no sample fit for ${g}`);
    assert.ok(Object.keys(fit).length >= 2, `${g}: too few values`);
    for (const [k, v] of Object.entries(fit) as [keyof typeof RANGES, number][]) {
      assert.ok(garmentFields(g).includes(k), `${g}: ${k} is not one of its fields`);
      const [lo, hi] = RANGES[k];
      assert.ok(v >= lo && v <= hi, `${g}: ${k} ${v} outside ${lo}-${hi}`);
    }
  }
});

it('the exact line the website shows is understood by the real parser, in Hinglish and in Devanagari', () => {
  for (const g of FIGURE_GARMENTS) for (const script of ['latin', 'deva'] as const) {
    const steps = spokenSteps(g, script);
    assert.equal(steps.length, Object.keys(SAMPLE_FITS[g]).length, `${g}: a value has no spoken word`);
    const line = sayLine(steps);
    const got = parse(line).items[0]?.measurements ?? {};
    assert.deepEqual(got, SAMPLE_FITS[g], `${g} (${script}): "${line}"`);
  }
});

it('the first-screen line means what the website says it means (chest 36, waist 32)', () => {
  for (const line of Object.values(HERO_LINE)) assert.deepEqual(parse(line).items[0].measurements, { chest: 36, waist: 32 });
});

it('the fitting hint ("Say Hip 40, Shoulder 14½ or just 40, 14½") works exactly as written, for every garment, in both languages', () => {
  for (const g of FIGURE_GARMENTS) {
    const item = { garment: g, measurements: {} };
    const pair = askNext(item);
    const ex = examplePair(g, pair);
    assert.notEqual(ex[0], ex[1], `${g}: the two example numbers must differ`);
    const said = (t: string) => fittingPhrase(t, { item: 0, pair }, true).result.items[0]?.measurements ?? {};
    const want = { [pair[0]]: ex[0], [pair[1]]: ex[1] };
    assert.deepEqual(said(`${sayNumber(ex[0])}, ${sayNumber(ex[1])}`), want, `${g}: bare "${sayNumber(ex[0])}, ${sayNumber(ex[1])}"`);
    for (const lang of ['en', 'hi'] as const) {
      const line = `${fieldLabel(pair[0], lang)} ${sayNumber(ex[0])}, ${fieldLabel(pair[1], lang)} ${sayNumber(ex[1])}`;
      assert.deepEqual(said(line), want, `${g} (${lang}): "${line}"`);
    }
  }
});
