// Book agent eval: questions/updates about orders ALREADY in the book, said in a call. Checks the orchestrator sends
// them to the book agent (and never the current order's phone/measurements), and the book agent's reading:
// action, name, list, status, amount, and the words that tell two same-name customers apart. Accounts 1 and 2 only.
//   node eval/agents/book.mts
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { keysFrom } from '../../api/ai/_llm.js';
import { runAgents } from '../../api/ai/_agents.js';

const env = parseEnv(readFileSync(new URL('../../.env', import.meta.url), 'utf8'));
const keys = keysFrom(n => n === 'GROQ_API_KEY_3' ? '' : env[n]?.trim());
type Want = { action: string; name?: string; which?: string; status?: string; amount?: number; detail?: RegExp; notBook?: boolean };
const CASES: [string, Want][] = [
  ['Meera ji ka kitna baaki hai', { action: 'balance', name: 'meera' }],
  ['Pinky ka lehenga tayyar ho gaya, message bhej do', { action: 'remind', name: 'pinky' }],
  ['aaj kiski kiski delivery hai', { action: 'list', which: 'due' }],
  ['kal ki delivery kaun kaun si hai', { action: 'list', which: 'tomorrow' }],
  ['kaun kaun se order late chal rahe hain', { action: 'list', which: 'late' }],
  ['Sunita ne 500 de diye UPI se', { action: 'pay', name: 'sunita', amount: 500 }],
  ['Rekha ka suit kab tak ho jayega', { action: 'status', name: 'rekha' }],
  ['Anjali ka blouse ready ho gaya', { action: 'set_status', name: 'anjali', status: 'ready' }],
  ['Kavita apna kurta le gayi', { action: 'set_status', name: 'kavita', status: 'delivered' }],
  ['aaj kitna paisa aaya', { action: 'money' }],
  ['Priya Rajendra Nagar wali ka kitna baaki hai', { action: 'balance', name: 'priya', detail: /rajendra/i }],
  ['Priya jiska number 417 pe khatam hota hai, uska blouse kahan tak pahuncha', { action: 'status', name: 'priya', detail: /417/ }],
  ['How much does Neha owe?', { action: 'balance', name: 'neha' }],
  ['Who is due this week?', { action: 'list', which: 'week' }],
  ['98301 23456', { action: '', notBook: true }],
  ['chhati chhattis, kamar battis', { action: '', notBook: true }],
];
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
let ok = 0;
for (const [q, want] of CASES) {
  const run = await runAgents({ q, asked: null, turns: [], garment: null, garments: [], today: '2026-12-13', lang: 'hi' }, keys).catch(e => ({ error: String(e) }));
  if ('error' in run || !run.route) { console.log('ERROR (busy)', q, 'error' in run ? run.error.slice(0, 80) : 'no route'); await sleep(4000); continue; }
  const routed = run.route.parts.some((p: { agent: string }) => p.agent === 'book');
  const b = run.out.book;
  const failed = run.trace.filter((t: { failed?: boolean; agent: string }) => t.failed).map((t: { agent: string }) => t.agent);
  if (failed.length) console.log('   (failed agents: ' + failed.join(',') + ')');
  const miss: string[] = [];
  if (want.notBook) { if (routed) miss.push('sent to book'); }
  else {
    if (!routed || !b) miss.push(`not routed to book (${run.route.parts.map((p: { agent: string }) => p.agent).join(',') || 'no parts'})`);
    else {
      if (b.action !== want.action) miss.push(`action ${b.action}`);
      if (want.name && !(b.name ?? '').toLowerCase().includes(want.name)) miss.push(`name ${b.name}`);
      if (want.which && b.which !== want.which) miss.push(`which ${b.which}`);
      if (want.status && b.status !== want.status) miss.push(`status ${b.status}`);
      if (want.amount && b.amount !== want.amount) miss.push(`amount ${b.amount}`);
      if (want.detail && !want.detail.test(b.detail ?? '')) miss.push(`detail ${b.detail}`);
    }
  }
  if (!miss.length) ok++;
  console.log(`${miss.length ? '✗' : '✓'} ${q}  →  ${b ? JSON.stringify({ a: b.action, n: b.name, w: b.which, s: b.status, amt: b.amount, d: b.detail }) : 'no book'} ${miss.join('; ')}`);
  await sleep(2500);
}
console.log(`\nbook: ${ok}/${CASES.length}`);
