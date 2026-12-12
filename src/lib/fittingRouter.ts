import { spokenChoices } from './requirements.ts';
import { reviewableClause } from './fittingNotes.ts';
import { normalize } from './parse.ts';
import { FIELDS, META } from './vocab.ts';

export type Specialist = 'measurements' | 'design' | 'billing';

const terms = (words: string[]) => new Set(words.map(normalize).filter(Boolean));
const measures = terms(FIELDS.flatMap(field => [field.en, field.hi, ...field.syn]));
const charges = terms([...META.price, ...META.advance, ...META.shipping, 'rupees', 'bill', 'payment', 'deposit', 'material cost', 'रुपये', 'बिल']);
const design = terms([...spokenChoices.flatMap(([, ,aliases])=>aliases),'sleeve', 'sleeves', 'neckline', 'pleat', 'pleats', 'lining', 'lace', 'pocket', 'pockets', 'collar', 'embroidery', 'border', 'fabric', 'cloth', 'zip', 'zipper', 'design', 'pattern', 'princess cut', 'dori', 'अस्तर', 'लेस', 'जेब', 'कपड़ा', 'डिजाइन', 'डिज़ाइन', 'बॉर्डर', 'कढ़ाई', 'बाजू', 'गला', 'आस्तीन']);
function mentions(line: string, aliases: Set<string>) {
  for (const alias of aliases) if (line.includes(' ' + alias + ' ')) return true;
  return false;
}

/** A clause may belong to several roles. Unrelated clauses never enter a specialist request. */
export function routeFittingClause(text: string): Specialist[] {
  const line = ' ' + normalize(text) + ' ';
  const roles: Specialist[] = [];
  if (mentions(line, measures)) roles.push('measurements');
  if (mentions(line, design)) roles.push('design');
  if (mentions(line, charges) || text.includes('₹')) roles.push('billing');
  return roles;
}

export function specialistJobs(clauses: string[]) {
  const jobs = new Map<Specialist, string[]>();
  for (const segment of clauses) for (const clause of segment.split(/[,;।]+/u).map(s=>s.trim()).filter(s=>s && reviewableClause(s))) for (const role of routeFittingClause(clause)) {
    const parts = jobs.get(role) ?? [];
    parts.push(clause);
    jobs.set(role, parts);
  }
  return Array.from(jobs, ([role, parts]) => ({ role, text: parts.join(' ').trim() }));
}
