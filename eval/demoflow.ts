// Replays the scripted demo through the conversation logic and prints what Naap says.
import { Conversation } from '../src/lib/conversation.ts';
import { emptyDraft } from '../src/lib/draft.ts';
const DEMO = ['Priya, blouse','chest 38, kamar 28','nahi, chest 34','haan likh do','umm kandha saade 14, matlab lambai 15, baju 11','haan','gala aage 7, gala peeche 9','theek hai','Friday delivery, silai 800, 200 advance','ho gaya','haan theek hai'];
const c = new Conversation('hi'); c.prev = { blouse: { chest: 34 } };
let d = emptyDraft(); let phase: 'listening'|'review' = 'listening';
for (const line of DEMO) {
  const s = c.hear(line, d, phase); d = s.draft;
  if (s.action === 'review') phase = 'review';
  const ask = phase === 'listening' ? c.prompt(d) : null;
  console.log(line.padEnd(48), s.action ?? '', s.say ?? '', ask ? '→ ' + ask : '');
}
console.log(JSON.stringify(d.items[0]), d.price, d.advance, d.delivery);
