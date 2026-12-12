// What a tailor needs per garment: the order Naap asks measurements in, which ones are required, which design points
// apply and which Naap asks about, and every design option with the spellings speech recognition actually produces.
// Shared by the server agents (api/ai/_agents.js, prompts + validation) and the phone-side checker (src/agents/*.ts),
// so both always agree. Option keys must exist in src/lib/requirements.ts `choices` (checked by spec.test.ts).
// Measurement lists follow tailoring guides (Utsav Fashion, PushMyCart, DesignerBlouse for blouse/kurti; Nathan Tailors,
// Proper Cloth for blazers) plus the lists the app already used (src/lib/vocab.ts GARMENTS).

/** Words the tailor uses for a garment → the app's garment key. */
export const GARMENT_WORDS = {
  blouse: ['blouse', 'blouz', 'ब्लाउज़', 'ब्लाउज', 'choli', 'चोली'],
  kurti: ['kurti', 'कुर्ती', 'kameez', 'कमीज़'],
  kurta: ['kurta', 'कुर्ता'],
  salwar: ['salwar', 'shalwar', 'सलवार'],
  churidar: ['churidar', 'चूड़ीदार'],
  palazzo: ['palazzo', 'प्लाज़ो'],
  pant: ['pant', 'pants', 'trouser', 'trousers', 'पैंट', 'पतलून'],
  shirt: ['shirt', 'शर्ट'],
  lehenga: ['lehenga', 'लहंगा'],
  petticoat: ['petticoat', 'पेटीकोट'],
  frock: ['frock', 'फ्रॉक'],
  gown: ['gown', 'गाउन'],
  suit: ['suit', 'सूट'],
  pyjama: ['pyjama', 'pajama', 'पायजामा'],
  coat: ['coat', 'blazer', 'jacket', 'suit coat', 'कोट', 'ब्लेज़र', 'जैकेट'],
  waistcoat: ['waistcoat', 'nehru jacket', 'modi jacket', 'वास्कट'],
  safari: ['safari', 'सफ़ारी'],
  bandhgala: ['bandhgala', 'band gala', 'बंद गला'],
  sherwani: ['sherwani', 'शेरवानी'],
};
export const GARMENT_KEYS = Object.keys(GARMENT_WORDS);

/** Measurement words per field (what the Measurement agent maps from). */
export const FIELD_WORDS = {
  length: 'lambai, lamba, length, लंबाई (full length of the garment)',
  half_length: 'aadhi lambai, half length',
  chest: 'chhati, chati, chest, bust, seena, छाती, सीना',
  upper_chest: 'upar chhati, upper chest, ऊपरी छाती',
  waist: 'kamar, waist, कमर',
  hip: 'hip, seat, kulha, सीट, हिप',
  stomach: 'pet, stomach, belly, पेट',
  shoulder: 'kandha, teera, shoulder, कंधा, तीरा',
  armhole: 'armhole, arm hole, mudda, muddha, mudha, bagal, मुड्ढा (round of the arm-hole at the shoulder joint)',
  sleeve_length: 'baju, bazu, aasteen, sleeve length, sleeve (a length), बाजू (length of the sleeve)',
  sleeve_round: 'sleeve round, baju gola, baju golai, baju round, bicep, arm round, बाजू गोलाई (round of the upper arm; NOT the armhole)',
  neck_front: 'front neck, aage gala, gala aage, आगे गला (front neck DEPTH)',
  neck_back: 'back neck, peeche gala, gala peeche, पीछे गला (back neck DEPTH)',
  neck: 'neck round, gale ka ghera, collar size (round of the neck)',
  collar: 'collar, कॉलर (collar size of a shirt)',
  back_width: 'peeth, back width, cross back, पीठ',
  bottom: 'mohri, bottom, paincha, मोहरी (leg opening)',
  thigh: 'jangh, thigh, जांघ',
  knee: 'ghutna, knee, घुटना',
  calf: 'pindli, calf, पिंडली',
  wrist: 'kalai, wrist, कलाई',
  cuff: 'cuff, kaf, कफ़',
  inseam: 'inseam, andar ki lambai, अंदर की लंबाई',
  rise: 'rise, crotch, baithak, बैठक',
  point: 'apex, dart point, पॉइंट',
  slit: 'chaak, chak, slit, side cut, चाक (side slit length of a kurti)',
};

/** Measurement order per garment (Naap asks the next missing one in this order), and the ones it reminds about. */
export const MEASURE = {
  blouse: ['length', 'chest', 'waist', 'shoulder', 'armhole', 'sleeve_length', 'sleeve_round', 'neck_front', 'neck_back'],
  kurti: ['length', 'chest', 'waist', 'hip', 'shoulder', 'armhole', 'sleeve_length', 'sleeve_round', 'neck_front', 'neck_back', 'slit'],
  kurta: ['length', 'chest', 'waist', 'hip', 'shoulder', 'sleeve_length', 'neck'],
  salwar: ['length', 'waist', 'hip', 'bottom'],
  churidar: ['length', 'waist', 'hip', 'thigh', 'knee', 'calf', 'bottom'],
  palazzo: ['length', 'waist', 'hip', 'bottom'],
  pant: ['waist', 'hip', 'length', 'inseam', 'thigh', 'knee', 'bottom', 'rise'],
  shirt: ['length', 'chest', 'waist', 'shoulder', 'sleeve_length', 'cuff', 'collar'],
  lehenga: ['waist', 'hip', 'length'],
  petticoat: ['waist', 'length'],
  frock: ['length', 'chest', 'waist', 'shoulder', 'sleeve_length'],
  gown: ['length', 'chest', 'waist', 'hip', 'shoulder', 'armhole', 'sleeve_length'],
  suit: ['length', 'chest', 'waist', 'hip', 'shoulder', 'sleeve_length', 'bottom'],
  pyjama: ['waist', 'hip', 'length', 'inseam', 'bottom'],
  coat: ['chest', 'waist', 'hip', 'shoulder', 'sleeve_length', 'sleeve_round', 'length', 'neck', 'armhole', 'wrist', 'back_width', 'stomach'],
  waistcoat: ['chest', 'waist', 'stomach', 'shoulder', 'length'],
  safari: ['chest', 'waist', 'stomach', 'hip', 'shoulder', 'length', 'sleeve_length', 'collar'],
  bandhgala: ['chest', 'waist', 'stomach', 'hip', 'shoulder', 'length', 'sleeve_length', 'collar'],
  sherwani: ['chest', 'waist', 'hip', 'shoulder', 'length', 'sleeve_length', 'collar'],
};
/** How many of MEASURE (from the start) are required before Naap stops reminding. */
export const REQUIRED_COUNT = { coat: 9, pant: 7, kurti: 10 };

/** Design points that apply per garment, and the ones Naap asks about (in order) when they were not said. */
export const DESIGN = {
  blouse: ['bodiceCut', 'neckShape', 'neckline', 'backStyle', 'sleeve', 'sleeveShape', 'fastening', 'lining', 'cups', 'lace', 'latkan', 'fabric', 'fit'],
  kurti: ['neckShape', 'neckline', 'backStyle', 'sleeve', 'sleeveShape', 'bodiceCut', 'fastening', 'lining', 'lace', 'fabric', 'fit'],
  coat: ['breasted', 'buttons', 'collarStyle', 'vents', 'pockets', 'fit', 'lining', 'fabric', 'sleeve'],
  pant: ['fit', 'pleats', 'pockets', 'turnUp', 'waistband', 'hemShape', 'fabric', 'lining'],
  shirt: ['collarStyle', 'sleeve', 'cuffs', 'fastening', 'pockets', 'fit', 'fabric'],
};
export const ASK_DESIGN = {
  blouse: ['bodiceCut', 'neckShape', 'backStyle', 'sleeve', 'cups'],
  kurti: ['neckShape', 'sleeve', 'bodiceCut'],
  coat: ['breasted', 'buttons', 'collarStyle', 'vents', 'pockets', 'lining'],
  pant: ['fit', 'pleats', 'pockets', 'turnUp'],
  shirt: ['collarStyle', 'sleeve', 'fit'],
};
const BOTTOMS = ['salwar', 'churidar', 'palazzo', 'pyjama', 'petticoat', 'lehenga'];
for (const g of BOTTOMS) { DESIGN[g] = ['waistband', 'hemShape', 'fabric', 'lining', 'lace', 'fit']; ASK_DESIGN[g] = ['waistband']; }
for (const g of ['frock', 'gown', 'suit']) { DESIGN[g] = DESIGN.kurti; ASK_DESIGN[g] = ['neckShape', 'sleeve']; }
for (const g of ['kurta', 'safari', 'bandhgala', 'sherwani', 'waistcoat']) { DESIGN[g] = ['collarStyle', 'sleeve', 'fastening', 'pockets', 'fit', 'fabric', 'lining']; ASK_DESIGN[g] = ['collarStyle', 'fit']; }

/** Every design option the agents may choose, with the words that mean it. Keys = requirements.ts choices. */
export const OPTIONS = {
  bodiceCut: { princess: 'princess cut, princess, prinses', darts: 'normal, simple, sada, darts, regular pattern', panel: 'kalidar, panel', straight: 'straight, seedha', aLine: 'A-line' },
  neckShape: { paan: 'paan gala, pan gala, pan gola, paan neck, leaf neck, पान गला', round: 'round, gol gala, गोल', square: 'square, chaukor', boat: 'boat neck', u: 'U neck, U gala', v: 'V neck, V gala', sweetheart: 'sweetheart', keyhole: 'keyhole' },
  neckline: { deep: 'deep, gehra, गहरा (front neck depth)', regular: 'normal depth, regular', high: 'high, upar, ऊँचा' },
  backStyle: { plain: 'closed back, band peeth, plain back', u: 'U back', v: 'V back', dori: 'dori, tie back, dori wala, डोरी', keyhole: 'keyhole back' },
  sleeve: { short: 'short, chhoti', elbow: 'elbow, kohni tak, कोहनी तक', threeQuarter: 'three quarter, 3/4, teen chauthai', full: 'full, poori, पूरी', sleeveless: 'sleeveless, bina baju' },
  sleeveShape: { straight: 'straight sleeve', puff: 'puff, phool', bell: 'bell', cap: 'cap sleeve' },
  fastening: { frontHooks: 'front hooks, aage hook', backHooks: 'back hooks, peeche hook', zip: 'zip, chain', buttons: 'buttons, button front', pullover: 'no opening, pullover' },
  collarStyle: { band: 'band collar, chinese collar', point: 'point collar, normal shirt collar', camp: 'camp collar', notch: 'notch lapel, notch', peak: 'peak lapel, peak', shawl: 'shawl collar, shawl lapel' },
  breasted: { single: 'single breasted, single', double: 'double breasted, double' },
  buttons: { one: 'one button, ek button, 1 button', two: 'two buttons, do button, 2 button', three: 'three buttons, teen button, 3 button' },
  vents: { none: 'no vent, ventless, bina vent', centre: 'centre vent, center vent, single vent, beech mein vent', side: 'side vents, side vent, double vent, do vent' },
  pockets: { flap: 'flap pockets', jetted: 'jetted, welt, besom pockets', patch: 'patch pockets', slanted: 'slant, slanted, tirchi jeb', side: 'side pockets, straight pockets, seedhi jeb' },
  fit: { slim: 'slim fit, fitting, tight, chust', regular: 'regular fit, normal fit', loose: 'loose, dheela, comfort fit' },
  pleats: { flat: 'flat front, no pleat, bina pleat', single: 'single pleat, ek pleat', double: 'double pleat, do pleat' },
  turnUp: { yes: 'turn up, turn-up, mohri mod', no: 'plain bottom, no turn up' },
  waistband: { elastic: 'elastic', drawstring: 'naada, drawstring, नाड़ा', fixed: 'belt, fixed waistband' },
  hemShape: { straight: 'straight leg', tapered: 'narrow, tapered, patla', wide: 'wide, chauda', gathered: 'churidar style, gathered' },
  fabric: { cotton: 'cotton, suti', silk: 'silk, resham', linen: 'linen', brocade: 'brocade', georgette: 'georgette', crepe: 'crepe', wool: 'wool, woollen, oon', satin: 'satin' },
  lining: { yes: 'lining, astar, अस्तर', no: 'no lining, bina astar' },
  cups: { yes: 'cups, cup, padding, pad', no: 'no cups, bina cup' },
  lace: { yes: 'lace, les, लेस', no: 'no lace, bina lace' },
  latkan: { yes: 'latkan, tassels, लटकन', no: 'no latkan' },
  cuffs: { yes: 'cuffs', no: 'no cuffs' },
};

export const designFor = garment => DESIGN[garment] ?? ['fit', 'fabric', 'lining'];
export const measureFor = garment => MEASURE[garment] ?? [];
export const requiredFor = garment => measureFor(garment).slice(0, REQUIRED_COUNT[garment] ?? measureFor(garment).length);
export const askDesignFor = garment => ASK_DESIGN[garment] ?? [];
const normWords = s => ' ' + String(s ?? '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim() + ' ';
/** Was this garment really SAID in the text ("blazer" for coat, "pants" for pant)? A model may invent one ("shirt"). */
export function garmentHeard(key, text) {
  const t = normWords(text);
  return (GARMENT_WORDS[key] ?? [key]).some(w => { const n = normWords(w).trim(); return t.includes(' ' + n + ' ') || t.includes(' ' + n + 's '); });
}
/** 'blazer' → 'coat', 'trousers' → 'pant'; anything unknown → undefined. */
export function garmentKey(word) {
  if (!word) return undefined;
  const w = String(word).trim().toLowerCase();
  if (GARMENT_WORDS[w]) return w;
  return GARMENT_KEYS.find(k => GARMENT_WORDS[k].some(s => s.toLowerCase() === w));
}
