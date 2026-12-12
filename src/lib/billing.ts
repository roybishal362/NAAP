export interface Material {
  name: string;
  quantity: number;
  unit: string;
  rate: number;
}

export interface Studio {
  shopName: string;
  tailorName?: string;
  shopPhone?: string;
  shopAddress?: string;
}

export interface Contact {
  name: string;
  homeName?: string;
  phone?: string;
  address?: string;
  preferences?: string;
}

export interface Charges {
  price?: number;
  shipping?: number;
  advance?: number;
  materials?: Material[];
  /** Money received after the advance; a refund is negative. */
  payments?: { amount: number; at?: number }[];
}

const paise = (n: number) => Math.round(n * 100);

/** A rate per garment or a refund does not define the full order's stitching, shipping or deposit. */
export function needsOrderTotal(text:string) {
  return /[-−]\s*\d|(?:^|[\s,])(?:minus|negative|refund|reduced by|less than|each|apiece|(?:per|every|har|prati|हर|प्रति) (?:item|piece|garment|blouse|kurti|kurta|shirt|suit|jacket|pair|ब्लाउज|ब्लाउज़|कुर्ती|कुर्ता|शर्ट|पीस)s?|घटा(?:कर)?|प्रति (?:पीस|नग|कपड़ा)|हर (?:पीस|नग)|প্রতি পিস)(?=[\s,.;!?।]|$)/iu.test(text);
}

export function materialAmount(line: Material) {
  return Math.round(Math.round(line.quantity * 1000) * paise(line.rate) / 1000) / 100;
}

export function billTotals({ price, shipping, advance, materials = [], payments = [] }: Charges) {
  const cost = materials.reduce((sum, line) => sum + paise(materialAmount(line)), 0);
  const billed = price !== undefined || shipping !== undefined || materials.length > 0;
  const total = billed ? paise(price ?? 0) + paise(shipping ?? 0) + cost : undefined;
  const paid = paise(advance ?? 0) + payments.reduce((sum, p) => sum + paise(p.amount), 0);
  return { materialCost: cost / 100, total: total === undefined ? undefined : total / 100, paid: paid / 100,
    balance: total === undefined ? undefined : (total - paid) / 100 };
}

export const money = (amount: number) => '₹' + amount.toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 });

export function dialNumber(phone = '') {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (phone.trim().startsWith('+')) return digits;
  if (digits.length === 11 && digits.startsWith('0')) return '91' + digits.slice(1);
  return digits.length === 10 ? '91' + digits : digits;
}
