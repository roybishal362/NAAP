// "Pleat kya hai?" — tailoring words explained in one simple line, on the phone (no model, no wait). Then Naap repeats
// the question it was asking, so the fitting carries on.
import { normalize } from '../lib/parse.ts';

const TERMS: [RegExp, string, string][] = [
  [/pleat|प्लीट/u, 'प्लीट मतलब कमर के पास आगे कपड़े में डाली गई तह, जिससे पैंट थोड़ी खुली और आरामदार रहती है। बिना प्लीट वाली पैंट सीधी और फिटिंग वाली दिखती है।', 'A pleat is a fold sewn into the front of trousers at the waist, for more room. Flat front means no fold, a slimmer look.'],
  [/puri lambai|poori lambai|पूरी लंबाई/u, 'पूरी लंबाई मतलब कंधे से नीचे तक कपड़े की पूरी लंबाई।', 'Full length is the garment length from the shoulder to the hem.'],
  [/lambai|लंबाई|length/u, 'लंबाई मतलब कपड़ा ऊपर से नीचे तक कितना लंबा होगा।', 'Length is how long the garment is, top to bottom.'],
  [/mudd?h?a|मुड्ढा|मुड़्ढा|armhole/u, 'मुड्ढा मतलब बाजू का घेरा जहाँ बाजू कंधे से जुड़ती है, यानी आर्महोल।', 'Mudda is the armhole: the round where the sleeve joins the body.'],
  [/mohri|मोहरी/u, 'मोहरी मतलब पैंट या सलवार के नीचे, टखने के पास, पैर का घेरा।', 'Mohri is the round at the bottom of the trouser leg, near the ankle.'],
  [/lapel|लैपल/u, 'लैपल मतलब कोट के गले पर नीचे मुड़ा हुआ कॉलर वाला हिस्सा। नॉच लैपल में एक कट होता है, पीक लैपल ऊपर की ओर नुकीला।', 'A lapel is the folded collar flap of a coat. Notch has a small cut; peak points upward.'],
  [/vent|वेंट/u, 'वेंट मतलब कोट के पीछे नीचे का कट, जिससे बैठने-चलने में आराम रहता है। एक बीच में, या दो साइड में।', 'A vent is a slit at the back hem of a coat for easy movement: one centre or two side vents.'],
  [/breast|ब्रेस्ट/u, 'सिंगल ब्रेस्ट में बटन की एक लाइन होती है, डबल ब्रेस्ट में दो लाइन और कपड़ा आगे ज़्यादा चढ़ता है।', 'Single-breasted has one row of buttons; double-breasted has two and a wider overlap.'],
  [/astar|अस्तर|lining/u, 'अस्तर मतलब अंदर लगने वाला पतला कपड़ा, जिससे कपड़ा अच्छा बैठता है और चुभता नहीं।', 'Lining is the thin inner fabric that helps the garment sit well.'],
  [/inseam|इनसीम/u, 'इनसीम मतलब पैंट की अंदर वाली सिलाई, जांघ के जोड़ से टखने तक की लंबाई।', 'Inseam is the inside leg length, from the crotch to the ankle.'],
  [/rise|राइज़|राइज/u, 'राइज़ मतलब पैंट में कमर से जांघ के जोड़ तक की गहराई।', 'Rise is the depth of trousers from the waistband to the crotch.'],
  [/princess|प्रिंसेस/u, 'प्रिंसेस कट मतलब आगे ऊपर से नीचे तक लंबी सिलाई की लाइनें, जिससे ब्लाउज़ शरीर पर अच्छा फिट बैठता है।', 'Princess cut has long seams from top to bottom for a close fit.'],
  [/dori|डोरी/u, 'डोरी मतलब पीछे बाँधने वाली डोर, अक्सर लटकन के साथ।', 'Dori is a tie at the back, often with tassels.'],
  [/latkan|लटकन/u, 'लटकन मतलब डोरी के सिरे पर लगने वाले सजावटी फुंदने।', 'Latkan are decorative tassels at the ends of a tie.'],
  [/cup|कप/u, 'कप मतलब ब्लाउज़ के अंदर सिला पैड, जिससे अलग ब्रा की ज़रूरत नहीं रहती।', 'Cups are pads sewn inside a blouse.'],
  [/paan|pan gala|पान/u, 'पान गला मतलब पान के पत्ते जैसा, नीचे नुकीला गला।', 'A paan neck is shaped like a betel leaf, pointed at the bottom.'],
  [/curve|कर्व/u, 'कर्व मतलब कपड़े की सिलाई में गोलाई, जिससे कपड़ा शरीर की बनावट पर बैठता है।', 'A curve is the rounded line of a seam that follows the body.'],
  [/dart|डार्ट/u, 'डार्ट मतलब कपड़े में छोटी नुकीली सिलाई, जिससे कमर या छाती पर फिटिंग आती है।', 'A dart is a small pointed fold sewn in for shape at the waist or bust.'],
  [/gola|golai|गोलाई|round/u, 'गोलाई मतलब किसी हिस्से का पूरा घेरा, जैसे बाजू की गोलाई।', 'Round means the full circumference, like the sleeve round.'],
  [/kali|कली/u, 'कली मतलब कुर्ते या लहंगे में जोड़े गए तिकोने टुकड़े, जिससे घेर बढ़ता है।', 'Kali are panels added to a kurta or lehenga for more flare.'],
  [/jangh|जांघ|thigh/u, 'जांघ मतलब पैंट में जांघ का घेरा।', 'Thigh is the round of the upper leg.'],
  [/plit|pleet|plits|प्लिट|प्लीट्स/u, 'प्लीट मतलब कमर के पास आगे कपड़े में डाली गई तह, जिससे पैंट थोड़ी खुली और आरामदार रहती है। बिना प्लीट वाली पैंट सीधी और फिटिंग वाली दिखती है।', 'A pleat is a fold sewn into the front of trousers at the waist, for more room. Flat front means no fold, a slimmer look.'],
  [/cuff|cuf\b|kaf\b|कफ़|कफ|कफ्फ/u, 'कफ़ मतलब शर्ट की बाजू के नीचे का पट्टी वाला हिस्सा, जिसमें बटन लगता है। वो कलाई पर कसा रहता है।', 'A cuff is the band at the end of a shirt sleeve, usually with a button, that fits around the wrist.'],
  [/collar|kalar|कॉलर|कालर|कौलर/u, 'कॉलर मतलब शर्ट या कुर्ते में गले के चारों ओर लगने वाली पट्टी या मुड़ा हुआ कपड़ा।', 'A collar is the band or folded fabric around the neck of a shirt or kurta.'],
  [/placket|प्लैकेट|पट्टी/u, 'प्लैकेट मतलब शर्ट या कुर्ते के आगे बटन वाली लंबी पट्टी।', 'A placket is the strip down the front of a shirt or kurta that holds the buttons.'],
  [/yoke|योक/u, 'योक मतलब शर्ट या ब्लाउज़ में कंधों के ऊपर लगा अलग कपड़े का टुकड़ा, जिससे कपड़ा कंधे पर ठीक बैठता है।', 'A yoke is the fitted panel across the shoulders of a shirt or blouse.'],
  [/\bhem\b|हेम|घेर/u, 'हेम मतलब कपड़े के नीचे का मुड़ा हुआ किनारा, जिसे सिल दिया जाता है।', 'A hem is the folded and stitched bottom edge of a garment.'],
  [/neckline|neck|गला|गले/u, 'गला मतलब कपड़े में गर्दन के पास का कट, जैसे गोल गला, वी गला या पान गला।', 'The neckline is the shape of the cut around the neck, such as round, V or paan.'],
  [/sleeve|baju|bahi|आस्तीन|बाजू/u, 'बाजू या आस्तीन मतलब हाथ को ढकने वाला हिस्सा। लंबी, कोहनी तक या छोटी हो सकती है।', 'The sleeve covers the arm: it can be full, elbow-length or short.'],
  [/piping|पाइपिंग/u, 'पाइपिंग मतलब किनारे पर लगी पतली रंगीन पट्टी या डोरी, जो सजावट और मज़बूती देती है।', 'Piping is a thin coloured cord or strip along an edge, for decoration and strength.'],
  [/lace|लेस/u, 'लेस मतलब किनारे पर लगाई जाने वाली सजावटी जाली या बॉर्डर।', 'Lace is a decorative net-like border added along an edge.'],
  [/patiala|पटियाला/u, 'पटियाला सलवार में नीचे बहुत सारी चुन्नटें होती हैं, इसलिए वो काफ़ी खुली और घेरदार रहती है।', 'A Patiala salwar has many pleats and is very loose and full.'],
  [/flap|फ्लैप/u, 'फ्लैप मतलब जेब के ऊपर लगा ढक्कन जैसा कपड़े का टुकड़ा।', 'A flap is the small cover of fabric over a pocket.'],
  [/chest|chhati|छाती/u, 'छाती का नाप मतलब छाती के सबसे चौड़े हिस्से का पूरा घेरा।', 'Chest is the full round of the widest part of the chest.'],
  [/waist|kamar|कमर/u, 'कमर का नाप मतलब कमर के सबसे पतले हिस्से का पूरा घेरा।', 'Waist is the full round of the narrowest part of the waist.'],
  [/hip|हिप|कूल्हा/u, 'हिप का नाप मतलब कूल्हों के सबसे चौड़े हिस्से का पूरा घेरा।', 'Hip is the full round of the widest part of the hips.'],
  [/shoulder|kandha|कंधा|कंधे/u, 'कंधे का नाप मतलब एक कंधे के किनारे से दूसरे कंधे के किनारे तक की दूरी।', 'Shoulder is the distance from one shoulder edge to the other.'],
];
const ASKING = /\b(?:kya hai|kya hota|kya hoti|kya hote|kya matlab|matlab kya|kise kehte|kisko kehte|what is|what are|what's|meaning)\b|क्या है|क्या होता|क्या होती|क्या मतलब|मतलब क्या|किसे कहते/iu;

/** A simple explanation when she asks what a tailoring word means, else undefined. */
export function explainTerm(text: string, lang: 'hi' | 'en' | 'bn'): string | undefined {
  if (!ASKING.test(text) || text.length > 120 || /\d/u.test(text)) return undefined;
  const t = normalize(text);
  const hit = TERMS.find(([re]) => re.test(t) || re.test(text.toLowerCase()));
  return hit ? (lang === 'en' ? hit[2] : hit[1]) : undefined;
}

/** A question that asks what a word means but is not in the list (the cloud explains it). Returns the word(s) asked about. */
export function unknownTermQuestion(text: string): string | undefined {
  if (!ASKING.test(text) || text.length > 70 || /\d/u.test(text)) return undefined;
  const w = text.replace(ASKING, ' ').replace(/[?।.,!]/gu, ' ').trim().split(/\s+/u).filter(x => !/^(?:hai|hain|hota|hoti|hote|ka|ki|ke|ye|yeh|is|the|a|है|हैं|होता|होती|का|की|के|ये|यह|bhai|ji|जी)$/iu.test(x));
  return w.length >= 1 && w.length <= 3 ? w.join(' ') : undefined;
}
