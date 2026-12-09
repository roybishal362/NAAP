// Names follow the language of the screen: in English "प्रिया शर्मा" reads "Priya Sharma", in Hindi "Priya Sharma" reads
// "प्रिया शर्मा". Stored names are never changed; this only decides how they are shown. A dictionary of common names and words
// gives the usual spelling; anything else goes through the rules below (good, not perfect; the tailor can retype a name).
import { CONS as D_CONS, MATRAS as D_MATRAS, VIRAMA, VOWELS as D_VOWELS } from './translit.ts';
import type { Lang } from './format.ts';

const LEX: [string, string][] = [
  ['Priya', 'प्रिया'], ['Pooja', 'पूजा'], ['Puja', 'पूजा'], ['Sunita', 'सुनीता'], ['Anita', 'अनीता'], ['Kavita', 'कविता'], ['Babita', 'बबीता'],
  ['Rinki', 'रिंकी'], ['Pinki', 'पिंकी'], ['Guddi', 'गुड्डी'], ['Mousumi', 'मौसुमी'], ['Nisha', 'निशा'], ['Shabana', 'शबाना'], ['Sangeeta', 'संगीता'],
  ['Meena', 'मीना'], ['Seema', 'सीमा'], ['Reena', 'रीना'], ['Rekha', 'रेखा'], ['Geeta', 'गीता'], ['Sita', 'सीता'], ['Radha', 'राधा'], ['Lakshmi', 'लक्ष्मी'],
  ['Saraswati', 'सरस्वती'], ['Durga', 'दुर्गा'], ['Kamla', 'कमला'], ['Vimla', 'विमला'], ['Shanti', 'शांति'], ['Savita', 'सविता'], ['Sarita', 'सरिता'],
  ['Neha', 'नेहा'], ['Neelam', 'नीलम'], ['Poonam', 'पूनम'], ['Rani', 'रानी'], ['Rupa', 'रूपा'], ['Mamta', 'ममता'], ['Manju', 'मंजू'], ['Madhu', 'मधु'],
  ['Asha', 'आशा'], ['Usha', 'उषा'], ['Jyoti', 'ज्योति'], ['Sapna', 'सपना'], ['Swati', 'स्वाति'], ['Shweta', 'श्वेता'], ['Tanushree', 'तनुश्री'],
  ['Tanu', 'तनु'], ['Divya', 'दिव्या'], ['Anjali', 'अंजलि'], ['Aarti', 'आरती'], ['Kajal', 'काजल'], ['Komal', 'कोमल'], ['Payal', 'पायल'], ['Ritu', 'रितु'],
  ['Shobha', 'शोभा'], ['Suman', 'सुमन'], ['Sushma', 'सुषमा'], ['Tara', 'तारा'], ['Uma', 'उमा'], ['Zeenat', 'ज़ीनत'], ['Fatima', 'फ़ातिमा'], ['Ayesha', 'आयशा'],
  ['Shaista', 'शाइस्ता'], ['Rukhsar', 'रुख़सार'], ['Nazia', 'नाज़िया'], ['Sana', 'सना'], ['Noor', 'नूर'], ['Salma', 'सलमा'], ['Rubina', 'रुबीना'],
  ['Ramesh', 'रमेश'], ['Rahul', 'राहुल'], ['Mohan', 'मोहन'], ['Rafiq', 'रफ़ीक'], ['Imran', 'इमरान'], ['Salman', 'सलमान'], ['Amit', 'अमित'], ['Sunil', 'सुनील'],
  ['Anil', 'अनिल'], ['Vijay', 'विजय'], ['Sanjay', 'संजय'], ['Rajesh', 'राजेश'], ['Suresh', 'सुरेश'], ['Mahesh', 'महेश'], ['Dinesh', 'दिनेश'], ['Mukesh', 'मुकेश'],
  ['Ravi', 'रवि'], ['Raju', 'राजू'], ['Ajay', 'अजय'], ['Vikas', 'विकास'], ['Deepak', 'दीपक'], ['Rohit', 'रोहित'], ['Arjun', 'अर्जुन'], ['Karan', 'करण'],
  ['Mohammad', 'मोहम्मद'], ['Asif', 'आसिफ़'], ['Arif', 'आरिफ़'], ['Aslam', 'असलम'], ['Anwar', 'अनवर'], ['Babloo', 'बबलू'], ['Sonu', 'सोनू'], ['Monu', 'मोनू'],
  ['Sharma', 'शर्मा'], ['Verma', 'वर्मा'], ['Gupta', 'गुप्ता'], ['Singh', 'सिंह'], ['Kumar', 'कुमार'], ['Kumari', 'कुमारी'], ['Yadav', 'यादव'], ['Das', 'दास'],
  ['Devi', 'देवी'], ['Khan', 'खान'], ['Ansari', 'अंसारी'], ['Banerjee', 'बनर्जी'], ['Mondal', 'मंडल'], ['Mandal', 'मंडल'], ['Jha', 'झा'], ['Mishra', 'मिश्रा'],
  ['Pandey', 'पांडेय'], ['Tiwari', 'तिवारी'], ['Dubey', 'दुबे'], ['Patel', 'पटेल'], ['Shah', 'शाह'], ['Mehta', 'मेहता'], ['Joshi', 'जोशी'], ['Chauhan', 'चौहान'],
  ['Thakur', 'ठाकुर'], ['Rathore', 'राठौर'], ['Saxena', 'सक्सेना'], ['Agarwal', 'अग्रवाल'], ['Bose', 'बोस'], ['Sen', 'सेन'], ['Roy', 'रॉय'], ['Ghosh', 'घोष'],
  ['Chatterjee', 'चटर्जी'], ['Mukherjee', 'मुखर्जी'], ['Paul', 'पॉल'], ['Parveen', 'परवीन'], ['Begum', 'बेगम'], ['Bibi', 'बीबी'], ['Ji', 'जी'], ['Bhai', 'भाई'],
  ['Didi', 'दीदी'], ['Aunty', 'आंटी'], ['Ben', 'बेन'],
  // shop words
  ['Tailors', 'टेलर्स'], ['Tailor', 'टेलर'], ['Tailoring', 'टेलरिंग'], ['Boutique', 'बुटीक'], ['Fashion', 'फ़ैशन'], ['Fashions', 'फ़ैशन्स'], ['Designer', 'डिज़ाइनर'],
  ['Designers', 'डिज़ाइनर्स'], ['Collection', 'कलेक्शन'], ['Studio', 'स्टूडियो'], ['Creations', 'क्रिएशन्स'], ['Garments', 'गारमेंट्स'], ['Style', 'स्टाइल'],
  ['Ladies', 'लेडीज़'], ['Gents', 'जेंट्स'], ['Stitching', 'स्टिचिंग'], ['Centre', 'सेंटर'], ['Center', 'सेंटर'], ['Mart', 'मार्ट'], ['Sons', 'सन्स'],
  // small words in descriptors ("Guddi's mom", "near the water tank")
  ['ki', 'की'], ['ka', 'का'], ['ke', 'के'], ['mummy', 'मम्मी'], ['mamma', 'मम्मी'], ['bahu', 'बहू'], ['beti', 'बेटी'], ['papa', 'पापा'], ['wali', 'वाली'], ['wala', 'वाला'],
];
const toHi = new Map<string, string>(), toEn = new Map<string, string>();
for (const [l, d] of LEX) { toHi.set(l.toLowerCase(), d); if (!toEn.has(d)) toEn.set(d, l); }
// Alternate Hindi spellings that map to the same English word.
for (const [d, l] of [['बनर्जी', 'Banerjee'], ['बैनर्जी', 'Banerjee'], ['मंडल', 'Mondal'], ['टेलर्स', 'Tailors'], ['टेलर', 'Tailor'], ['बुटिक', 'Boutique'], ['डिजाइनर', 'Designer'], ['फैशन', 'Fashion'], ['सुनिता', 'Sunita'], ['पूजा', 'Pooja'], ['कुमारी', 'Kumari'], ['मम्मी', 'Mummy']] as const) toEn.set(d, l);

const DEV = /[ऀ-ॿ]/, LAT = /[A-Za-z]/;
const title = (w: string) => (w ? w[0].toUpperCase() + w.slice(1) : w);

// ---- Latin → Devanagari (fallback rules) ----
const CONS: [string, string][] = [['chh', 'छ'], ['ksh', 'क्ष'], ['kh', 'ख'], ['gh', 'घ'], ['ch', 'च'], ['jh', 'झ'], ['th', 'थ'], ['dh', 'ध'], ['ph', 'फ'], ['bh', 'भ'], ['sh', 'श'],
  ['k', 'क'], ['g', 'ग'], ['j', 'ज'], ['t', 'त'], ['d', 'द'], ['n', 'न'], ['p', 'प'], ['b', 'ब'], ['m', 'म'], ['y', 'य'], ['r', 'र'], ['l', 'ल'], ['v', 'व'], ['w', 'व'],
  ['s', 'स'], ['h', 'ह'], ['f', 'फ'], ['z', 'ज'], ['c', 'क'], ['q', 'क'], ['x', 'क्स']];
const VOW: [string, string, string][] = [['aa', 'आ', 'ा'], ['ee', 'ई', 'ी'], ['ii', 'ई', 'ी'], ['oo', 'ऊ', 'ू'], ['uu', 'ऊ', 'ू'], ['ai', 'ऐ', 'ै'], ['au', 'औ', 'ौ'], ['ou', 'औ', 'ौ'],
  ['a', 'अ', ''], ['i', 'इ', 'ि'], ['u', 'उ', 'ु'], ['e', 'ए', 'े'], ['o', 'ओ', 'ो']];
function wordToDevanagari(w: string): string {
  const s = w.toLowerCase();
  type Tok = { c?: string; v?: [string, string, string]; raw?: string };
  const toks: Tok[] = [];
  for (let i = 0; i < s.length;) {
    const v = VOW.find(([k]) => s.startsWith(k, i));
    if (v) { toks.push({ v }); i += v[0].length; continue; }
    const c = CONS.find(([k]) => s.startsWith(k, i));
    if (c) { toks.push({ c: c[1] }); i += c[0].length; continue; }
    toks.push({ raw: s[i] }); i++;
  }
  let out = '';
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i], nx = toks[i + 1], last = i === toks.length - 1;
    if (t.raw) { out += t.raw; continue; }
    if (t.v) { out += i === 0 || !toks[i - 1].c ? t.v[1] : ''; continue; }   // matra already added after its consonant
    out += t.c!;
    if (nx?.v) {
      const [k, , matra] = nx.v;
      // a final "a" after a consonant is the long vowel ("Priya" → प्रिया); a final "i" is long too ("Mousumi" → मौसुमी)
      out += nx === toks[toks.length - 1] && k === 'a' ? 'ा' : nx === toks[toks.length - 1] && k === 'i' ? 'ी' : matra;
      i++;
    } else if (nx?.c && !last) {
      if ((t.c === 'न' || t.c === 'म') && !'यरलवनम'.includes(nx.c![0])) out = out.slice(0, -1) + 'ं';   // Rinki → रिंकी
      else out += '्';
    }
  }
  return out;
}

// ---- Devanagari → Latin: syllable rules with Hindi schwa deletion (हेमलता → Hemlata, शबनम → Shabnam) ----
const SIGNS: Record<string, string> = { 'ं': 'n', 'ँ': 'n', 'ः': 'h' };
function devToLatin(w: string): string {
  type Syl = { c: string; v: string | null; inh: boolean; sign: string; virama: boolean };
  const syl: Syl[] = [];
  for (const ch of [...w.normalize('NFC').replace(/़/g, '')]) {
    const last = syl[syl.length - 1];
    if (ch in D_CONS) syl.push({ c: D_CONS[ch], v: null, inh: true, sign: '', virama: false });
    else if (ch in D_VOWELS) syl.push({ c: '', v: D_VOWELS[ch], inh: false, sign: '', virama: false });
    else if (ch === VIRAMA && last) { last.inh = false; last.virama = true; }
    else if (ch in SIGNS && last) last.sign += SIGNS[ch];
    else if (ch in D_MATRAS && last && !last.v) { last.v = D_MATRAS[ch]; last.inh = false; }
    else syl.push({ c: ch, v: '', inh: false, sign: '', virama: false });
  }
  // A word-final consonant is silent-ended in Hindi (कपूर → Kapoor-ish, not Kapoora).
  const tail = syl[syl.length - 1]; if (tail?.inh) tail.inh = false;
  // The inherent "a" is dropped in the middle of a word when a vowel sits before and after it (kam-la, not ka-ma-la).
  const hasVowel = (s?: Syl) => !!s && (s.inh || !!s.v);
  for (let i = 1; i < syl.length - 1; i++) {
    const s = syl[i];
    if (s.inh && !s.sign && hasVowel(syl[i - 1]) && (hasVowel(syl[i + 1]) || syl[i + 1].virama) && i + 1 < syl.length - 1 + 1 && !(i === syl.length - 2 && !syl[i + 1].v && !syl[i + 1].inh)) s.inh = false;
  }
  return syl.map((s) => s.c + (s.inh ? 'a' : s.v ?? '') + s.sign).join('');
}

// ---- dictionary first, then the rules ----
const cache = new Map<string, string>();
function word(w: string, lang: Lang): string {
  const key = lang + '|' + w;
  const hit = cache.get(key); if (hit !== undefined) return hit;
  let out = w;
  if (lang === 'en' && DEV.test(w)) {
    const lex = toEn.get(w.normalize('NFC'));
    out = lex ?? title(devToLatin(w));
  } else if (lang === 'hi' && LAT.test(w) && !DEV.test(w)) {
    const lex = toHi.get(w.toLowerCase());
    out = lex ?? wordToDevanagari(w);
  }
  cache.set(key, out);
  return out;
}

/** The name as it should read on a screen in `lang`. Digits, punctuation and spacing are kept. */
export function nm(name: string | undefined, lang: Lang): string {
  if (!name) return name ?? '';
  if (lang === 'en' ? !DEV.test(name) : !LAT.test(name)) return name;
  return name.replace(/[ऀ-ॿA-Za-z]+/g, (w) => word(w, lang));
}
