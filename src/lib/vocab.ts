// Vocabulary for tailors speaking Hindi, English or Hinglish (Latin or Devanagari script).
// Every list is lowercase and normalised (see normalize() in parse.ts): nukta removed, ँ → ं.

export type FieldKey =
  | 'chest' | 'upper_chest' | 'waist' | 'hip' | 'shoulder' | 'length'
  | 'sleeve_length' | 'sleeve_round' | 'armhole' | 'neck_front' | 'neck_back' | 'neck'
  | 'bottom' | 'thigh' | 'knee' | 'calf' | 'wrist' | 'point' | 'collar';

export interface FieldDef { key: FieldKey; en: string; hi: string; syn: string[] }

// Longest synonyms are matched first, so "gala aage" wins over "gala".
export const FIELDS: FieldDef[] = [
  { key: 'upper_chest', en: 'Upper chest', hi: 'ऊपरी छाती', syn: ['upper chest', 'upar chhati', 'upar chati', 'ऊपर छाती', 'ऊपरी छाती', 'अपर चेस्ट'] },
  { key: 'chest', en: 'Chest', hi: 'छाती', syn: ['chest', 'bust', 'chhati', 'chati', 'chaati', 'chhaati', 'seena', 'sina', 'छाती', 'सीना', 'चेस्ट', 'बस्ट', 'छाति', 'चाती', 'शाती', 'छात्री', 'छाती की गोलाई', 'सीने की गोलाई', 'बुक', 'buk', 'বুক', 'বুকের মাপ'] },
  { key: 'waist', en: 'Waist', hi: 'कमर', syn: ['waist', 'kamar', 'kammar', 'कमर', 'वेस्ट', 'वेस्ट साइज', 'कोमर', 'komor', 'কোমর', 'कमर की गोलाई', 'কোমরের মাপ'] },
  { key: 'hip', en: 'Hip', hi: 'हिप', syn: ['hip', 'hips', 'seat', 'kulha', 'हिप', 'हिप्स', 'सीट', 'कूल्हा', 'कुल्हा', 'seat ki golai', 'seat golai', 'सीट की गोलाई', 'सीट गोलाई', 'सिटकी गोलाई', 'सिटकी गुलाई', 'सिटकी गोला', 'शिर्की गोला', 'सीट का घेरा', 'हिप की गोलाई', 'সিট', 'সিটের মাপ', 'হিপ', 'शिट्की गुला', 'शिटकी गुला', 'सिट्की गुला', 'सिटकी गुला', 'शिटकी गोलाई', 'सिट्की गोलाई', 'शिट्की गोला', 'सिट्की गोला', 'सीट की गुलाई', 'सीट गुलाई', 'शीट की गोलाई', 'सीट की गोला'] },
  { key: 'shoulder', en: 'Shoulder', hi: 'कंधा', syn: ['shoulder', 'kandha', 'kandhe', 'teera', 'tira', 'कंधा', 'कंधे', 'तीरा', 'शोल्डर', 'कांध', 'काँध', 'kandh', 'কাঁধ'] },
  { key: 'sleeve_round', en: 'Sleeve round', hi: 'बाजू गोलाई', syn: ['sleeve round', 'baju golai', 'bazu golai', 'baju gol', 'bicep', 'biceps', 'बाजू गोलाई', 'बाजू गोल', 'स्लीव राउंड', 'बाइसेप', 'बाहे की गोलाई', 'बांह की गोलाई', 'हाथ की गोलाई', 'হাতার মুহুরি'] },
  { key: 'sleeve_length', en: 'Sleeve length', hi: 'बाजू', syn: ['sleeve length', 'बाजू की लम्बाई', 'बाजू की लंबाई', 'आस्तीन की लंबाई', 'baju ki lambai', 'sleeve', 'sleeves', 'baju', 'bazu', 'aastin', 'astin', 'aasteen', 'बाजू', 'बाज़ू', 'आस्तीन', 'स्लीव', 'स्लीव लेंथ', 'बाहे', 'बांह', 'बाँह', 'बाहें', 'बाहु', 'हाता', 'hata', 'bahe', 'baanh', 'হাতা', 'হাতার ঝুল', 'हाथ की लंबाई'] },
  { key: 'armhole', en: 'Armhole', hi: 'मुड्ढा', syn: ['armhole', 'arm hole', 'armhol', 'mudda', 'muddha', 'मुड्ढा', 'मुढ्ढा', 'आर्महोल', 'आर्म होल', 'बगल', 'bogol', 'বগল'] },
  { key: 'neck_front', en: 'Front neck', hi: 'आगे गला', syn: ['front neck', 'neck front', 'gala aage', 'aage gala', 'aage ka gala', 'gala front', 'आगे गला', 'गला आगे', 'आगे का गला', 'फ्रंट नेक'] },
  { key: 'neck_back', en: 'Back neck', hi: 'पीछे गला', syn: ['back neck', 'neck back', 'gala peeche', 'peeche gala', 'piche gala', 'peeche ka gala', 'पीछे गला', 'गला पीछे', 'पीछे का गला', 'बैक नेक'] },
  { key: 'collar', en: 'Collar', hi: 'कॉलर', syn: ['collar', 'kollar', 'कॉलर', 'कालर'] },
  { key: 'neck', en: 'Neck', hi: 'गला', syn: ['neck', 'gala', 'गला', 'नेक', 'गोला', 'gola', 'গলা'] },
  { key: 'length', en: 'Length', hi: 'लंबाई', syn: ['length', 'full length', 'lambai', 'lambaai', 'lamba', 'लंबाई', 'लम्बाई', 'लेंथ', 'पूरी लंबाई', 'पूरी लम्बाई', 'पुरी लंबाई', 'puri lambai', 'झूल', 'jhul', 'ঝুল', 'লম্বা'] },
  { key: 'bottom', en: 'Bottom (mohri)', hi: 'मोहरी', syn: ['bottom', 'mohri', 'mori', 'मोहरी', 'मोरी', 'बॉटम', 'मुहुरी', 'मुहरी', 'muhuri', 'মুহুরি', 'বটম', 'बटम', 'बोटम'] },
  { key: 'thigh', en: 'Thigh', hi: 'जांघ', syn: ['thigh', 'jangh', 'jaangh', 'जांघ', 'जाँघ', 'थाई', 'उरु', 'উরু', 'ঊরু'] },
  { key: 'knee', en: 'Knee', hi: 'घुटना', syn: ['knee', 'ghutna', 'ghutne', 'घुटना', 'घुटने', 'नी', 'हांटु', 'হাঁটু'] },
  { key: 'calf', en: 'Calf', hi: 'पिंडली', syn: ['calf', 'pindli', 'पिंडली', 'काफ'] },
  { key: 'wrist', en: 'Wrist', hi: 'कलाई', syn: ['wrist', 'kalai', 'कलाई', 'रिस्ट'] },
  { key: 'point', en: 'Apex point', hi: 'पॉइंट', syn: ['apex', 'dart point', 'apex point', 'एपेक्स', 'डार्ट पॉइंट'] },
];

export interface GarmentDef { key: string; en: string; hi: string; syn: string[]; fields: FieldKey[] }

// `fields` = what a tailor usually takes for this garment (used for "missing" hints, never forced).
export const GARMENTS: GarmentDef[] = [
  { key: 'blouse', en: 'Blouse', hi: 'ब्लाउज़', syn: ['blouse', 'blouz', 'ब्लाउज', 'ब्लाउज़'], fields: ['chest', 'waist', 'shoulder', 'length', 'sleeve_length', 'sleeve_round', 'armhole', 'neck_front', 'neck_back'] },
  { key: 'kurti', en: 'Kurti', hi: 'कुर्ती', syn: ['kurti', 'kurtee', 'कुर्ती'], fields: ['chest', 'waist', 'hip', 'shoulder', 'length', 'sleeve_length', 'armhole', 'neck_front'] },
  { key: 'kurta', en: 'Kurta', hi: 'कुर्ता', syn: ['kurta', 'कुर्ता'], fields: ['chest', 'waist', 'hip', 'shoulder', 'length', 'sleeve_length', 'neck'] },
  { key: 'salwar', en: 'Salwar', hi: 'सलवार', syn: ['salwar', 'shalwar', 'सलवार', 'शलवार'], fields: ['waist', 'hip', 'length', 'bottom'] },
  { key: 'churidar', en: 'Churidar', hi: 'चूड़ीदार', syn: ['churidar', 'chudidar', 'चूड़ीदार', 'चूडीदार'], fields: ['waist', 'hip', 'length', 'thigh', 'knee', 'calf', 'bottom'] },
  { key: 'palazzo', en: 'Palazzo', hi: 'प्लाज़ो', syn: ['palazzo', 'plazo', 'प्लाजो', 'प्लाज़ो', 'पलाज़ो'], fields: ['waist', 'hip', 'length', 'bottom'] },
  { key: 'pant', en: 'Pant', hi: 'पैंट', syn: ['pant', 'pants', 'trouser', 'trousers', 'पैंट', 'पेंट', 'ट्राउज़र'], fields: ['waist', 'hip', 'length', 'thigh', 'knee', 'bottom'] },
  { key: 'shirt', en: 'Shirt', hi: 'शर्ट', syn: ['shirt', 'kameez', 'शर्ट', 'कमीज़', 'कमीज'], fields: ['chest', 'waist', 'shoulder', 'length', 'sleeve_length', 'collar'] },
  { key: 'lehenga', en: 'Lehenga', hi: 'लहंगा', syn: ['lehenga', 'lehnga', 'lahanga', 'लहंगा', 'लहँगा'], fields: ['waist', 'hip', 'length'] },
  { key: 'petticoat', en: 'Petticoat', hi: 'पेटीकोट', syn: ['petticoat', 'peticot', 'पेटीकोट', 'साया'], fields: ['waist', 'length'] },
  { key: 'frock', en: 'Frock', hi: 'फ्रॉक', syn: ['frock', 'फ्रॉक', 'फ्राक'], fields: ['chest', 'waist', 'length', 'shoulder', 'sleeve_length'] },
  { key: 'gown', en: 'Gown', hi: 'गाउन', syn: ['gown', 'गाउन'], fields: ['chest', 'waist', 'hip', 'shoulder', 'length', 'sleeve_length', 'armhole'] },
  { key: 'suit', en: 'Suit', hi: 'सूट', syn: ['suit', 'सूट'], fields: ['chest', 'waist', 'hip', 'shoulder', 'length', 'sleeve_length', 'bottom'] },
  { key: 'sherwani', en: 'Sherwani', hi: 'शेरवानी', syn: ['sherwani', 'शेरवानी'], fields: ['chest', 'waist', 'hip', 'shoulder', 'length', 'sleeve_length', 'collar'] },
];

export const WEEKDAYS: Record<string, number> = {
  sunday: 0, ravivar: 0, itwar: 0, itvaar: 0, 'रविवार': 0, 'इतवार': 0, 'संडे': 0,
  monday: 1, somvar: 1, somwar: 1, 'सोमवार': 1, 'मंडे': 1,
  tuesday: 2, mangalvar: 2, mangalwar: 2, 'मंगलवार': 2, 'ट्यूसडे': 2,
  wednesday: 3, budhvar: 3, budhwar: 3, 'बुधवार': 3, 'वेडनेसडे': 3,
  thursday: 4, guruvar: 4, guruwar: 4, brihaspativar: 4, 'गुरुवार': 4, 'बृहस्पतिवार': 4, 'थर्सडे': 4,
  friday: 5, shukravar: 5, shukrawar: 5, 'शुक्रवार': 5, 'फ्राइडे': 5,
  saturday: 6, shanivar: 6, shaniwar: 6, 'शनिवार': 6, 'सैटरडे': 6,
};

export const META = {
  price: ['price', 'daam', 'dam', 'rate', 'charge', 'charges', 'keemat', 'kimat', 'silai', 'silayi', 'stitching', 'total', 'दाम', 'रेट', 'कीमत', 'चार्ज', 'सिलाई', 'प्राइस', 'टोटल'],
  advance: ['advance', 'adv', 'agrim', 'jama', 'एडवांस', 'अग्रिम', 'जमा', 'एडवांस्ड'],
  delivery: ['delivery', 'deliver', 'dena hai', 'chahiye', 'tak', 'डिलीवरी', 'डिलिवरी', 'डेलिवरी', 'डिलेवरी', 'देना है', 'चाहिए', 'तक'],
  phone: ['phone', 'mobile', 'number', 'फोन', 'मोबाइल', 'नंबर'],
  name: ['naam', 'name', 'customer', 'grahak', 'नाम', 'कस्टमर', 'ग्राहक'],
  note: ['note', 'design', 'notes', 'नोट', 'डिज़ाइन', 'डिजाइन'],
  rupee: ['rupaye', 'rupay', 'rupees', 'rupee', 'rs', 'रुपये', 'रुपए', 'रूपए', 'रुपया'],
};

export const RELATIVE_DAYS: Record<string, number> = {
  aaj: 0, today: 0, 'आज': 0,
  kal: 1, tomorrow: 1, 'कल': 1,
  parso: 2, parson: 2, 'परसों': 2, 'परसो': 2,
  narso: 3, 'नरसों': 3,
};

export const CONFIRM_WORDS = ['theek', 'thik', 'theek hai', 'thik hai', 'haan', 'han', 'ha', 'sahi', 'sahi hai', 'ok', 'okay', 'yes', 'done', 'save', 'save karo', 'हाँ', 'हां', 'ठीक', 'ठीक है', 'सही', 'सही है', 'ओके', 'बिल्कुल', 'सेव', 'सेव करो', 'likh do', 'likh lo', 'likho', 'write it', 'write', 'लिख दो', 'लिख लो', 'लिखो', 'लिख दीजिए', 'लिख लीजिए', 'लिख दीजिये', 'रख लो', 'हाँ जी', 'जी हाँ'];
export const DENY_WORDS = ['nahi', 'nahin', 'galat', 'no', 'wrong', 'नहीं', 'नही', 'गलत', 'ग़लत'];
export const FINISH_WORDS = ['ho gaya', 'bas', 'khatam', 'finish', 'bas itna', 'हो गया', 'बस', 'खत्म', 'ख़त्म', 'बस इतना'];
export const REMOVE_WORDS = ['hatao', 'hata do', 'remove', 'delete', 'mitao', 'हटाओ', 'हटा दो', 'मिटाओ', 'डिलीट'];
export const LOOKUP_WORDS = ['ka naap', 'ki naap', 'ke naap', 'naap dikhao', 'ka order', 'ki details', 'ka measurement', 'का नाप', 'की नाप', 'के नाप', 'नाप दिखाओ', 'का ऑर्डर', 'का आर्डर'];
export const FILLERS = ['um', 'umm', 'uh', 'hmm', 'acha', 'achha', 'accha', 'matlab', 'toh', 'to', 'aur', 'and', 'ji', 'hai', 'hain', 'ka', 'ki', 'ke', 'inch', 'inches', 'inchi', 'इंच', 'अच्छा', 'मतलब', 'तो', 'और', 'जी', 'है', 'हैं', 'का', 'की', 'के'];
