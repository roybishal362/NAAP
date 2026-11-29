/**
 * Scores ASR transcripts through the real app parser (fittingPhrase + applyParse) against corpus truth.
 * Usage: node eval/score.ts eval/corpus.json eval/out/<run>.json [--show]
 */
import { readFileSync } from 'node:fs';
import { fittingPhrase, type FittingContext } from '../src/lib/dictation.ts';

type Truth = Record<string, number>;
interface Case { kind: string; text: string; then?: string; truth: Truth }
const corpus: Case[] = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const run = JSON.parse(readFileSync(process.argv[3], 'utf8'));
const show = process.argv.includes('--show');

function measure(texts: string[]) {
  const got: Truth = {};
  let ctx: FittingContext = { item: 0 };
  for (const t of texts) {
    if (!t.trim()) continue;
    const r = fittingPhrase(t, ctx, false);
    for (const it of r.result.items) Object.assign(got, it.measurements);
    if (r.next) ctx = { ...ctx, ...r.next };
  }
  return got;
}

const byKind: Record<string, [number, number]> = {};
const fails: string[] = [];
corpus.forEach((c, i) => {
  const id = String(i).padStart(3, '0');
  const texts = [run.rows[id]?.text ?? ''];
  if (c.then) texts.push(run.rows[id + 'b']?.text ?? '');
  const got = measure(texts);
  const ok = JSON.stringify(Object.entries(got).sort()) === JSON.stringify(Object.entries(c.truth).sort());
  const k = (byKind[c.kind] ??= [0, 0]); k[1]++; if (ok) k[0]++;
  if (!ok) fails.push(`${id} [${c.kind}] said "${c.text}${c.then ? ' | ' + c.then : ''}" heard "${texts.join(' | ')}" got ${JSON.stringify(got)} want ${JSON.stringify(c.truth)}`);
});
const total = Object.values(byKind).reduce((a, [o, n]) => [a[0] + o, a[1] + n], [0, 0]);
console.log(run.config.join('/'), `exact ${total[0]}/${total[1]} (${Math.round(100 * total[0] / total[1])}%)`,
  Object.entries(byKind).map(([k, [o, n]]) => `${k} ${o}/${n}`).join('  '));
if (show) for (const f of fails) console.log('  ✗ ' + f);
