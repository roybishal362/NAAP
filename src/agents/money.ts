// Money talk while she serves the customer: "total kitna hua?", "advance kitna doge?", "silai kitni?".
// "Kitna doge?" is said to the CUSTOMER, so Naap does not answer it: it waits and takes the next number as the advance
// (or price). "Total kitna hua?" is asked of Naap: it reads out each garment's price and the total.
import { money } from '../lib/billing.ts';
import { spokenGarment } from '../lib/format.ts';
import type { Draft } from '../lib/draft.ts';

const ASK = /(?:kitna|kitni|kitne|कितना|कितनी|कितने|how much)/iu;
const TOTAL = /(?:total|kul|कुल|poora|pura|पूरा|saara|sara|सारा|sab milake|सब मिलाके|hisab|हिसाब|bill|बिल|banta|बनता|bana|बना|hua|हुआ)/iu;
const ADV = /(?:advance|advanc|एडवांस|अग्रिम|pehle|पहले|bayana|बयाना)/iu;
const PRICE = /(?:silai|सिलाई|rate|रेट|price|dam|दाम|charge|मज़दूरी|majdoori)/iu;

export interface MoneyTalk { line: string; expect?: 'advance' | 'price' }

export function moneyTalk(text: string, d: Draft, lang: 'hi' | 'en' | 'bn'): MoneyTalk | undefined {
  const t = text.trim();
  if (!t || t.length > 80 || /[0-9०-९]/u.test(t) || !ASK.test(t)) return undefined;
  const hi = lang !== 'en';
  if (ADV.test(t)) return { line: hi ? 'ठीक है, एडवांस बताइए।' : 'Okay, tell me the advance.', expect: 'advance' };
  if (PRICE.test(t) && !TOTAL.test(t.replace(PRICE, ''))) return { line: hi ? 'ठीक है, सिलाई बताइए।' : 'Okay, tell me the stitching price.', expect: 'price' };
  if (TOTAL.test(t)) {
    const priced = d.items.filter(x => x.garment && x.price !== undefined);
    const total = d.price;
    if (total === undefined) return { line: hi ? 'अभी दाम नहीं लिखा। सिलाई कितनी लेंगे?' : 'No price written yet. What is the stitching price?', expect: 'price' };
    const parts = priced.length > 1 ? priced.map(x => `${spokenGarment(x.garment!, hi ? 'hi' : 'en')} ${money(x.price!)}`).join(', ') : '';
    const adv = d.advance !== undefined ? (hi ? `, एडवांस ${money(d.advance)}, बाकी ${money(Math.max(0, total - d.advance))}` : `, advance ${money(d.advance)}, balance ${money(Math.max(0, total - d.advance))}`) : '';
    return { line: hi ? `${parts ? parts + '। ' : ''}कुल ${money(total)}${adv}।` : `${parts ? parts + '. ' : ''}Total ${money(total)}${adv}.` };
  }
  return undefined;
}
