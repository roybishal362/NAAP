import type { Lang } from './format.ts';

export const choices = {
  neckShape: { paan: ['Paan (leaf)', 'पान गला'], round: ['Round', 'गोल गला'], square: ['Square', 'चौकोर गला'], boat: ['Boat', 'बोट नेक'], u: ['U neck', 'यू गला'], v: ['V neck', 'वी गला'], sweetheart: ['Sweetheart', 'स्वीटहार्ट'], keyhole: ['Keyhole', 'कीहोल'] },
  backStyle: { plain: ['Closed back', 'बंद पीठ'], u: ['U back', 'यू बैक'], v: ['V back', 'वी बैक'], dori: ['Tie-back (dori)', 'डोरी बैक'], keyhole: ['Keyhole back', 'कीहोल बैक'] },
  bodiceCut: { princess: ['Princess seams', 'प्रिंसेस कट'], darts: ['Waist darts', 'कमर पर डार्ट'], panel: ['Panelled', 'कलीदार'], straight: ['Straight cut', 'सीधा कट'], aLine: ['A-line', 'ए-लाइन'] },
  sleeveShape: { straight: ['Straight', 'सीधी बाजू'], puff: ['Puff', 'पफ बाजू'], bell: ['Bell', 'बेल स्लीव'], cap: ['Cap', 'कैप स्लीव'] },
  fastening: { frontHooks: ['Front hooks', 'आगे हुक'], backHooks: ['Back hooks', 'पीछे हुक'], zip: ['Concealed zip', 'छिपी ज़िप'], buttons: ['Button front', 'आगे बटन'], pullover: ['Pullover', 'बिना ओपनिंग'] },
  collarStyle: { band: ['Band collar', 'बैंड कॉलर'], point: ['Point collar', 'नुकीला कॉलर'], camp: ['Camp collar', 'कैंप कॉलर'], notch: ['Notch lapel', 'नॉच लैपल'], peak: ['Peak lapel', 'पीक लैपल'], shawl: ['Shawl collar', 'शॉल कॉलर'] },
  // Blazer / coat and trouser construction (asked by Naap's call plan, src/agents/spec.js ASK_DESIGN).
  breasted: { single: ['Single-breasted', 'सिंगल ब्रेस्ट'], double: ['Double-breasted', 'डबल ब्रेस्ट'] },
  buttons: { one: ['One button', 'एक बटन'], two: ['Two buttons', 'दो बटन'], three: ['Three buttons', 'तीन बटन'] },
  vents: { none: ['No vent', 'बिना वेंट'], centre: ['Centre vent', 'बीच में वेंट'], side: ['Side vents', 'साइड वेंट'] },
  pockets: { flap: ['Flap pockets', 'फ्लैप जेब'], jetted: ['Jetted pockets', 'जेटेड जेब'], patch: ['Patch pockets', 'पैच जेब'], slanted: ['Slanted pockets', 'तिरछी जेब'], side: ['Side pockets', 'सीधी जेब'] },
  fit: { slim: ['Slim fit', 'फिटिंग वाला'], regular: ['Regular fit', 'नॉर्मल फिट'], loose: ['Loose fit', 'ढीला'] },
  pleats: { flat: ['Flat front', 'बिना प्लीट'], single: ['Single pleat', 'एक प्लीट'], double: ['Double pleat', 'दो प्लीट'] },
  turnUp: { yes: ['Turn-up hem', 'मोहरी मोड़'], no: ['Plain hem', 'सादी मोहरी'] },
  waistband: { elastic: ['Elastic', 'इलास्टिक'], drawstring: ['Drawstring', 'नाड़ा'], fixed: ['Fixed waistband', 'पक्का बेल्ट'] },
  hemShape: { straight: ['Straight leg', 'सीधा पायंचा'], tapered: ['Tapered leg', 'पतला पायंचा'], wide: ['Wide leg', 'चौड़ा पायंचा'], gathered: ['Gathered ankle', 'चूड़ीदार मोहरी'] },
  fabric: { cotton: ['Cotton', 'सूती'], silk: ['Silk', 'रेशम'], linen: ['Linen', 'लिनेन'], brocade: ['Brocade', 'ब्रोकेड'], georgette: ['Georgette', 'जॉर्जेट'], crepe: ['Crepe', 'क्रेप'], wool: ['Wool', 'ऊन'], satin: ['Satin', 'सैटिन'] },
  sleeve: { short: ['Short', 'छोटी'], elbow: ['Elbow length', 'कोहनी तक'], threeQuarter: ['Three-quarter', 'तीन-चौथाई'], full: ['Full length', 'पूरी'], sleeveless: ['Sleeveless', 'बिना बाजू'] },
  neckline: { deep: ['Deep', 'गहरा'], regular: ['Regular', 'सामान्य'], high: ['High', 'ऊँचा'] },
  cups: { yes: ['With cups', 'कप लगाएँ'], no: ['Without cups', 'बिना कप'] },
  lining: { yes: ['With lining', 'अस्तर लगाएँ'], no: ['Without lining', 'बिना अस्तर'] },
  lace: { yes: ['With lace', 'लेस लगाएँ'], no: ['Without lace', 'बिना लेस'] },
  cuffs: { yes: ['With cuffs', 'कफ़ लगाएँ'], no: ['Without cuffs', 'बिना कफ़'] },
  latkan: { yes: ['With latkan', 'लटकन लगाएँ'], no: ['Without latkan', 'बिना लटकन'] },
} as const;

export type Feature = keyof typeof choices;
export type Requirements = { [K in Feature]?: keyof typeof choices[K] } & { instructions?: string };
export const features: Feature[] = ['neckShape', 'neckline', 'backStyle', 'bodiceCut', 'breasted', 'buttons', 'collarStyle', 'vents', 'pockets', 'fit', 'pleats', 'turnUp', 'sleeve', 'sleeveShape', 'cuffs', 'fastening', 'waistband', 'hemShape', 'fabric', 'lining', 'lace', 'latkan', 'cups'];
const labels = {
  neckShape: ['Front neckline','आगे के गले का आकार'], backStyle: ['Back style','पीठ का डिज़ाइन'], bodiceCut: ['Bodice cut','चोली का कट'],
  collarStyle: ['Collar or lapel','कॉलर या लैपल'], sleeveShape: ['Sleeve shape','बाजू का आकार'], fastening: ['Opening','ओपनिंग'],
  waistband: ['Waistband','कमरबंद'], hemShape: ['Leg shape','पायंचा'], fabric: ['Fabric','कपड़ा'],
  lining: ['Lining (astar)','अस्तर'], lace: ['Lace','लेस'], sleeve: ['Sleeve length','बाजू की लंबाई'], neckline: ['Neck depth','गले की गहराई'], cups: ['Bust cups','ब्लाउज़ कप'], cuffs: ['Sleeve cuffs','बाजू के कफ़'], instructions: ['Other instructions','बाकी निर्देश'],
  breasted: ['Breast','ब्रेस्ट'], buttons: ['Buttons','बटन'], vents: ['Vents','वेंट'], pockets: ['Pockets','जेब'], fit: ['Fit','फिटिंग'],
  pleats: ['Pleats','प्लीट'], turnUp: ['Hem','मोहरी'], latkan: ['Latkan','लटकन'],
};

const bottom = new Set(['pant','pyjama','palazzo','salwar','churidar']);
const skirt = new Set(['lehenga','petticoat']);
const fitted = new Set(['blouse','kurti','frock','gown']);
export function featuresFor(garment?: string, saved?: Requirements): Feature[] {
  if (!garment) return features;
  let visible: Feature[];
  if (garment === 'pant') visible = ['fit','pleats','pockets','turnUp','waistband','hemShape','fabric','lining'];
  else if (bottom.has(garment)) visible = ['waistband','hemShape','fit','fabric','lining','lace'];
  else if (skirt.has(garment)) visible = ['waistband','fastening','fabric','lining','lace'];
  else if (fitted.has(garment)) visible = ['neckShape','neckline','backStyle','bodiceCut','sleeve','sleeveShape','cuffs','fastening','fit','fabric','lining','lace','cups',...(garment === 'blouse' ? ['latkan' as const] : [])];
  else if (garment === 'coat') visible = ['breasted','buttons','collarStyle','vents','pockets','fit','sleeve','fabric','lining'];
  else if (garment === 'waistcoat') visible = ['neckShape','collarStyle','buttons','pockets','fit','fastening','fabric','lining'];
  else visible = ['collarStyle','sleeve','cuffs','fastening','pockets','fit','fabric','lining'];
  // Previously recorded or dictated choices stay editable, even outside the usual set.
  return features.filter(key => visible.includes(key) || saved?.[key] !== undefined);
}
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
  ['neckShape','paan',['paan gala','pan gala','paan neck','leaf neckline','पान गला','पान वाला गला','पान नेक']],
  ['neckShape','round',['round neck','round neckline','gol gala','गोल गला']],
  ['neckShape','square',['square neck','square neckline','chaukor gala','चौकोर गला','स्क्वायर नेक']],
  ['neckShape','boat',['boat neck','boat neckline','बोट नेक']], ['neckShape','v',['v neck','v neckline','front v','aage v','आगे वी','आगे v','वी नेक','वी गला']],
  ['neckShape','u',['u neck','u neckline','front u','aage u','आगे यू','आगे u','यू नेक','यू गला']],
  ['neckShape','sweetheart',['sweetheart neck','sweetheart neckline','स्वीटहार्ट गला']],
  ['neckShape','keyhole',['keyhole neckline','keyhole neck','कीहोल गला']],
  ['backStyle','v',['v back','back v','peeche v','piche v','पीछे वी','पीछे v','वी बैक']], ['backStyle','u',['u back','back u','peeche u','piche u','पीछे यू','पीछे u','यू बैक']],
  ['backStyle','plain',['closed back','बंद पीठ']], ['backStyle','dori',['dori back','tie back','पीछे डोरी','डोरी बैक']],
  ['backStyle','keyhole',['keyhole back','कीहोल बैक']],
  ['bodiceCut','princess',['princess cut','princess seams','princess seam','प्रिंसेस कट','प्रिन्सेस कट','प्रिंसेस लाइन']],
  ['bodiceCut','darts',['waist darts','कमर पर डार्ट']], ['bodiceCut','panel',['panelled bodice','कलीदार चोली']],
  ['bodiceCut','aLine',['a line bodice','a line cut','ए लाइन कट']], ['bodiceCut','straight',['straight cut bodice','सीधी चोली']],
  ['sleeveShape','puff',['puff sleeve','puff sleeves','पफ स्लीव','पफ बाजू']], ['sleeveShape','bell',['bell sleeve','bell sleeves','बेल स्लीव']],
  ['sleeveShape','cap',['cap sleeve','cap sleeves','कैप स्लीव']], ['sleeveShape','straight',['straight sleeves','सीधी बाजू']],
  ['fastening','frontHooks',['front hooks','आगे हुक']], ['fastening','backHooks',['back hooks','पीछे हुक']],
  ['fastening','zip',['concealed zip','hidden zip','छिपी ज़िप']], ['fastening','buttons',['button front','front buttons','आगे बटन']],
  ['collarStyle','band',['band collar','mandarin collar','बैंड कॉलर']], ['collarStyle','point',['point collar','पॉइंट कॉलर']],
  ['collarStyle','camp',['camp collar','कैंप कॉलर']], ['collarStyle','notch',['notch lapel','नॉच लैपल']],
  ['collarStyle','shawl',['shawl collar','शॉल कॉलर']],
  ['waistband','drawstring',['drawstring waist','नाड़े वाली कमर']], ['waistband','elastic',['elastic waist','elastic waistband','कमर पर इलास्टिक']],
  ['waistband','fixed',['fixed waistband','पक्का बेल्ट']], ['hemShape','wide',['wide leg','चौड़ा पायंचा']], ['hemShape','straight',['straight leg','सीधा पायंचा']],
  ['hemShape','tapered',['tapered leg','पतला पायंचा']], ['hemShape','gathered',['gathered ankle','चूड़ीदार मोहरी']],
  ['fabric','cotton',['cotton fabric','सूती कपड़ा']], ['fabric','silk',['silk fabric','रेशमी कपड़ा']], ['fabric','linen',['linen fabric','लिनेन कपड़ा']],
  ['fabric','brocade',['brocade fabric','ब्रोकेड कपड़ा']], ['fabric','wool',['wool fabric','ऊनी कपड़ा']], ['fabric','crepe',['crepe fabric','क्रेप कपड़ा']],
  ['fabric','satin',['satin fabric','सैटिन कपड़ा']], ['fabric','georgette',['georgette fabric','जॉर्जेट कपड़ा']],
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
