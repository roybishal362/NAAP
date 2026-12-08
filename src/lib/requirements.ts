import type { Lang } from './format.ts';

export const choices = {
  sleeve: { short: ['Short', 'छोटी'], elbow: ['Elbow length', 'कोहनी तक'], threeQuarter: ['Three-quarter', 'तीन-चौथाई'], full: ['Full length', 'पूरी'], sleeveless: ['Sleeveless', 'बिना बाजू'] },
  neckline: { deep: ['Deep', 'गहरा'], regular: ['Regular', 'सामान्य'], high: ['High', 'ऊँचा'] },
  cups: { yes: ['With cups', 'कप लगाएँ'], no: ['Without cups', 'बिना कप'] },
  lining: { yes: ['With lining', 'अस्तर लगाएँ'], no: ['Without lining', 'बिना अस्तर'] },
  lace: { yes: ['With lace', 'लेस लगाएँ'], no: ['Without lace', 'बिना लेस'] },
  cuffs: { yes: ['With cuffs', 'कफ़ लगाएँ'], no: ['Without cuffs', 'बिना कफ़'] },
} as const;

export type Feature = keyof typeof choices;
export type Requirements = { [K in Feature]?: keyof typeof choices[K] } & { instructions?: string };
export const features: Feature[] = ['sleeve', 'neckline', 'lining', 'lace', 'cups', 'cuffs'];
const labels = { lining: ['Lining (astar)','अस्तर'], lace: ['Lace','लेस'], sleeve: ['Sleeve style','बाजू की शैली'], neckline: ['Neck depth','गले की गहराई'], cups: ['Bust cups','ब्लाउज़ कप'], cuffs: ['Sleeve cuffs','बाजू के कफ़'], instructions: ['Other instructions','बाकी निर्देश'] };
export const featureLabel = (key: keyof Requirements, lang: Lang) => labels[key][lang === 'hi' ? 1 : 0];

export function requirementLines(r: Requirements | undefined, lang: Lang) {
  if (!r) return [];
  const lines: string[] = [];
  for (const key of features) {
    const entry = Object.entries(choices[key]).find(([code]) => code === r[key]);
    if (entry) lines.push(featureLabel(key,lang) + ' · ' + entry[1][lang === 'hi' ? 1 : 0]);
  }
  if (r.instructions?.trim()) lines.push(r.instructions.trim());
  return lines;
}

type SpokenChoice = { [K in Feature]: [K, keyof typeof choices[K], string[]] }[Feature];
function trimChoices(key: 'lining'|'lace'|'cups'|'cuffs', names: string[]): SpokenChoice[] {
  const forms = (patterns: string[]) => names.flatMap(name => patterns.map(p => p.replace('#',name)));
  return [[key,'yes',forms(['with #','# chahiye','# chaiye','# lagana','# चाहिए','# चाहिएगा','# लगाना','# लगा देना'])],
    [key,'no',forms(['without #','no #','bina #','बिना #','# nahi','# nhi','# nahin','# नहीं','# नही','# mat lagana','# मत लगाना'])]];
}
export const spokenChoices: SpokenChoice[] = [
  ...trimChoices('lining',['astar','astaar','lining','अस्तर','अस्तर कपड़ा','आस्तर','अस्टर','लाइनिंग']),
  ...trimChoices('lace',['lace','les','लैस','लेस','लेस पट्टी']),
  ...trimChoices('cups',['breast cuffs','breast cuff','breast cups','bust cups','ब्लाउज कप','ब्रेस्ट कप','ब्रेस्ट कफ','कप्स','cups']),
  ...trimChoices('cuffs',['sleeve cuffs','cuffs','कफ्स','बाजू के कफ']),
  ['sleeve','short',['short sleeves','short sleeve','हाफ बाजू','हाफ स्लीव','shorter sleeves','hath chota','haath chhota','hath chhota','haath chota','baju choti','baju chhoti','हाथ छोटा','बाजू छोटी','छोटी बाजू']],
  ['sleeve','elbow',['elbow length sleeves','elbow sleeves','kohni tak baju','कोहनी तक बाजू','कोहनी तक','एल्बो बाजू','एल्बो स्लीव']],
  ['sleeve','threeQuarter',['three quarter sleeves','तीन चौथाई बाजू']],
  ['sleeve','full',['full sleeves','full sleeve','long sleeves','poori baju','full baju','पूरी बाजू','फुल बाजू','फुल स्लीव','फुल स्लीव्स','लंबी बाजू']],
  ['sleeve','sleeveless',['sleeveless','बिना बाजू']],
  ['neckline','deep',['deep neck','deep neckline','deeper neckline','gala deep','gala gehra','गला डीप','गला गहरा','गहरा गला']],
  ['neckline','regular',['regular neckline','normal neck','gala normal','गला सामान्य']],
  ['neckline','high',['high neckline','high neck','ऊँचा गला']],
  ['cups','yes',['with cups','with bust cups','with breast cups','cups chahiye','cups chaiye','breast cups chahiye','breast cups chaiye','bust cups chahiye','bust cups chaiye','कप चाहिए','कप लगाना']],
  ['cups','no',['no cups','without cups','without bust cups','no bust cups','cups nahi','cups nhi','breast cups nahi','breast cups nhi','bust cups nahi','bust cups nhi','बिना कप','कप नहीं']],
  ['cuffs','yes',['with cuffs','with sleeve cuffs','cuffs chahiye','cuffs chaiye','कफ चाहिए','कफ लगाना']],
  ['cuffs','no',['without cuffs','no cuffs','without sleeve cuffs','cuffs nahi','cuffs nhi','कफ नहीं','बिना कफ']],
];
