// Realistic sample fittings for the website's spoken demo: the words a tailor says (their own words, not form labels)
// and believable values for each garment, in inches. sampleFits.test.ts runs every line through the real parser,
// so the website only shows what Naap actually does.
import type { FieldKey } from './vocab.ts';

type Fit = Partial<Record<FieldKey, number>>;

export const SAMPLE_FITS: Record<string, Fit> = {
  blouse: { chest: 34, waist: 28, shoulder: 14, length: 15, sleeve_length: 8, sleeve_round: 11 },
  kurti: { chest: 36, waist: 32, hip: 40, shoulder: 14.5, length: 40, sleeve_length: 12 },
  kurta: { chest: 40, waist: 38, shoulder: 17.5, length: 40, sleeve_length: 24, neck: 15.5 },
  shirt: { chest: 40, waist: 36, shoulder: 17.5, length: 29, sleeve_length: 24, collar: 15.5 },
  coat: { chest: 40, waist: 36, shoulder: 18, back_width: 16, length: 30, sleeve_length: 25 },
  suit: { chest: 40, waist: 36, hip: 41, shoulder: 18, length: 30, sleeve_length: 25 },
  waistcoat: { chest: 40, waist: 36, stomach: 38, shoulder: 16, length: 26 },
  safari: { chest: 42, waist: 38, shoulder: 18, length: 30, sleeve_length: 10, collar: 16 },
  bandhgala: { chest: 40, waist: 36, shoulder: 18, length: 31, sleeve_length: 25, collar: 16 },
  sherwani: { chest: 40, waist: 36, hip: 42, shoulder: 18, length: 42, sleeve_length: 25 },
  pant: { waist: 34, hip: 40, length: 40, inseam: 30, thigh: 24, bottom: 16 },
  salwar: { waist: 30, hip: 40, length: 38, bottom: 14 },
  churidar: { waist: 30, hip: 40, length: 42, thigh: 22, knee: 14, bottom: 9 },
  palazzo: { waist: 30, hip: 40, length: 38, bottom: 26 },
  pyjama: { waist: 32, hip: 40, length: 40, inseam: 30, bottom: 14 },
  lehenga: { waist: 30, hip: 40, length: 40 },
  petticoat: { waist: 30, length: 39 },
  frock: { chest: 24, waist: 22, shoulder: 10, length: 26, sleeve_length: 5 },
  gown: { chest: 36, waist: 30, hip: 40, shoulder: 14.5, length: 56, sleeve_length: 18 },
};

/** What a tailor says for each measurement: [Hinglish as typed by a phone keyboard, Devanagari]. */
const SAY: Partial<Record<FieldKey, [string, string]>> = {
  chest: ['chhati', 'छाती'], waist: ['kamar', 'कमर'], hip: ['seat', 'सीट'], shoulder: ['kandha', 'कंधा'],
  length: ['puri lambai', 'पूरी लंबाई'], sleeve_length: ['baju', 'बाजू'], sleeve_round: ['baju ka ghera', 'बाजू का घेरा'],
  neck: ['gala', 'गला'], collar: ['collar', 'कॉलर'], bottom: ['mohri', 'मोहरी'], thigh: ['jangh', 'जांघ'],
  knee: ['ghutna', 'घुटना'], inseam: ['andar ki lambai', 'अंदर की लंबाई'], stomach: ['pet', 'पेट'], back_width: ['peeth', 'पीठ'],
};

export interface SpokenStep { field: FieldKey; value: number; word: string }

/** The fitting as a tailor would say it, one measurement per step, in the order the values are written. */
export function spokenSteps(garment: string, script: 'latin' | 'deva'): SpokenStep[] {
  const fit = SAMPLE_FITS[garment] ?? {};
  return (Object.entries(fit) as [FieldKey, number][])
    .filter(([k]) => SAY[k])
    .map(([field, value]) => ({ field, value, word: SAY[field]![script === 'latin' ? 0 : 1] }));
}

/** A value as the tailor says it: whole numbers plain, halves and quarters as fractions ("14½"). */
export const sayNumber = (v: number): string => {
  const whole = Math.floor(v), frac = v - whole;
  const f = frac === 0.5 ? '½' : frac === 0.25 ? '¼' : frac === 0.75 ? '¾' : frac ? String(frac).slice(1) : '';
  return f.length === 1 ? `${whole}${f}` : String(v);
};

/** One measurement of the spoken line with what follows it: two measurements per breath ("chhati 36, kamar 32 … "). */
export const sayPart = (steps: SpokenStep[], i: number): string => `${steps[i].word} ${sayNumber(steps[i].value)}${saySep(steps, i)}`;
/** What follows a measurement in the spoken line: a comma inside a pair, a pause between pairs. */
export const saySep = (steps: SpokenStep[], i: number): string => (i === steps.length - 1 ? '' : i % 2 === 0 ? ', ' : ' … ');

/** The whole spoken line, exactly as the website shows it: "chhati 36, kamar 32 … seat 40, kandha 14½". */
export const sayLine = (steps: SpokenStep[]): string => steps.map((_, i) => sayPart(steps, i)).join('');

/** The short line in the website's first screen, as a tailor mixes languages while measuring. */
export const HERO_LINE = { en: 'chhati 36, kamar 32', hi: 'chest 36, kamar 32' } as const;

/** A believable example value for a measurement on this garment, for hints like “Say ‘Hip 40, Shoulder 14½’”. */
export function exampleValue(garment: string | undefined, k: FieldKey): number {
  const own = garment ? SAMPLE_FITS[garment]?.[k] : undefined;
  if (own !== undefined) return own;
  for (const fit of Object.values(SAMPLE_FITS)) if (fit[k] !== undefined) return fit[k]!;
  return 10;
}

/** Example values for the two measurements being asked for. Never the same number twice: two equal bare numbers
 *  are not filled in by position (a repeated number is more likely a slip), so the hint must not suggest that. */
export function examplePair(garment: string | undefined, keys: FieldKey[]): number[] {
  const out = keys.map((k) => exampleValue(garment, k));
  if (out.length > 1 && out[1] === out[0]) out[1] += 1;
  return out;
}
