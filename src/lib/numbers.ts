// Turns spoken numbers into values: "saade chautees" → 34.5, "सवा 12" → 12.25, "paune 13" → 12.75,
// "dhai sau" → 250, "34 point 5" → 34.5, "34 aur aadha" → 34.5, "ek hazaar do sau" → 1200.

export interface Tok { t: string; n?: number; weak?: boolean }

export const WORDS: Record<string, number> = {};
function add(v: number, ...names: string[]) { for (const n of names) WORDS[n] = v; }
add(0, 'zero', 'shunya', 'शून्य');
add(1, 'ek', 'one', 'एक');
add(2, 'do', 'two', 'दो');
add(3, 'teen', 'tin', 'three', 'तीन');
add(4, 'char', 'chaar', 'four', 'चार');
add(5, 'paanch', 'panch', 'pach', 'five', 'पांच', 'पाच');
add(6, 'chhah', 'chhe', 'chah', 'che', 'six', 'छह', 'छः', 'छे');
add(7, 'saat', 'sat', 'seven', 'सात');
add(8, 'aath', 'ath', 'eight', 'आठ');
add(9, 'nau', 'nine', 'नौ');
add(10, 'das', 'dus', 'ten', 'दस');
add(11, 'gyarah', 'gyara', 'eleven', 'ग्यारह');
add(12, 'barah', 'bara', 'baarah', 'twelve', 'बारह');
add(13, 'terah', 'tera', 'thirteen', 'तेरह');
add(14, 'chaudah', 'chauda', 'fourteen', 'चौदह', 'चौधर', 'चौदा'); // Saaras hears चौदह as चौधर in shop noise
add(15, 'pandrah', 'pandra', 'fifteen', 'पंद्रह', 'पन्द्रह');
add(16, 'solah', 'sola', 'sixteen', 'सोलह', 'सोले', 'सोला');
add(17, 'satrah', 'satra', 'seventeen', 'सत्रह');
add(18, 'atharah', 'athara', 'eighteen', 'अठारह');
add(19, 'unnees', 'unnis', 'nineteen', 'उन्नीस');
add(20, 'bees', 'bis', 'twenty', 'बीस');
add(21, 'ikkees', 'ikkis', 'इक्कीस');
add(22, 'baees', 'bais', 'baais', 'बाईस');
add(23, 'teyees', 'teis', 'तेईस');
add(24, 'chaubees', 'chaubis', 'चौबीस');
add(25, 'pachchees', 'pachchis', 'pachis', 'पच्चीस');
add(26, 'chhabbees', 'chhabbis', 'छब्बीस');
add(27, 'sattaees', 'sattais', 'सत्ताईस');
add(28, 'atthaees', 'atthais', 'athais', 'अट्ठाईस', 'अठाईस');
add(29, 'untees', 'untis', 'उनतीस', 'उन्तीस');
add(30, 'tees', 'tis', 'thirty', 'तीस');
add(31, 'iktees', 'ikattis', 'iktis', 'इकतीस', 'इकत्तीस');
add(32, 'battees', 'battis', 'बत्तीस');
add(33, 'taintees', 'tentis', 'taintis', 'तैंतीस');
add(34, 'chauntees', 'chautees', 'chauntis', 'chautis', 'चौंतीस', 'चौतीस');
add(35, 'paintees', 'paintis', 'pentis', 'पैंतीस');
add(36, 'chhattees', 'chhattis', 'chattis', 'छत्तीस');
add(37, 'saintees', 'saintis', 'सैंतीस');
add(38, 'artees', 'artis', 'adtees', 'अड़तीस', 'अडतीस');
add(39, 'untalees', 'untalis', 'उनतालीस', 'उन्तालीस');
add(40, 'chaalees', 'chalis', 'chaalis', 'forty', 'चालीस');
add(41, 'iktalees', 'iktalis', 'इकतालीस');
add(42, 'bayalees', 'bayalis', 'बयालीस');
add(43, 'taintalees', 'taintalis', 'तैंतालीस');
add(44, 'chavalees', 'chavalis', 'chawalis', 'चवालीस', 'चौवालीस');
add(45, 'paintalees', 'paintalis', 'पैंतालीस');
add(46, 'chhiyalees', 'chhiyalis', 'छियालीस');
add(47, 'saintalees', 'saintalis', 'सैंतालीस');
add(48, 'artalees', 'artalis', 'अड़तालीस', 'अडतालीस');
add(49, 'unchaas', 'unchas', 'उनचास');
add(50, 'pachaas', 'pachas', 'fifty', 'पचास');
add(51, 'ikyaavan', 'ikyavan', 'इक्यावन');
add(52, 'baavan', 'bavan', 'बावन');
add(53, 'tirpan', 'tirepan', 'तिरपन');
add(54, 'chauvan', 'chauwan', 'चौवन');
add(55, 'pachpan', 'पचपन');
add(56, 'chhappan', 'chhapan', 'छप्पन');
add(57, 'sattaavan', 'sattavan', 'सत्तावन');
add(58, 'atthaavan', 'athavan', 'अट्ठावन');
add(59, 'unsath', 'unsaath', 'उनसठ');
add(60, 'saath', 'sixty', 'साठ');
add(70, 'sattar', 'seventy', 'सत्तर');
add(80, 'assi', 'eighty', 'अस्सी');
add(90, 'nabbe', 'ninety', 'नब्बे');
// 61–99: chest and hip in centimetres, or a long lehenga length.
add(61, 'iksath', 'इकसठ'); add(62, 'baasath', 'basath', 'बासठ'); add(63, 'tirsath', 'तिरसठ'); add(64, 'chaunsath', 'चौंसठ', 'चौसठ');
add(65, 'painsath', 'पैंसठ'); add(66, 'chhiyasath', 'छियासठ'); add(67, 'sadsath', 'सड़सठ', 'सडसठ'); add(68, 'adsath', 'अड़सठ', 'अडसठ');
add(69, 'unhattar', 'उनहत्तर');
add(71, 'ikhattar', 'इकहत्तर'); add(72, 'bahattar', 'बहत्तर'); add(73, 'tihattar', 'तिहत्तर'); add(74, 'chauhattar', 'चौहत्तर');
add(75, 'pachhattar', 'pachattar', 'पचहत्तर'); add(76, 'chhihattar', 'छिहत्तर'); add(77, 'sathattar', 'सतहत्तर'); add(78, 'athhattar', 'अठहत्तर');
add(79, 'unyasi', 'unasi', 'उन्यासी', 'उनासी');
add(81, 'ikyasi', 'इक्यासी'); add(82, 'bayasi', 'बयासी'); add(83, 'tirasi', 'तिरासी'); add(84, 'chaurasi', 'चौरासी');
add(85, 'pachasi', 'पचासी'); add(86, 'chhiyasi', 'छियासी'); add(87, 'sattasi', 'सत्तासी'); add(88, 'atthasi', 'अट्ठासी');
add(89, 'navasi', 'नवासी');
add(91, 'ikyanve', 'इक्यानवे'); add(92, 'baanve', 'बानवे'); add(93, 'tiranve', 'तिरानवे'); add(94, 'chauranve', 'चौरानवे');
add(95, 'panchanve', 'पंचानवे', 'पचानवे'); add(96, 'chhiyanve', 'छियानवे'); add(97, 'sattanve', 'सत्तानवे'); add(98, 'atthanve', 'अट्ठानवे');
add(99, 'ninyanve', 'निन्यानवे');


// Bengali numbers: Bengali script, Latin, and the Devanagari spellings a Hindi recognizer writes for them.
const BN: [number, string[]][] = [
  [1,['এক']],[2,['দুই','dui','दुई']],[3,['তিন','तिन']],[4,['চার']],[5,['পাঁচ']],[6,['ছয়','chhoy','छय','छोय']],[7,['সাত','शात']],
  [8,['আট','aat','आट']],[9,['নয়','noy','नय','नोय']],[10,['দশ','dosh','दश','दोश']],[11,['এগারো','egaro','एगारो']],[12,['বারো','baro','बारो']],
  [13,['তেরো','tero','तेरो']],[14,['চোদ্দ','choddo','चोद्दो','चोद्दा']],[15,['পনেরো','ponero','पोनेरो','पनेरो']],[16,['ষোলো','ষোল','sholo','शोलो','सोलो']],
  [17,['সতেরো','shotero','शोतेरो','सतेरो']],[18,['আঠারো','atharo','आठारो','आठारोह','आठधारो']],[19,['উনিশ','unish','उनिश']],[20,['কুড়ি','kuri','कुड़ि','कुड़ी']],
  [21,['একুশ','ekush','एकुश']],[22,['বাইশ','baish','बाइश']],[23,['তেইশ','teish','तेइश']],[24,['চব্বিশ','chobbish','चोब्बिश','चब्बिश']],
  [25,['পঁচিশ','pochish','पोचिश','पंचिश']],[26,['ছাব্বিশ','chhabbish','छाब्बिश']],[27,['সাতাশ','shatash','शाताश','साताश']],[28,['আটাশ','atash','आटाश']],
  [29,['ঊনত্রিশ','unotrish','उनोत्रिश']],[30,['ত্রিশ','তিরিশ','trish','tirish','त्रिश','तिरिश']],[31,['একত্রিশ','ektrish','एकत्रिश']],
  [32,['বত্রিশ','botrish','बोत्रिश','बत्रिश']],[33,['তেত্রিশ','tetrish','तेत्रिश']],[34,['চৌত্রিশ','choutrish','चौत्रिश']],
  [35,['পঁয়ত্রিশ','poytrish','पोयत्रिश','पैंत्रिश']],[36,['ছত্রিশ','chhotrish','छत्रिश']],[37,['সাঁইত্রিশ','shaitrish','साइत्रिश','शाइत्रिश']],
  [38,['আটত্রিশ','attrish','आटत्रिश']],[39,['ঊনচল্লিশ','unochollish','उनचल्लिश','उनोचल्लिश']],[40,['চল্লিশ','chollish','चल्लिश','चोल्लिश']],
  [41,['একচল্লিশ','ekchollish','एकचल्लिश']],[42,['বিয়াল্লিশ','biyallish','बियाल्लिश']],[43,['তেতাল্লিশ','tetallish','तेताल्लिश']],
  [44,['চুয়াল্লিশ','chuyallish','चुयाल्लिश']],[45,['পঁয়তাল্লিশ','poytallish','पोयताल्लिश']],[46,['ছেচল্লিশ','chhechollish','छेचल्लिश']],
  [47,['সাতচল্লিশ','satchollish','सातचल्लिश']],[48,['আটচল্লিশ','atchollish','आटचल्लिश']],[49,['ঊনপঞ্চাশ','unoponchash','उनपंचाश']],[50,['পঞ্চাশ','ponchash','पंचाश','पोंचाश']],
];
for (const [v, names] of BN) add(v, ...names.map(n => n.normalize('NFC').replace(/़/g, '')));

// Words that are also ordinary Hindi/English words: "do" (give / do), "saath" (with), "sat".
export const WEAK = new Set(['do', 'दो', 'saath', 'sat', 'ath', 'no']);
/** Verb stems before "do"/"दो" that make it the verb ("hata do" = remove it), not the number two. */
export const VERB_BEFORE_DO = new Set(['hata', 'likh', 'kar', 'de', 'bata', 'rakh', 'laga', 'bana', 'badha', 'badhaa', 'ghata', 'ghataa', 'mila',
  'dikha', 'nikal', 'nikaal', 'chhod', 'chod', 'bhej', 'sil', 'kaat', 'kat', 'mod', 'mor', 'jod', 'jor', 'daal', 'dal', 'lagwa', 'banwa', 'suna', 'samjha',
  'hatwa', 'likhwa', 'cancel', 'delete', 'remove', 'hataa', 'likha', 'chadha', 'utaar', 'utar', 'khol', 'band', 'save', 'sev',
  'हटा', 'लिख', 'कर', 'दे', 'बता', 'रख', 'लगा', 'बना', 'बढ़ा', 'बढा', 'घटा', 'मिला', 'दिखा', 'निकाल', 'छोड़', 'छोड', 'भेज', 'सिल', 'काट', 'मोड़',
  'मोड', 'जोड़', 'जोड', 'डाल', 'सुना', 'समझा', 'हटवा', 'लिखवा', 'खोल', 'बंद', 'उतार', 'चढ़ा', 'सेव']);

export const MULT: Record<string, number> = { sau: 100, hundred: 100, 'सौ': 100, hazaar: 1000, hazar: 1000, hajar: 1000, thousand: 1000, 'हजार': 1000, 'हज़ार': 1000 };
export const PREFIX: Record<string, number> = { saade: 0.5, saadhe: 0.5, sade: 0.5, sadhe: 0.5, 'साढ़े': 0.5, 'साढे': 0.5, sava: 0.25, sawa: 0.25, 'सवा': 0.25, paune: -0.25, pone: -0.25, pauney: -0.25, 'पौने': -0.25, 'সাড়ে': 0.5, 'শাড়ে': 0.5, 'शाड़े': 0.5, 'शाडे': 0.5, 'সোয়া': 0.25, 'সওয়া': 0.25, 'शोया': 0.25, 'सोया': 0.25, 'পৌনে': -0.25 };
export const STANDALONE: Record<string, number> = { dedh: 1.5, derh: 1.5, 'डेढ़': 1.5, 'डेढ': 1.5, dhai: 2.5, dhaai: 2.5, 'ढाई': 2.5, aadha: 0.5, adha: 0.5, half: 0.5, 'आधा': 0.5 };
const POINT = new Set(['point', 'dashamlav', 'dashmlav', 'दशमलव', 'पॉइंट', 'पॉइंट्स', 'पोइंट']);
const HALF_SUFFIX = [['aur', 'aadha'], ['aur', 'adha'], ['and', 'a', 'half'], ['and', 'half'], ['half'], ['aadha'], ['और', 'आधा'], ['आधा']];
const QUARTER_SUFFIX = [['and', 'a', 'quarter'], ['and', 'one', 'quarter'], ['and', '1', 'quarter'], ['quarter'], ['pauna']];
// “14 and three quarters” = 14.75 (checked before the quarter forms, which it starts like).
const THREE_QUARTER_SUFFIX = [['and', 'three', 'quarters'], ['and', 'three', 'quarter'], ['and', '3', 'quarters'], ['and', '3', 'quarter'], ['three', 'quarters'], ['three', 'quarter']];

// A Hindi transcriber can write an English number in Devanagari (“थर्टी टू”).
const englishTens:Record<string,number> = {twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90,
  'ट्वेंटी':20,'ट्वेन्टी':20,'थर्टी':30,'फोर्टी':40,'फिफ्टी':50,'सिक्स्टी':60,'सेवेंटी':70,'एटी':80,'नाइंटी':90};
const englishUnits:Record<string,number> = {one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,
  'वन':1,'टू':2,'थ्री':3,'फोर':4,'फाइव':5,'सिक्स':6,'सेवन':7,'एट':8,'नाइन':9};
Object.assign(WORDS,englishTens,englishUnits);
function isDigits(s: string) { return /^\d+(\.\d+)?$/.test(s); }
function base(s: string): number | undefined {
  if (isDigits(s)) return parseFloat(s);
  if (s in WORDS) return WORDS[s];
  return undefined;
}

function matchSeq(tokens: string[], i: number, seqs: string[][]): number {
  for (const seq of seqs) {
    if (seq.every((w, k) => tokens[i + k] === w)) return seq.length;
  }
  return 0;
}

/** Folds number phrases in a token list into numeric tokens. Non-number tokens pass through. */
export function foldNumbers(tokens: string[]): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < tokens.length) {
    const w = tokens[i];
    let value: number | undefined;
    let used = 0;
    let weak = false;

    if (Object.hasOwn(englishTens,w) && Object.hasOwn(englishUnits,tokens[i+1])) {
      value = englishTens[w] + englishUnits[tokens[i+1]]; used=2;
    } else if (w in PREFIX && i + 1 < tokens.length) {
      const b = base(tokens[i + 1]) ?? STANDALONE[tokens[i + 1]];
      if (b !== undefined) { value = b + PREFIX[w]; used = 2; }
      // “सवा सौ” = 125, “पौने हज़ार” = 750: the multiplier below scales 1¼ / ¾.
      else if (tokens[i + 1] in MULT) { value = 1 + PREFIX[w]; used = 1; }
    } else if (w in STANDALONE && !(w === 'half' || w === 'aadha' || w === 'adha' || w === 'आधा')) {
      value = STANDALONE[w]; used = 1;
    } else if (w in MULT && (i === 0 || base(tokens[i - 1]) === undefined)) {
      value = 1; used = 0; // bare "sau rupaye" = 100, "hazaar" = 1000; multiplier applied below
    } else if ((w === 'do' || w === 'दो') && i > 0 && VERB_BEFORE_DO.has(tokens[i - 1]) && base(tokens[i + 1] ?? '') === undefined
      && !(tokens[i + 1] in MULT) && !(tokens[i + 1] in PREFIX)) {
      // "hata do", "likh do", "kar do" at the end of a phrase: the verb "do" (give/do), never the number 2 (seen live:
      // "blouse hata do" → बाजू 2). Before a number ("likh do 30") the weak 2 is kept and dropped by the reader as before.
      out.push({ t: w }); i += 1; continue;
    } else {
      const b = base(w);
      if (b !== undefined) { value = b; used = 1; weak = WEAK.has(w); }
    }

    if (value === undefined) {
      out.push({ t: w });
      i += 1;
      continue;
    }

    let j = i + used;
    // multipliers: "do sau", "dhai sau", "ek hazaar do sau", "12 sau"
    if (tokens[j] in MULT) {
      value *= MULT[tokens[j]]; j += 1; weak = false;
      if (value >= 1000) {
        const b2 = base(tokens[j] ?? '');
        if (b2 !== undefined && tokens[j + 1] in MULT && MULT[tokens[j + 1]] === 100) { value += b2 * 100; j += 2; }
        else if (b2 !== undefined && b2 < 100 && !(tokens[j + 1] in MULT)) { value += b2; j += 1; }
      }
    } else {
      // "34 point 5", "34 dashamlav paanch"
      if (POINT.has(tokens[j]) && base(tokens[j + 1] ?? '') !== undefined) {
        const d = tokens[j + 1];
        const dv = base(d)!;
        const digits = isDigits(d) ? d.length : String(dv).length;
        value = value + dv / Math.pow(10, digits); j += 2; weak = false;
      } else {
        const h = matchSeq(tokens, j, HALF_SUFFIX);
        const tq = h ? 0 : matchSeq(tokens, j, THREE_QUARTER_SUFFIX);
        const q = h || tq ? 0 : matchSeq(tokens, j, QUARTER_SUFFIX);
        if (h) { value += 0.5; j += h; weak = false; }
        else if (tq) { value += 0.75; j += tq; weak = false; }
        else if (q) { value += 0.25; j += q; weak = false; }
        // “चौंतीस साढ़े” (the fraction heard after the number, often at a cut): 34.5. Only when no number follows,
        // so “चौंतीस, साढ़े पैंतीस” stays a correction to 35.5.
        else if (tokens[j] in PREFIX && PREFIX[tokens[j]] > 0 && !weak
          && base(tokens[j + 1] ?? '') === undefined && STANDALONE[tokens[j + 1] ?? ''] === undefined && !(tokens[j + 1] in MULT)) {
          value += PREFIX[tokens[j]]; j += 1;
        }
      }
    }
    out.push({ t: tokens.slice(i, j).join(' '), n: Math.round(value * 100) / 100, weak });
    i = j;
  }
  return out;
}

/** Joins split digit groups into a 10-digit Indian mobile number token if present ("98260 12345"). */
export function joinPhone(tokens: string[]): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    if (/^\d+$/.test(tokens[i])) {
      let j = i, s = '';
      while (j < tokens.length && /^\d+$/.test(tokens[j]) && (s + tokens[j]).length <= 12) { s += tokens[j]; j++; }
      const phone = s.replace(/^(91|0)(?=[6-9]\d{9}$)/, '');
      if (j - i >= 2 && /^[6-9]\d{9}$/.test(phone)) { out.push('ph:' + phone); i = j; continue; }
      if (/^[6-9]\d{9}$/.test(phone)) { out.push('ph:' + phone); i = j; continue; }
    }
    out.push(tokens[i]); i++;
  }
  return out;
}
