import type { Lang } from '../lib/format.ts';

export const textiles = {
  banarasi: { name: ['Banarasi brocade','बनारसी ब्रोकेड'], colour:'#792c4b', thread:'#efd19b', description:['Plum silk and gold floral butas','जामुनी रेशम और सुनहरे बूटे'] },
  indigo: { name: ['Indigo block print','नीली छपाई'], colour:'#284b78', thread:'#dce8f1', description:['Indigo with ivory printed sprigs','नील पर सफ़ेद फूल-पत्तियाँ'] },
  bandhani: { name: ['Bandhani','बांधनी'], colour:'#aa452f', thread:'#ffe5a1', description:['Madder red and dotted diamonds','मजीठी लाल पर बिंदियों के हीरे'] },
  kantha: { name: ['Kantha stitch','कांथा कढ़ाई'], colour:'#82612b', thread:'#ffedd0', description:['Ochre with running-stitch leaves','गेरुए रंग पर कढ़ाई की पत्तियाँ'] },
} as const;
export type Textile = keyof typeof textiles;
export type Theme = Textile | 'plain';
export const textileKeys = Object.keys(textiles) as Textile[];
export const localText = (pair: readonly [string,string], lang: Lang) => pair[lang === 'hi' ? 1 : 0];
export const isTextile = (value: unknown): value is Textile => typeof value === 'string' && Object.hasOwn(textiles,value);
const requestedPreview = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('preview');
export const previewId = isTextile(requestedPreview) ? requestedPreview : undefined;

const motifs: Record<Textile,string> = {
  banarasi: '<g fill="none" stroke="black" stroke-width="1.5"><path d="M23 52c-13-1-16-12-11-22 3-7 15-11 14-22 10 10 12 19 8 29-2 7-6 11-11 15Z"/><path d="M16 46c-8-11 3-21 10-25m-7 25q-2-10 7-15m-4 18q10-9 10-22M38 14q11 0 11 11-11 0-11-11Z"/></g><g fill="black"><circle cx="23" cy="53" r="2.1"/><circle cx="43" cy="43" r="2"/><circle cx="44" cy="6" r="1.2"/></g>',
  indigo: '<g fill="black"><path d="M24 54q2-15-2-33l2-1q5 19 3 34zM23 40Q8 43 7 29q12 0 16 11ZM26 32q11-15 18-15-1 14-18 15Z"/><path d="M22 20c-9-2-13-8-10-10 3-2 6 1 8 3-1-6 0-11 3-11s5 5 4 10c3-4 8-5 10-2 1 4-5 9-11 11z"/></g><g fill="none" stroke="black"><path d="M36 50q4-4 4-11m-1 4 6-3"/><circle cx="48" cy="4" r="1.6"/></g>',
  bandhani: '<g fill="none" stroke="black" stroke-width="2.8" stroke-linecap="round" stroke-dasharray=".7 5.3"><path d="m28 4 23 24-23 24L5 28Z"/><path d="m28 13 14 15-14 15-14-15Z"/><path d="m0 0 9 9m47-9-9 9M0 56l9-9m47 9-9-9"/></g><g fill="black"><circle cx="28" cy="28" r="3"/><circle cx="0" cy="28" r="1.4"/><circle cx="28" cy="0" r="1.4"/></g>',
  kantha: '<g fill="none" stroke="black" stroke-linecap="round" stroke-width="1.6" stroke-dasharray="3.5 2.6"><path d="M-4 56Q10 40 25 27T59-2M7 46Q5 29 16 17q5 19-9 29ZM23 30q16-2 26-17-18-1-26 17ZM28 24q-3-13 4-23 7 12-4 23Z"/><path d="m5 39 6-17m17 5 14-10M42 45l8-7M40 52l12-9"/></g>',
};

export function motifImage(theme: Theme) {
  if (theme === 'plain') return 'none';
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 56 56">' + motifs[theme] + '</svg>';
  return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
}
export const defaultColour = (theme: Theme) => theme === 'plain' ? '#203e35' : textiles[theme].colour;

function luminance(rgb: number[]) {
  const linear = rgb.map((c) => { const n=c/255; return n<=0.04045 ? n/12.92 : ((n+0.055)/1.055)**2.4; });
  return 0.2126*linear[0]+0.7152*linear[1]+0.0722*linear[2];
}

export function palette(theme: Theme, custom?: string): Record<string,string> {
  const accent = custom && /^#[a-f\d]{6}$/i.test(custom) ? custom : defaultColour(theme);
  const rgb = [1,3,5].map((i) => parseInt(accent.slice(i,i+2),16));
  // Keep the exact dye on the swatch. Deepen light colours for white button and navigation text.
  let ink = rgb;
  while (luminance(ink) > 0.145) ink = ink.map((n) => Math.floor(n*0.94));
  const lightCloth = luminance(rgb) > 0.179;
  return {
    '--dye':accent, '--forest':'rgb('+ink.join(' ')+')',
    '--cloth-text':lightCloth ? '#000000' : '#ffffff',
    '--thread':lightCloth ? 'color-mix(in srgb, var(--dye) 35%, #281a16)' : theme === 'plain' ? '#d9bd85' : textiles[theme].thread,
    '--motif':motifImage(theme),
  };
}
