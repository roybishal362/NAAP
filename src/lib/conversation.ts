// The fitting conversation: what each recognized phrase does to the slip, and what Naap says back.
// Pure logic (no React, no audio), shared by the order screen and the end-to-end voice tests.
//
// How Naap behaves while the tailor measures:
//  • Every heard value goes on the slip at once, marked as not yet checked.
//  • Naap never talks over her. Only when she pauses does it read back what it heard since the last check:
//    “छाती चौंतीस, कमर अट्ठाईस। लिख दूँ?”
//  • “हाँ / ठीक / लिख दो” approves. “नहीं, तीस” fixes the last value read back. “कमर तीस” replaces just that one.
//  • Carrying on with the next measurement counts as approval, so she is never made to answer twice.
//  • A value that looks wrong (far from last visit, unusual size, out of proportion) is asked about on its own.
import { answerName, fittingPhrase, isNoise, type FittingContext } from './dictation.ts';
import { applyParse, type Draft } from './draft.ts';
import { findIssue, issuePrompt, issueTag, type CheckIssue } from './check.ts';
import type { Measurements, ParseResult } from './parse.ts';
import type { FieldKey } from './vocab.ts';
import { fieldLabel, spokenNum, type Lang } from './format.ts';

export type Phase = 'listening' | 'review';
export interface Heard { item: number; key: FieldKey; value: number; prev?: number }
export interface Step {
  draft: Draft;
  changed: string[];
  /** "idx.key" of the value that just landed, for the landing animation. */
  landed?: string;
  /** The phrase was about measurements; the screen updates its “heard” hints. */
  mentioned: boolean;
  heardValue?: number;
  awaitingField?: FieldKey;
  repeat: boolean;
  action?: 'save' | 'review' | 'reopen' | 'lookup';
  lookupName?: string;
  /** Say this right away (a reply to a direct question, never during measuring). */
  say?: string;
  /** Values the tailor approved in this step, as "idx.key". */
  confirmed?: string[];
  /** A question was heard (“would full sleeves cost more?”). Nothing changed; this is what it would set, offered as one tap. */
  proposal?: { text: string; result: ParseResult; change?: { item: number; key: FieldKey; from: number; to: number } };
}

const LOWER = new Set(['pant', 'pyjama', 'salwar', 'churidar', 'palazzo', 'lehenga', 'petticoat']);
const QUESTION: Record<Lang, string[]> = { hi: ['लिख दूँ?', 'सही है?', 'लिख लूँ?'], en: ['Shall I write that?', 'Is that right?', 'Write it down?'] };
export const NAME_QUESTION: Record<Lang, string> = { hi: 'किसका ऑर्डर है?', en: 'Whose order is this?' };
const tag = (h: { item: number; key: FieldKey }) => `${h.item}.${h.key}`;

export class Conversation {
  context: FittingContext = { item: 0 };
  /** Values heard since the last read-back, oldest first. */
  pending: Heard[] = [];
  /** The read-back Naap has spoken and is waiting on. */
  asked: Heard[] | null = null;
  /** A suspicious value under question (Naap Check). */
  issue: CheckIssue | null = null;
  issueSpoken = false;
  /** Values approved by the tailor: "idx.key=value". */
  readonly approved = new Set<string>();
  /** Naap Check answers ("garment.key.value") the tailor already confirmed. */
  readonly accepted = new Set<string>();
  prev: Record<string, Measurements> = {};
  private asks = 0;
  private idle = 0;
  private askedFor?: FieldKey;
  /** “किसका ऑर्डर है?” is asked once per order, when she finishes without naming the customer. */
  private nameAsked = false;
  nameOpen = false;
  /** What Naap said last. If the mic hears it back (speaker echo), it must not answer Naap's own question. */
  lastSaid = '';
  lang: Lang;
  constructor(lang: Lang) { this.lang = lang; }

  isApproved(d: Draft, item: number, key: FieldKey) {
    const v = d.items[item]?.measurements[key];
    return v !== undefined && this.approved.has(`${item}.${key}=${v}`);
  }

  private approve(d: Draft, list: Heard[]) {
    const out: string[] = [];
    for (const h of list) {
      const v = d.items[h.item]?.measurements[h.key];
      if (v === undefined) continue;
      this.approved.add(`${h.item}.${h.key}=${v}`);
      out.push(tag(h));
    }
    return out;
  }

  /** Handle one recognized phrase. */
  hear(text: string, draft: Draft, phase: Phase, hasName = Boolean(draft.customerName)): Step {
    const d = draft;
    // Recognizer noise (“धन्यवाद”, “प्रस्तुति प्रस्तुति” for a silent or noisy clip) never touches the slip.
    if (isNoise(text) || this.isEcho(text)) return { draft: d, changed: [], mentioned: false, repeat: false };
    if (this.context.item !== d.active) this.context = { item: d.active };
    const { result: r, next, measurementMentioned, repeatLast, unassignedValue, relative, relativeChange, proposal } = fittingPhrase(text, this.context, hasName);
    const step: Step = { draft: d, changed: [], mentioned: false, repeat: false };
    if (proposal && phase !== 'review') { step.proposal = { text, result: proposal }; return step; }
    if (relative && phase === 'listening') {
      // A change by an amount, on a value already on the slip (a repeat fit, or one taken earlier): proposed, never applied.
      const from = relativeChange && d.items[d.active]?.measurements[relativeChange.key];
      const to = relativeChange && from !== undefined ? Math.round((from + relativeChange.delta) * 4) / 4 : undefined;
      if (relativeChange && from !== undefined && to !== undefined && to > 0) {
        const result = structuredClone(r);
        result.items = [{ measurements: { [relativeChange.key]: to } }]; result.lastMeasurement = relativeChange.key; result.intent = 'order'; result.warnings = [];
        step.proposal = { text, result, change: { item: d.active, key: relativeChange.key, from, to } };
        return step;
      }
      step.say = this.lang === 'hi' ? 'पूरा नाप बोलिए, जैसे लंबाई उनतालीस' : 'Say the full measurement, like length thirty-nine';
      return step;
    }

    // Naap just asked whose order it is: a bare name (“प्रिया”, “Priya ji”) answers it.
    if (this.nameOpen && phase === 'listening') {
      this.nameOpen = false;
      const skip = r.intent === 'deny' || /(?:रहने दो|छोड़ो|छोड़िए|बाद में|पता नहीं|skip|rehne do|chhodo|baad me|later)/u.test(text);
      const name = r.intent === 'finish' || skip ? undefined : r.name ?? answerName(text);
      if (name || skip || r.intent === 'finish') {
        if (name) { step.draft = { ...structuredClone(d), customerName: name }; step.changed = ['name']; }
        step.action = 'review';
        return step;
      }
    }

    if (repeatLast && phase === 'listening') {
      const last = this.asked?.at(-1) ?? this.pending.at(-1);
      const key = last?.key ?? this.context.field;
      const value = key ? d.items[d.active]?.measurements[key] : undefined;
      if (key && value !== undefined) {
        this.pending = this.pending.filter(p => p.key !== key);
        this.asked = null;
        this.issue = { kind: 'heard', item: d.active, key, value }; this.issueSpoken = false;
        return step;
      }
    }
    step.mentioned = measurementMentioned || r.items.some(it => it.garment);
    step.heardValue = step.mentioned ? unassignedValue : undefined;
    if (next) this.context = { item: d.active, ...next };
    else if (r.warnings.includes('unassigned-number') || r.items.some(it => it.garment || it.requirements) || r.price !== undefined || r.advance !== undefined || r.delivery) this.context = { item: d.active };
    step.awaitingField = this.context.awaiting ? this.context.field : undefined;
    step.repeat = r.warnings.includes('unassigned-number') || measurementMentioned && !next && (r.intent === 'order' || r.intent === 'empty') && !r.name && !r.price && !r.phone && !r.delivery && !r.notes && r.advance === undefined && !r.items.some(i => i.garment || i.requirements);

    const answering = Boolean(this.issue || this.asked) || phase === 'review';
    const relevant = next || measurementMentioned || r.name || r.notes || r.price !== undefined || r.advance !== undefined || r.delivery || r.phone
      || r.items.some(i => i.garment || i.requirements) || ['finish', 'lookup', 'remove'].includes(r.intent)
      || (r.intent === 'confirm' || r.intent === 'deny') && answering;
    // A measurement name waits for its value only for the next couple of phrases, not across unrelated talk.
    if (!relevant && this.context.awaiting && ++this.idle >= 2) { this.context = { item: d.active }; step.awaitingField = undefined; }
    if (relevant) this.idle = 0;
    if (!relevant || unassignedValue !== undefined) return step;

    // A Naap Check question is open: "haan" accepts, "nahi" reverts.
    if (phase !== 'review' && this.issue && (r.intent === 'confirm' || r.intent === 'deny')) {
      const open = this.issue;
      this.issue = null;
      if (r.intent === 'confirm') {
        this.accepted.add(issueTag(d, open));
        step.confirmed = this.approve(d, [open]);
        this.pending = this.pending.filter(p => tag(p) !== tag(open));
        return step;
      }
      step.draft = this.revert(d, open);
      step.changed = [tag(open)];
      step.say = this.lang === 'hi' ? `${fieldLabel(open.key, 'hi')} फिर से बोलिए` : `Say the ${fieldLabel(open.key, 'en').toLowerCase()} again`;
      return step;
    }

    // A read-back is open.
    if (phase !== 'review' && this.asked && (r.intent === 'confirm' || r.intent === 'deny')) {
      const asked = this.asked;
      this.asked = null;
      if (r.intent === 'confirm') { step.confirmed = this.approve(d, asked); return step; }
      if (asked.length === 1) {
        step.draft = this.revert(d, asked[0]);
        step.changed = [tag(asked[0])];
        step.say = this.lang === 'hi' ? `${fieldLabel(asked[0].key, 'hi')} फिर से बोलिए` : `Say the ${fieldLabel(asked[0].key, 'en').toLowerCase()} again`;
      } else {
        // Keep the values; she names the one to change ("कमर तीस") and the rest stay.
        this.pending = asked;
        step.say = this.lang === 'hi' ? 'कौन सा नाप बदलूँ?' : 'Which one should I change?';
      }
      return step;
    }

    switch (r.intent) {
      case 'confirm':
        if (phase === 'review') step.action = 'save';
        return step;
      case 'deny':
        if (phase === 'review') { step.action = 'reopen'; step.say = this.lang === 'hi' ? 'ठीक है, बताइए क्या बदलना है' : 'Okay, tell me what to change'; }
        return step;
      case 'finish':
        if (phase !== 'review') {
          this.pending = []; this.asked = null;
          const measured = d.items.some(i => i.garment || Object.keys(i.measurements).length);
          if (!d.customerName && measured && !this.nameAsked) {
            this.nameAsked = this.nameOpen = true;
            step.say = this.lang === 'hi' ? NAME_QUESTION.hi : NAME_QUESTION.en;
            return step;
          }
          step.action = 'review';
        }
        return step;
      case 'lookup':
        if (r.lookupName) { step.action = 'lookup'; step.lookupName = r.lookupName; }
        return step;
      case 'empty':
        return step;
      default:
        return this.apply(d, r, phase, step);
    }
  }

  /** The tailor tapped a proposal (“पूरी बाजू लगाएँ?”): apply what the question would have set, the normal way. */
  acceptProposal(d: Draft, p: { result: ParseResult }, phase: Phase): Step {
    const step: Step = { draft: d, changed: [], mentioned: true, repeat: false };
    return this.apply(d, structuredClone(p.result), phase, step);
  }

  private apply(d: Draft, r: ParseResult, phase: Phase, step: Step): Step {
    // Lower-body garments have no neck: “गोला / गुला” there is the seat round (सीट की गोलाई).
    for (const it of r.items) {
      const garment = it.garment ?? d.items[d.active]?.garment;
      if (garment && LOWER.has(garment) && it.measurements.neck !== undefined && it.measurements.hip === undefined) {
        it.measurements.hip = it.measurements.neck; delete it.measurements.neck;
        if (r.lastMeasurement === 'neck') r.lastMeasurement = 'hip';
      }
    }
    const { draft: nd, changed } = applyParse(d, r);
    this.context.item = nd.active;
    step.draft = nd; step.changed = changed;
    if (r.lastMeasurement) step.landed = nd.active + '.' + r.lastMeasurement;
    if (phase === 'review') step.action = 'reopen';
    const values: Heard[] = changed.flatMap(c => {
      const [i, key] = c.split('.');
      const item = Number(i), value = nd.items[item]?.measurements[key as FieldKey];
      if (!Number.isFinite(item) || !key || key === 'garment' || value === undefined) return [];
      return [{ item, key: key as FieldKey, value, prev: d.items[item]?.measurements[key as FieldKey] }];
    });
    if (values.length) {
      // Moving on to other measurements approves the open read-back, except anything she just changed.
      if (this.asked) {
        const changedTags = new Set(values.map(tag));
        step.confirmed = this.approve(nd, this.asked.filter(a => !changedTags.has(tag(a))));
        this.asked = null;
      }
      for (const v of values) {
        const at = this.pending.findIndex(p => tag(p) === tag(v));
        if (at >= 0) this.pending[at] = { ...v, prev: this.pending[at].prev };   // a corrected value keeps its place
        else this.pending.push(v);
      }
    }
    // She said centimetres; Naap keeps inches. Say so, so “छब्बीस” in the read-back is not a surprise.
    if (values.length && r.warnings.includes('converted-cm'))
      step.say = this.lang === 'hi' ? 'सेंटीमीटर को इंच में बदलकर लिखा' : 'Converted centimetres to inches';
    const found = findIssue(nd, changed, this.prev, this.accepted);
    if (found) { this.issue = found; this.issueSpoken = false; }
    else if (this.issue && changed.includes(tag(this.issue))) this.issue = null;
    return step;
  }

  /** Three or more words that are almost all from Naap's last line: its own voice, picked up by the mic. */
  private isEcho(text: string) {
    const words = (t: string) => t.toLowerCase().replace(/[.,!?।:;"'()]+/gu, ' ').split(/\s+/).filter(Boolean).map(w => w.replace(/ँ/g, 'ं').replace(/़/g, ''));
    const heard = words(text), said = new Set(words(this.lastSaid));
    if (heard.length < 3 || !said.size) return false;
    return heard.filter(w => said.has(w)).length / heard.length >= 0.8;
  }

  private revert(d: Draft, h: { item: number; key: FieldKey; prev?: number }) {
    const nd = structuredClone(d);
    if (h.prev !== undefined) nd.items[h.item].measurements[h.key] = h.prev;
    else delete nd.items[h.item].measurements[h.key];
    this.pending = this.pending.filter(p => tag(p) !== tag(h));
    this.context = { item: h.item, field: h.key, awaiting: true };
    return nd;
  }

  /** Call when the tailor has paused. Returns what Naap should say, or null to stay silent. */
  prompt(d: Draft): string | null {
    if (this.nameOpen) return null;
    if (this.issue && !this.issueSpoken) {
      this.issueSpoken = true;
      if (this.issue.item === d.active) this.context = { item: this.issue.item, field: this.issue.key, awaiting: false };
      const open = this.issue;
      return issuePrompt(open, this.lang, d.customerName);
    }
    // She named a measurement but the value was lost: ask for just that one, once.
    const waiting = this.context.awaiting && this.context.field;
    if (waiting && !this.issue && !this.asked && !this.pending.length && this.askedFor !== waiting
        && d.items[this.context.item]?.measurements[waiting] === undefined) {
      this.askedFor = waiting;
      return this.lang === 'hi' ? `${fieldLabel(waiting, 'hi')} कितना?` : `${fieldLabel(waiting, 'en')}, how much?`;
    }
    if (this.issue || this.asked || !this.pending.length) return null;
    const list = this.pending
      .map(p => ({ ...p, value: d.items[p.item]?.measurements[p.key] as number }))
      .filter(p => p.value !== undefined && !this.approved.has(`${p.item}.${p.key}=${p.value}`));
    this.pending = [];
    if (!list.length) return null;
    this.asked = list;
    const last = list.at(-1)!;
    if (last.item === d.active) this.context = { item: last.item, field: last.key, awaiting: false };
    const said = list.map(p => `${fieldLabel(p.key, this.lang)} ${spokenNum(p.value, this.lang)}`).join(', ');
    const q = QUESTION[this.lang][this.asks++ % QUESTION[this.lang].length];
    return this.lang === 'hi' ? `${said}। ${q}` : `${said}. ${q}`;
  }

  /** What prompt() would say at the next pause, without changing anything (used to fetch the voice early). */
  preview(d: Draft): string | null {
    if (this.nameOpen) return null;
    if (this.issue && !this.issueSpoken) return issuePrompt(this.issue, this.lang, d.customerName);
    if (this.issue || this.asked || !this.pending.length) return null;
    const list = this.pending
      .map(p => ({ ...p, value: d.items[p.item]?.measurements[p.key] as number }))
      .filter(p => p.value !== undefined && !this.approved.has(`${p.item}.${p.key}=${p.value}`));
    if (!list.length) return null;
    const said = list.map(p => `${fieldLabel(p.key, this.lang)} ${spokenNum(p.value, this.lang)}`).join(', ');
    const q = QUESTION[this.lang][this.asks % QUESTION[this.lang].length];
    return this.lang === 'hi' ? `${said}। ${q}` : `${said}. ${q}`;
  }

  /** The tailor tapped “हो गया”: ask whose order it is first, once, when no name is set. */
  askName(d: Draft): string | null {
    const measured = d.items.some(i => i.garment || Object.keys(i.measurements).length);
    if (d.customerName || !measured || this.nameAsked) return null;
    this.nameAsked = this.nameOpen = true;
    this.pending = []; this.asked = null;
    return NAME_QUESTION[this.lang];
  }
  /** A name typed or tapped on screen answers the open question. */
  closeName() { this.nameOpen = false; }

  /** The final read-back replaces any open question. */
  clearQuestions() { this.pending = []; this.asked = null; this.issue = null; }

  /** Keys on the active garment that were heard but not yet approved. */
  unchecked(d: Draft): FieldKey[] {
    return [...this.pending, ...(this.asked ?? [])].filter(h => h.item === d.active && !this.isApproved(d, h.item, h.key)).map(h => h.key);
  }

  /** The tailor tapped approve on the screen. */
  approveAsked(d: Draft) {
    const list = [...(this.asked ?? []), ...this.pending];
    this.asked = null; this.pending = [];
    return this.approve(d, list);
  }
}
