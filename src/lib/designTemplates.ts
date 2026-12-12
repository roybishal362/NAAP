import type { Design } from './catalogue.ts';
import type { Lang } from './format.ts';
import type { Requirements } from './requirements.ts';

interface Template {
  code: string;
  garment: string;
  name: [string, string];
  brief: [string, string];
  requirements: Requirements;
}

// Codes are printed on fitting slips and must remain stable as the library grows.
const templates: Template[] = [
  {
    code: 'BL-01', garment: 'blouse', name: ['Paan neck · princess cut', 'पान गला · प्रिंसेस कट'],
    brief: ['Shape the front neckline to a leaf point. Run the princess seams from the armholes through the bust.', 'आगे पान के आकार का गला बनाएँ। प्रिंसेस सिलाई आर्महोल से बस्ट पॉइंट होकर नीचे लें।'],
    requirements: { neckShape: 'paan', bodiceCut: 'princess' },
  },
  {
    code: 'BL-02', garment: 'blouse', name: ['Boat neck · elbow sleeve', 'बोट नेक · कोहनी तक बाजू'],
    brief: ['Keep the neckline wide and shallow. Finish the straight sleeves at the elbow.', 'गला चौड़ा और कम गहरा रखें। सीधी बाजू कोहनी तक रखें।'],
    requirements: { neckShape: 'boat', sleeve: 'elbow', sleeveShape: 'straight' },
  },
  {
    code: 'BL-03', garment: 'blouse', name: ['Square neck · dori back', 'चौकोर गला · डोरी बैक'],
    brief: ['Square the front corners. Tie the back neckline with a dori.', 'आगे गले के कोने चौकोर रखें। पीछे गले पर डोरी लगाएँ।'],
    requirements: { neckShape: 'square', backStyle: 'dori' },
  },
  {
    code: 'BL-04', garment: 'blouse', name: ['Round neck · puff sleeve', 'गोल गला · पफ बाजू'],
    brief: ['Gather the short sleeve at the crown and finish its edge with a band.', 'छोटी बाजू की टोपी पर चुन्नट दें और नीचे पट्टी लगाएँ।'],
    requirements: { neckShape: 'round', sleeve: 'short', sleeveShape: 'puff' },
  },
  {
    code: 'BL-05', garment: 'blouse', name: ['Sleeveless darted blouse', 'बिना बाजू का डार्ट ब्लाउज़'],
    brief: ['Shape the waist with darts. Bind the armholes and leave the shoulder width to the fitting.', 'कमर पर डार्ट दें। आर्महोल पर पट्टी लगाएँ और कंधे की चौड़ाई नाप के हिसाब से रखें।'],
    requirements: { sleeve: 'sleeveless', bodiceCut: 'darts' },
  },
  {
    code: 'KT-01', garment: 'kurti', name: ['Straight slit kurti', 'साइड चाक वाली सीधी कुर्ती'],
    brief: ['Keep both side seams straight. Leave side slits and mark their starting height at the fitting.', 'दोनों साइड सीधी रखें। चाक की शुरुआत की ऊँचाई फिटिंग पर तय करें।'],
    requirements: { bodiceCut: 'straight' },
  },
  {
    code: 'KT-02', garment: 'kurti', name: ['Panelled Anarkali', 'कलीदार अनारकली'],
    brief: ['Join flared panels below the fitted upper body. Match the hem after joining the panels.', 'फिटेड चोली के नीचे घेर वाली कलियाँ जोड़ें। कलियाँ जुड़ने के बाद दामन बराबर करें।'],
    requirements: { bodiceCut: 'panel' },
  },
  {
    code: 'KR-01', garment: 'kurta', name: ['Band-collar kurta', 'बैंड कॉलर कुर्ता'],
    brief: ['Set a short centre-front button placket below the band collar. Keep side slits at the hem.', 'बैंड कॉलर के नीचे छोटी बटन पट्टी बनाएँ। दामन पर दोनों तरफ चाक रखें।'],
    requirements: { collarStyle: 'band', sleeve: 'full', fastening: 'buttons' },
  },
  {
    code: 'SW-01', garment: 'salwar', name: ['Pleated salwar', 'चुन्नट वाली सलवार'],
    brief: ['Gather the fullness at the waist and narrow each leg into a finished ankle band.', 'कमर पर चुन्नट दें और नीचे पायंचे पर पट्टी लगाएँ।'],
    requirements: { waistband: 'drawstring', hemShape: 'tapered' },
  },
  {
    code: 'CH-01', garment: 'churidar', name: ['Gathered-ankle churidar', 'चूड़ीदार मोहरी'],
    brief: ['Taper from the knee and allow extra length below the calf for ankle folds.', 'घुटने से नीचे पायंचा पतला करें और मोहरी की चूड़ियों के लिए अतिरिक्त लंबाई रखें।'],
    requirements: { hemShape: 'gathered', waistband: 'drawstring' },
  },
  {
    code: 'PZ-01', garment: 'palazzo', name: ['Wide-leg palazzo', 'चौड़े पायंचे का प्लाज़ो'],
    brief: ['Cut a wide leg from hip to hem. Fit the elastic waistband before closing the casing.', 'कूल्हे से दामन तक पायंचा चौड़ा रखें। कमर की पट्टी बंद करने से पहले इलास्टिक की फिटिंग लें।'],
    requirements: { hemShape: 'wide', waistband: 'elastic' },
  },
  {
    code: 'TR-01', garment: 'pant', name: ['Flat-front trousers', 'सपाट फ्रंट वाली पैंट'],
    brief: ['Keep the front free of pleats. Set side pockets and a fixed waistband.', 'आगे प्लीट न दें। साइड जेब और पक्का कमरबंद लगाएँ।'],
    requirements: { waistband: 'fixed', hemShape: 'straight' },
  },
  {
    code: 'SH-01', garment: 'shirt', name: ['Point-collar shirt', 'नुकीले कॉलर की शर्ट'],
    brief: ['Set a point collar on a stand. Finish the long sleeves with button cuffs.', 'स्टैंड पर नुकीला कॉलर लगाएँ। लंबी बाजू के नीचे बटन वाले कफ़ लगाएँ।'],
    requirements: { collarStyle: 'point', sleeve: 'full', cuffs: 'yes', fastening: 'buttons' },
  },
  {
    code: 'SH-02', garment: 'shirt', name: ['Camp-collar shirt', 'कैंप कॉलर शर्ट'],
    brief: ['Cut an open, flat collar and short sleeves. Keep the hem straight.', 'खुला चपटा कॉलर, छोटी बाजू और सीधा दामन रखें।'],
    requirements: { collarStyle: 'camp', sleeve: 'short', cuffs: 'no', fastening: 'buttons' },
  },
  {
    code: 'LH-01', garment: 'lehenga', name: ['Panelled lehenga', 'कलीदार लहंगा'],
    brief: ['Join tapered panels around the waistband. Balance the flare and level the hem at fitting.', 'कमरबंद के चारों तरफ कलियाँ जोड़ें। फिटिंग पर घेर और दामन बराबर करें।'],
    requirements: { waistband: 'drawstring' },
  },
  {
    code: 'LH-02', garment: 'lehenga', name: ['Lined bridal lehenga', 'अस्तर वाला दुल्हन का लहंगा'],
    brief: ['Cut the lining separately from the outer skirt. Mark the border placement before finishing the hem.', 'अस्तर और ऊपरी लहंगा अलग काटें। दामन पूरा करने से पहले बॉर्डर की जगह तय करें।'],
    requirements: { lining: 'yes', waistband: 'fixed' },
  },
  {
    code: 'PT-01', garment: 'petticoat', name: ['Panelled drawstring petticoat', 'नाड़े वाला कलीदार पेटीकोट'],
    brief: ['Cut flared panels with a drawstring casing. Set the hem just above the sari edge.', 'घेर वाली कलियाँ और नाड़े की पट्टी रखें। लंबाई साड़ी के किनारे से थोड़ी ऊपर रखें।'],
    requirements: { waistband: 'drawstring' },
  },
  {
    code: 'FR-01', garment: 'frock', name: ['Gathered-waist frock', 'चुन्नट वाली फ्रॉक'],
    brief: ['Gather a full skirt onto the waist seam. Check the bodice length at the fitting.', 'कमर की सिलाई पर चुन्नट वाली स्कर्ट जोड़ें। फिटिंग पर चोली की लंबाई देखें।'],
    requirements: { neckShape: 'round' },
  },
  {
    code: 'GN-01', garment: 'gown', name: ['Princess-seam gown', 'प्रिंसेस कट गाउन'],
    brief: ['Shape the fitted bodice with princess seams and fit the concealed zip before levelling the skirt.', 'चोली पर प्रिंसेस कट दें। स्कर्ट की लंबाई बराबर करने से पहले छिपी ज़िप की फिटिंग लें।'],
    requirements: { bodiceCut: 'princess', fastening: 'zip' },
  },
  {
    code: 'SU-01', garment: 'suit', name: ['Single-breasted two-piece', 'सिंगल ब्रेस्टेड टू-पीस'],
    brief: ['Pair a notch-lapel jacket with matching trousers. Mark the button stance during fitting.', 'नॉच लैपल जैकेट के साथ उसी कपड़े की पैंट रखें। फिटिंग पर सामने बटन की जगह तय करें।'],
    requirements: { collarStyle: 'notch', sleeve: 'full', fastening: 'buttons' },
  },
  {
    code: 'PJ-01', garment: 'pyjama', name: ['Straight drawstring pyjama', 'सीधा नाड़े वाला पायजामा'],
    brief: ['Keep the legs straight and leave enough room at the ankle. Thread a drawstring through the waist.', 'पायंचे सीधे रखें और मोहरी पर खुलाव दें। कमर की पट्टी में नाड़ा डालें।'],
    requirements: { waistband: 'drawstring', hemShape: 'straight' },
  },
  {
    code: 'CT-01', garment: 'coat', name: ['Notch-lapel blazer', 'नॉच लैपल ब्लेज़र'],
    brief: ['Roll the lapels to the top button. Mark the pocket height with the jacket on.', 'लैपल का रोल ऊपर वाले बटन तक रखें। जैकेट पहनाकर जेब की ऊँचाई तय करें।'],
    requirements: { collarStyle: 'notch', sleeve: 'full', lining: 'yes' },
  },
  {
    code: 'WC-01', garment: 'waistcoat', name: ['Nehru waistcoat', 'नेहरू जैकेट'],
    brief: ['Set a band collar on a sleeveless body. Align the centre-front button row.', 'बिना बाजू की जैकेट पर बैंड कॉलर लगाएँ। आगे की बटन पट्टी सीधी रखें।'],
    requirements: { collarStyle: 'band', fastening: 'buttons' },
  },
  {
    code: 'SF-01', garment: 'safari', name: ['Four-pocket safari', 'चार जेब सफ़ारी'],
    brief: ['Set two pairs of flap pockets on the jacket. Align the upper pocket flaps across the chest.', 'जैकेट पर फ्लैप वाली चार जेब लगाएँ। ऊपर की दोनों जेब एक ऊँचाई पर रखें।'],
    requirements: { collarStyle: 'camp', sleeve: 'short', fastening: 'buttons' },
  },
  {
    code: 'BG-01', garment: 'bandhgala', name: ['Jodhpuri bandhgala', 'जोधपुरी बंदगला'],
    brief: ['Set a close standing collar. Align the high button front and shape the waist at fitting.', 'खड़ा बंद कॉलर लगाएँ। ऊपर तक बटन की कतार रखें और फिटिंग पर कमर बैठाएँ।'],
    requirements: { collarStyle: 'band', fastening: 'buttons', sleeve: 'full' },
  },
  {
    code: 'SR-01', garment: 'sherwani', name: ['Long wedding sherwani', 'लंबी शादी की शेरवानी'],
    brief: ['Carry the button front down the long body. Leave side vents for walking and check the hem with the chosen shoes.', 'लंबी शेरवानी पर सामने बटन पट्टी रखें। चलने के लिए चाक दें और चुने हुए जूतों के साथ लंबाई देखें।'],
    requirements: { collarStyle: 'band', fastening: 'buttons', sleeve: 'full' },
  },
];

export function catalogueTemplates(lang: Lang): Design[] {
  const i = lang === 'hi' ? 1 : 0;
  return templates.map(template => ({
    code: template.code, garment: template.garment, title: template.name[i], description: template.brief[i],
    requirements: { ...template.requirements }, kind: 'offering', materials: [], updatedAt: 0,
    image: designImage(template.code),
  }));
}

/** Every template has a front-and-back picture (AI-made, eval/make_catalogue_images.py): `<CODE>.webp` for the page,
 *  `<CODE>-sm.webp` for cards. Static files, never copied into the shop's book. */
export function designImage(code: string): string | undefined {
  return templates.some(t => t.code === code) ? `/catalogue/designs/${code}.webp` : undefined;
}
export const smallImage = (image: string) => image.replace(/\.webp$/u, '-sm.webp');

/** The picture for an order's garment. Its catalogue design is saved as "CODE · title" (applyDesignToItem). */
export function imageForTitle(title?: string): string | undefined {
  return title ? designImage(title.split(' · ')[0]) : undefined;
}
