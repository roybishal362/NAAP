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
  advance?: number;
  materials?: Material[];
}

const paise = (n: number) => Math.round(n * 100);

export function materialAmount(line: Material) {
  return Math.round(Math.round(line.quantity * 1000) * paise(line.rate) / 1000) / 100;
}

export function billTotals({ price, advance, materials = [] }: Charges) {
  const cost = materials.reduce((sum, line) => sum + paise(materialAmount(line)), 0);
  const billed = price !== undefined || materials.length > 0;
  const total = billed ? paise(price ?? 0) + cost : undefined;
  return { materialCost: cost / 100, total: total === undefined ? undefined : total / 100,
    balance: total === undefined ? undefined : (total - paise(advance ?? 0)) / 100 };
}

export const money = (amount: number) => '₹' + amount.toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 });

export function dialNumber(phone = '') {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (phone.trim().startsWith('+')) return digits;
  if (digits.length === 11 && digits.startsWith('0')) return '91' + digits.slice(1);
  return digits.length === 10 ? '91' + digits : digits;
}
