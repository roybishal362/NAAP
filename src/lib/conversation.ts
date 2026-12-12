// The fitting conversation: what each recognized phrase does to the slip, and what Naap says back.
// Pure logic (no React, no audio), shared by the order screen and the end-to-end voice tests.
//
// How Naap behaves while the tailor measures:
//  • Every heard value goes on the slip at once, marked as not yet checked.
//  • Naap never talks over her. Only when she pauses does it read back what it heard since the last check:
//    “छाती चौंतीस, कमर अट्ठाईस। लिख दूँ?”
//  • “हाँ / ठीक / लिख दो” approves. “नहीं, तीस” fixes the last value read back. “कमर तीस” replaces just that one.
//  • Moving on approves an ordinary read-back. Corrected values stay pending for the tailor to confirm.
//  • A value that looks wrong (far from last visit, unusual size, out of proportion) is asked about on its own.
import { answerName, fittingIntroduction, fittingPhrase, isNoise, namedField, type FittingContext } from './dictation.ts';
import { applyParse, type Draft } from './draft.ts';
import { findIssue, issuePrompt, issueTag, type CheckIssue } from './check.ts';
import { nameKey } from './translit.ts';
import { RANGES, type Measurements, type ParseResult } from './parse.ts';
import type { FieldKey } from './vocab.ts';
import { askPair, fieldLabel, garmentFields, garmentLabel, spokenNum, type Lang } from './format.ts';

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
  proposal?: { text: string; scope?:string; result: ParseResult; change?: { item: number; key: FieldKey; from: number; to: number } };
}

const LOWER = new Set(['pant', 'pyjama', 'salwar', 'churidar', 'palazzo', 'lehenga', 'petticoat']);
const QUESTION: Record<Lang, string[]> = { hi: ['लिख दूँ?', 'सही है?', 'लिख लूँ?'], en: ['Shall I write that?', 'Is that right?', 'Write it down?'] };
export const NAME_QUESTION: Record<Lang, string> = { hi: 'किसका ऑर्डर है?', en: 'Whose order is this?' };
function unusual(key: FieldKey, value: number) {
  const [min,max] = RANGES[key];
  return value < min || value > max;
}
const tag = (h: { item: number; key: FieldKey }) => `${h.item}.${h.key}`;

function proposalScope(d:Draft,index:number) {
  return JSON.stringify([d.sessionUid,d.customerId,d.customerName,d.phone,d.homeName,d.address,d.newCustomer,d.items[index]?.groupId,d.items[index]?.garment]);
}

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
  private otherIssues: CheckIssue[] = [];
  private corrected = new Set<string>();
  private asks = 0;
  private idle = 0;
  private askedFor?: FieldKey;
  /** “किसका ऑर्डर है?” is asked once per order, when she finishes without naming the customer. */
  private nameAsked = false;
  nameOpen = false;
  private introductionStart?:{words:string;at:number;session?:string;item:number};
  /** What Naap said last. If the mic hears it back (speaker echo), it must not answer Naap's own question. */
  private held: { item: number; garment?: string; value: number }[] = [];
  private heldPrompted = false;
  private fieldReplyExpected = false;
  private clarification = '';
  private awaitingGarment = false;
  selectGarment() { this.awaitingGarment = false; }
  proposal?: NonNullable<Step['proposal']> & { item: number };
  private proposalSpoken = false;
  private deferred: {scope:string;item:number; garment?:string; key:FieldKey; value:number; before?:number; text:string}[] = [];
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
      if (v === undefined || v !== h.value) continue;
      this.corrected.delete(tag(h));
      this.approved.add(`${h.item}.${h.key}=${v}`);
      out.push(tag(h));
    }
    return out;
  }

  get heldValue() { return this.held[0]?.value; }
  heldFor(item: number) { return this.held[0]?.item === item ? this.heldValue : undefined; }

  confirmIssue(d: Draft) {
    const open = this.issue;
    if (!open) return [];
    this.nextIssue();
    this.accepted.add(issueTag(d,open));
    this.pending = this.pending.filter(p => tag(p) !== tag(open));
    return this.approve(d,[open]);
  }

  nextIssue() {
    this.issue = this.otherIssues.shift() ?? null;
    this.issueSpoken = false;
  }

  dismissHeld() { this.held.shift(); this.heldPrompted = false; this.fieldReplyExpected = false; }
  dismissProposal() { this.proposal = undefined; this.proposalSpoken = false; }

  deferProposal(d: Draft) {
    const p = this.proposal;
    if (!p) return;
    const item = d.items[p.item];
    if (item && p.scope===proposalScope(d,p.item)) for (const it of p.result.items) {
      for (const [key,value] of Object.entries(it.measurements)) {
        if (value === undefined) continue;
        this.deferred = this.deferred.filter(v => v.item !== p.item || v.key !== key);
        this.deferred.push({scope:proposalScope(d,p.item),item:p.item, garment:item.garment, key:key as FieldKey, value, before:item.measurements[key as FieldKey], text:p.text});
      }
    }
    this.dismissProposal();
  }

  hasUnresolvedItem(item: number) {
    return this.held.some(h => h.item === item) || this.proposal?.item === item || this.deferred.some(h => h.item === item);
  }

  private offer(d: Draft, step: Step, proposal: NonNullable<Step['proposal']>) {
    this.deferProposal(d);
    this.proposal = { ...proposal, scope:proposalScope(d,d.active), item: d.active };
    this.proposalSpoken = false;
    step.proposal = this.proposal;
    return step;
  }

  private heldQuestion(d: Draft) {
    const h = this.held[0];
    const garment = garmentLabel(d.items[h.item]?.garment, this.lang);
    return this.lang === 'hi' ? (garment+' में '+spokenNum(h.value,'hi')+' इंच किसका नाप है?')
      : (garment+', '+spokenNum(h.value,'en')+' inches. Which measurement?');
  }

  private proposalQuestion(d: Draft) {
    const p = this.proposal!;
    if(p.result.name) return this.lang==='hi' ? 'क्या यह फिटिंग '+p.result.name+' जी के लिए है?' : 'Is this fitting for '+p.result.name+'?';
    const all = p.result.items.flatMap(it => Object.entries(it.measurements).map(([k,v]) => fieldLabel(k as FieldKey,this.lang)+' '+spokenNum(v!,this.lang)));
    // A whole saved fit is nine numbers; read three aloud and point at the card for the rest.
    const values = all.length > 4 ? [...all.slice(0,3), this.lang === 'hi' ? 'और '+(all.length-3)+' नाप' : 'and '+(all.length-3)+' more'] : all;
    return garmentLabel(d.items[p.item]?.garment,this.lang)+' · '+(values.join(', ') || p.text)+(this.lang === 'hi' ? '। यही लगाएँ?' : '. Apply that?');
  }

  private garmentQuestion() {
    return this.lang === 'hi' ? 'किस कपड़े का नाप ले रहे हैं? कपड़े का नाम फिर बोलिए।' : 'Which garment are you measuring? Say its name again.';
  }

  reviewBlocker(d: Draft) {
    if (this.proposal?.scope && this.proposal.scope!==proposalScope(d,this.proposal.item)) this.dismissProposal();
    if (this.awaitingGarment) return this.garmentQuestion();
    if (this.deferred.length && this.proposal && !this.proposal.result.items.some(it => Object.keys(it.measurements).length)) this.dismissProposal();
    if (!this.proposal) {
      while (this.deferred.length) {
        const candidate = this.deferred.shift()!;
        const item = d.items[candidate.item];
        if (!item || candidate.scope!==proposalScope(d,candidate.item) || item.garment !== candidate.garment || item.measurements[candidate.key] !== candidate.before) continue;
        this.suggest({...d,active:candidate.item},candidate.key,candidate.value,candidate.text);
        break;
      }
    }
    if (this.proposal && (this.proposal.result.items.some(it => Object.keys(it.measurements).length) || this.proposal.result.shipping !== undefined || this.proposal.result.materials?.length)) {
      this.proposalSpoken = true;
      return this.proposalQuestion(d);
    }
    // A number without a field or a conflicting value must be resolved before the full order is read.
    if (this.held.length) { this.heldPrompted = true; this.fieldReplyExpected = true; return this.heldQuestion(d); }
    if (this.issue) { this.issueSpoken = true; return issuePrompt(this.issue,this.lang,d.customerName); }
    return '';
  }

  hearUncertain(text: string, draft: Draft): Step {
    const step: Step = { draft, changed:[], mentioned:false, repeat:true };
    const intro=fittingIntroduction(text);
    if (intro) {
      if (!draft.customerName && !intro.tail) return this.offer(draft,step,{text,result:{intent:'order',name:intro.name,items:[],warnings:[],removals:[]}});
      return {...step,say:this.lang==='hi'?'ग्राहक का नाम और नाप दोबारा बोलें।':'Please repeat the customer name and measurement.'};
    }
    if (this.awaitingGarment) return { ...step, say:this.garmentQuestion() };
    const { result } = fittingPhrase(text,{ item:draft.active },true);
    const it = result.items[0];
    if (result.items.length === 1 && it && (!it.garment || it.garment === draft.items[draft.active]?.garment)
      && Object.keys(it.measurements).length && !result.warnings.length && result.price === undefined && result.advance === undefined
      && !result.removals.length && !result.notes && !result.delivery && !result.phone && !it.requirements) {
      result.items = [{measurements:it.measurements}];
      return this.offer(draft,step,{text,result});
    }
    return { ...step, say:this.lang === 'hi' ? 'आवाज़ साफ़ नहीं थी। एक बार फिर बोलिए।' : 'I missed that. Please say it again.' };
  }

  /** Handle one recognized phrase. */
  hear(text: string, draft: Draft, phase: Phase, hasName = Boolean(draft.customerName), fromAudio = false): Step {
    const d = draft;
    // Recognizer noise (“धन्यवाद”, “प्रस्तुति प्रस्तुति” for a silent or noisy clip) never touches the slip.
    if (isNoise(text) || this.isEcho(text)) return { draft: d, changed: [], mentioned: false, repeat: false };
    const start=this.introductionStart;
    this.introductionStart=undefined;
    if (start && !hasName && phase==='listening' && start.session===d.sessionUid && start.item===d.active && performance.now()-start.at<4500) {
      const combined=start.words+' '+text;
      if (fittingIntroduction(combined)) text=combined;
    }
    if (!hasName && phase==='listening' && !this.nameOpen && / (?:ji|जी)(?: (?:ka|ki|ke|का|की|के))?[,.। ]*$/iu.test(text.trim()) && answerName(text))
      this.introductionStart={words:text,at:performance.now(),session:d.sessionUid,item:d.active};
    if (this.proposal?.scope && this.proposal.scope!==proposalScope(d,this.proposal.item)) this.dismissProposal();
    const candidate=this.proposal?.result.name;
    if (!hasName && candidate && !fittingIntroduction(text) && fittingIntroduction(candidate+' '+text)) text=candidate+' '+text;
    const introduction=fittingIntroduction(text);
    if (introduction && d.customerName && nameKey(d.customerName)!==nameKey(introduction.name)) {
      return {draft:d,changed:[],mentioned:false,repeat:false,say:this.lang==='hi' ? 'यह फिटिंग '+d.customerName+' की है। दूसरे ग्राहक के लिए नई फिटिंग खोलें।' : 'This fitting belongs to '+d.customerName+'. Open a new fitting for another customer.'};
    }
    if (introduction && candidate) this.dismissProposal();
    if (this.context.item !== d.active) this.context = { item: d.active };
    const { result: r, next, measurementMentioned, repeatLast, unassignedValue, relative, relativeChange, proposal } = fittingPhrase(text, { ...this.context, pair: askPair(d.items[d.active] ?? { measurements: {} }, this.context.awaiting ? this.context.field : undefined) }, hasName);
    const step: Step = { draft: d, changed: [], mentioned: false, repeat: false };
    if (!d.customerName && !this.nameOpen && !this.proposal && phase==='listening' && /^[\p{L}\p{M}]+ (?:ji|जी)[.!। ]*$/iu.test(text.trim())) {
      const name=answerName(text);
      if (name) return this.offer(d,step,{text:name,result:{intent:'order',name,items:[],removals:[],warnings:[]}});
    }
    this.clarification = '';
    const skip = /^(?:skip(?: it)?|leave it|ignore(?: it)?|discard|rehne do|chhodo|रहने दो|छोड़ो|छोड़ दो)[.!। ]*$/iu.test(text.trim());
    const namedGarment = r.items.some(it => it.garment);
    const words = text.toLowerCase().trim().replace(/[.,!?।]+/gu,' ').trim();
    const switchRequest = /^(?:switch to|back to)\s|\s(?:ka naap|की फिटिंग|का नाप)$/u.test(words)
      || /^(?:now|next|ab|अब)\s+\S+$/u.test(words) && !measurementMentioned && !['confirm','deny','finish'].includes(r.intent);
    if (phase === 'listening' && !namedGarment && !introduction && (this.awaitingGarment || switchRequest)) {
      if (skip) { this.selectGarment(); return { ...step, say:garmentLabel(d.items[d.active]?.garment,this.lang) }; }
      this.awaitingGarment = true;
      this.context = { item:d.active };
      this.deferProposal(d);
      return { ...step, say:this.garmentQuestion() };
    }
    if (namedGarment) this.selectGarment();
    const fieldAnswer = namedField(text);
    const held = this.held[0];
    if (held && !this.proposal && phase === 'listening' && (held.item === d.active || this.heldPrompted)) {
      if (fieldAnswer && this.fieldReplyExpected && d.items[held.item]?.garment === held.garment && (!held.garment || garmentFields(held.garment).includes(fieldAnswer))) {
        this.dismissHeld();
        const target = { ...d, active: held.item };
        const result = fittingPhrase(fieldLabel(fieldAnswer,'en')+' '+held.value, { item: held.item }, true).result;
        const reply = { ...step, mentioned:true };
        return fromAudio ? this.applyAudio(target,result,phase,reply,text) : this.apply(target,result,phase,reply);
      }
      if (skip || this.fieldReplyExpected && this.heldPrompted && r.intent === 'deny') { this.dismissHeld(); return { ...step, mentioned: true, heardValue: this.heldValue }; }
    }
    if (held && (r.items.some(i=>i.garment || Object.keys(i.measurements).length) || r.price !== undefined || r.delivery)) {
      this.fieldReplyExpected = false;
    }
    if (this.proposal) {
      const offered = this.proposal;
      if (phase === 'listening' && (offered.item === d.active || this.proposalSpoken) && (r.intent === 'confirm' || r.intent === 'deny' || skip)) {
        // A yes to an earlier read-back must never accept an asynchronous suggestion she has not heard.
        if (!this.proposalSpoken && !skip) return step;
        this.dismissProposal();
        if (r.intent === 'confirm') return this.acceptProposal(d, offered, phase);
        this.heldPrompted = false;
        this.fieldReplyExpected = false;
        return step;
      }
      if (next || proposal || relative || r.items.some(it => it.garment || Object.keys(it.measurements).length) || r.intent === 'finish' && !offered.result.items.some(it => Object.keys(it.measurements).length)) this.deferProposal(d);
    }
    if (proposal && phase !== 'review') return this.offer(d, step, { text, result: proposal });
    if (relative && phase === 'listening') {
      // A change by an amount, on a value already on the slip (a repeat fit, or one taken earlier): proposed, never applied.
      const from = relativeChange && d.items[d.active]?.measurements[relativeChange.key];
      const to = relativeChange && from !== undefined ? Math.round((from + relativeChange.delta) * 4) / 4 : undefined;
      if (relativeChange && from !== undefined && to !== undefined && to > 0) {
        const result = structuredClone(r);
        result.items = [{ measurements: { [relativeChange.key]: to } }]; result.lastMeasurement = relativeChange.key; result.intent = 'order'; result.warnings = [];
        return this.offer(d, step, { text, result, change: { item: d.active, key: relativeChange.key, from, to } });
      }
      step.say = this.lang === 'hi' ? 'पूरा नाप बोलिए, जैसे लंबाई उनतालीस' : 'Say the full measurement, like length thirty-nine';
      return step;
    }

    // Naap just asked whose order it is: a bare name (“प्रिया”, “Priya ji”) answers it.
    if (this.nameOpen && phase === 'listening') {
      this.nameOpen = false;
      const skip = r.intent === 'deny' || /(?:रहने दो|छोड़ो|छोड़िए|बाद में|पता नहीं|skip|rehne do|chhodo|baad me|later)/u.test(text);
      const name = r.intent === 'finish' || skip ? undefined : r.name ?? answerName(text);
      if (name && (r.items.some(it=>it.garment || Object.keys(it.measurements).length) || next)) {
        r.name=name;
      } else if (name || skip || r.intent === 'finish') {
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
    const quoted = r.shipping !== undefined || Boolean(r.materials?.length || r.items.some(it=>it.quantity));
    step.mentioned = measurementMentioned || r.items.some(it => it.garment);
    step.heardValue = step.mentioned ? unassignedValue : undefined;
    if (next) this.context = { item: d.active, ...next };
    else if (quoted || r.warnings.includes('unassigned-number') || r.items.some(it => it.garment || it.requirements) || r.price !== undefined || r.advance !== undefined || r.delivery) this.context = { item: d.active };
    step.awaitingField = this.context.awaiting ? this.context.field : undefined;
    step.repeat = r.warnings.includes('unassigned-number') || !quoted && measurementMentioned && !next && (r.intent === 'order' || r.intent === 'empty') && !r.name && !r.price && !r.phone && !r.delivery && !r.notes && r.advance === undefined && !r.items.some(i => i.garment || i.requirements);

    const answering = Boolean(this.issue || this.asked) || phase === 'review';
    const relevant = quoted || next || measurementMentioned || r.name || r.notes || r.price !== undefined || r.advance !== undefined || r.delivery || r.phone
      || r.items.some(i => i.garment || i.requirements) || ['finish', 'lookup', 'remove'].includes(r.intent)
      || (r.intent === 'confirm' || r.intent === 'deny') && answering;
    // A measurement name waits for its value only for the next couple of phrases, not across unrelated talk.
    if (!relevant && this.context.awaiting && ++this.idle >= 2) { this.context = { item: d.active }; step.awaitingField = undefined; }
    if (relevant) this.idle = 0;
    if (unassignedValue !== undefined && /^\s*\d+\.\d+\s*[।!]?\s*$/u.test(text) && !Number.isInteger(unassignedValue * 16)) {
      // An unlabelled decimal between sixteenth-inch tape marks can be a damaged phrase. Ask for its name and value.
      this.clarification = this.lang === 'hi' ? 'नाप का नाम और पूरी संख्या फिर बोलिए।' : 'Say the measurement name and full value again.';
      return { ...step, repeat:true, heardValue:undefined };
    }
    if (unassignedValue !== undefined && unassignedValue > 0 && unassignedValue < 100) {
      const value = { item: d.active, garment: d.items[d.active]?.garment, value: unassignedValue };
      if (!this.held.some(h => h.item === value.item && h.value === value.value && h.garment === value.garment)) this.held.push(value);
      this.context = { item: d.active };
      this.fieldReplyExpected = true;
      return { ...step, heardValue: this.heldValue };
    }
    if (step.repeat && !step.awaitingField) this.clarification = this.lang === 'hi'
      ? 'नाप का नाम और आखिरी संख्या साथ बोलिए।' : 'Say the measurement name and its final value together.';
    if (!relevant || unassignedValue !== undefined) return step;

    // A Naap Check question is open: "haan" accepts, "nahi" reverts.
    if (phase !== 'review' && this.issue && (r.intent === 'confirm' || r.intent === 'deny')) {
      const open = this.issue;
      if (r.intent === 'confirm') { step.confirmed = this.confirmIssue(d); return step; }
      this.nextIssue();
      this.fieldReplyExpected = false;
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
          const blocker = this.reviewBlocker(d);
          if (blocker) { step.say = blocker; return step; }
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
      default: {
        const applied = fromAudio ? this.applyAudio(d,r,phase,step,text) : this.apply(d,r,phase,step);
        if (/(?:^|[\s,])(?:no|actually|sorry|nahi|nahin|नहीं|नही|गलत)(?:[\s,]|$)/iu.test(text))
          for (const k of applied.changed) if (/^\d+\./.test(k) && !k.endsWith('.garment')) this.corrected.add(k);
        return applied;
      }
    }
  }

  /** The tailor tapped a proposal (“पूरी बाजू लगाएँ?”): apply what the question would have set, the normal way. */
  acceptProposal(d: Draft, p: { result: ParseResult; item?: number; scope?:string }, phase: Phase): Step {
    const step: Step = { draft: d, changed: [], mentioned: true, repeat: false };
    this.dismissProposal();
    const item = p.item ?? d.active;
    if (!d.items[item] || p.scope && p.scope!==proposalScope(d,item)) return step;
    for (const it of p.result.items) for (const [key,value] of Object.entries(it.measurements)) {
      if (value !== undefined && unusual(key as FieldKey,value)) this.accepted.add(issueTag(d,{item,key:key as FieldKey,value,kind:'range'}));
    }
    const result = this.apply({ ...d,active:item }, structuredClone(p.result), phase, step);
    if (item !== d.active) { result.draft.active = d.active; this.context = {item:d.active}; }
    if (this.held[0]?.item === item && result.changed.some(k => k.startsWith(item+'.') && result.draft.items[item].measurements[k.split('.')[1] as FieldKey] === this.heldValue)) this.dismissHeld();
    // She already heard these values and said yes: no second read-back, just "done" (the slip shows them all).
    const written = p.result.items.flatMap(it => Object.entries(it.measurements))
      .filter(([key,value]) => value !== undefined && result.draft.items[item]?.measurements[key as FieldKey] === value) as [FieldKey, number][];
    if (written.length) {
      this.approve(result.draft, written.map(([key,value]) => ({ item, key, value } as Heard)));
      this.pending = this.pending.filter(h => !(h.item === item && written.some(([key,value]) => key === h.key && value === h.value)));
      const [key, value] = written[0];
      result.say = written.length === 1
        ? (this.lang === 'hi' ? `हो गया, ${fieldLabel(key,'hi')} अब ${spokenNum(value,'hi')}।` : `Done, ${fieldLabel(key,'en').toLowerCase()} is now ${spokenNum(value,'en')}.`)
        : (this.lang === 'hi' ? `हो गया। ${written.length} नाप लिख दिए।` : `Done. ${written.length} measurements written.`);
    }
    return result;
  }

  private applyAudio(d: Draft, r: ParseResult, phase: Phase, step: Step, text: string) {
    let garment = d.items[d.active]?.garment;
    const checks: {garment?:string; key:FieldKey; value:number}[] = [];
    for (const it of r.items) {
      garment = it.garment ?? garment;
      for (const [field,value] of Object.entries(it.measurements)) {
        const spokenKey = field as FieldKey;
        const key = spokenKey === 'neck' && garment && LOWER.has(garment) && it.measurements.hip === undefined ? 'hip' : spokenKey;
        if (value === undefined || !unusual(key,value)) continue;
        checks.push({garment,key,value});
        delete it.measurements[spokenKey];
      }
    }
    if (checks.length) r.lastMeasurement = Object.keys(r.items.at(-1)?.measurements ?? {}).at(-1) as FieldKey | undefined;
    const applied = this.apply(d,r,phase,step);
    for (const candidate of checks) {
      const item = applied.draft.items[d.active]?.garment === candidate.garment ? d.active : applied.draft.items.findIndex(it => it.garment === candidate.garment);
      if (item >= 0) this.suggest({...applied.draft,active:item},candidate.key,candidate.value,text);
    }
    return applied;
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
    if (this.context.item !== nd.active && !r.lastMeasurement) this.context = { item: nd.active };
    this.context.item = nd.active;
    if (nd.active !== d.active && !r.lastMeasurement) step.say = garmentLabel(nd.items[nd.active]?.garment, this.lang);
    step.draft = nd; step.changed = changed;
    if (r.lastMeasurement) step.landed = nd.active + '.' + r.lastMeasurement;
    if (phase === 'review') step.action = 'reopen';
    // applyParse clones its input even when a damaged phrase changed no order data.
    if (!changed.length && !r.items.some(it => it.requirements)) step.draft = d;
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
        const untouched = this.asked.filter(a => !changedTags.has(tag(a)));
        this.pending.push(...untouched.filter(a => this.corrected.has(tag(a))));
        step.confirmed = this.approve(nd, untouched.filter(a => !this.corrected.has(tag(a))));
        this.asked = null;
      }
      for (const v of values) {
        if (v.prev !== undefined && v.prev !== v.value) {
          this.corrected.add(tag(v));
          this.approved.delete(tag(v)+'='+v.value);
        }
        const at = this.pending.findIndex(p => tag(p) === tag(v));
        if (at >= 0) this.pending[at] = { ...v, prev: this.pending[at].prev };   // a corrected value keeps its place
        else this.pending.push(v);
      }
    }
    // She said centimetres; Naap keeps inches. Say so, so “छब्बीस” in the read-back is not a surprise.
    if (values.length && r.warnings.includes('converted-cm'))
      step.say = this.lang === 'hi' ? 'सेंटीमीटर को इंच में बदलकर लिखा' : 'Converted centimetres to inches';
    this.deferred = this.deferred.filter(v => !changed.includes(tag(v)));
    const previousIssues = [this.issue,...this.otherIssues].filter((v):v is CheckIssue=>Boolean(v));
    const remaining = previousIssues.filter(i=>!changed.includes(tag(i)));
    const candidates = changed.map(k => findIssue(nd,[k],this.prev,this.accepted,changed)).filter((v):v is CheckIssue=>Boolean(v));
    for (const candidate of candidates) {
      if (!remaining.some(i=>tag(i)===tag(candidate))) remaining.push(candidate);
    }
    const nextIssue = remaining.shift() ?? null;
    if (nextIssue !== this.issue) this.issueSpoken = false;
    this.issue = nextIssue; this.otherIssues = remaining;
    return step;
  }

  /** A second recognizer or the optional verifier can suggest a reading. Only a tailor can accept it. */
  suggest(d: Draft, key: FieldKey, value: number, text: string) {
    const step: Step = { draft: d, changed: [], mentioned: true, repeat: false };
    const result = fittingPhrase(fieldLabel(key,'en')+' '+value, { item: d.active }, true).result;
    if (result.items[0]?.measurements[key] !== value) return step;
    this.clarification = '';
    return this.offer(d, step, { text, result });
  }

  suggestWork(d: Draft, result: ParseResult, text: string) {
    const step: Step = { draft: d, changed: [], mentioned: true, repeat: false };
    return this.offer(d, step, { result, text });
  }

  playbackEcho(text: string) {
    const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}.½¼¾]+/gu,' ').replace(/[.]+$/u,'').trim();
    const phrase = words(text), prompt = words(this.lastSaid);
    return Boolean(phrase && prompt && (' '+prompt+' ').includes(' '+phrase+' ')) || this.isEcho(text);
  }

  /** Three or more words that are almost all from Naap's last line: its own voice, picked up by the mic. */
  private isEcho(text: string) {
    const words = (t: string) => t.toLowerCase().replace(/[.,!?।:;"'()]+/gu, ' ').split(/\s+/).filter(Boolean).map(w => w.replace(/ँ/g, 'ं').replace(/़/g, ''));
    const heard = words(text), said = words(this.lastSaid);
    if (heard.length < 3 || !said.length) return false;
    return (' '+said.join(' ')+' ').includes(' '+heard.join(' ')+' ');
  }

  private revert(d: Draft, h: { item: number; key: FieldKey; prev?: number }) {
    const nd = structuredClone(d);
    if (h.prev !== undefined) nd.items[h.item].measurements[h.key] = h.prev;
    else delete nd.items[h.item].measurements[h.key];
    this.pending = this.pending.filter(p => tag(p) !== tag(h));
    this.context = { item: h.item, field: h.key, awaiting: true };
    return nd;
  }

  private describe(d: Draft, list: Heard[]) {
    return list.map((h,i) => {
      const garment = d.items[h.item]?.garment;
      const prefix = garment && (i === 0 || h.item !== list[i-1].item) ? garmentLabel(garment,this.lang)+' · ' : '';
      return prefix + fieldLabel(h.key,this.lang)+' '+spokenNum(h.value,this.lang);
    }).join(', ');
  }

  /** Call when the tailor has paused. Returns what Naap should say, or null to stay silent. */
  prompt(d: Draft): string | null {
    if (this.nameOpen || this.awaitingGarment) return null;
    if (this.proposal) {
      if (this.proposalSpoken) return null;
      this.proposalSpoken = true;
      return this.proposalQuestion(d);
    }
    if (this.held.length && !this.heldPrompted) {
      this.heldPrompted = true; this.fieldReplyExpected = true; return this.heldQuestion(d);
    }
    if (this.clarification) { const text = this.clarification; this.clarification = ''; return text; }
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
    const said = this.describe(d, list);
    const q = QUESTION[this.lang][this.asks++ % QUESTION[this.lang].length];
    return this.lang === 'hi' ? `${said}। ${q}` : `${said}. ${q}`;
  }

  /** What prompt() would say at the next pause, without changing anything (used to fetch the voice early). */
  preview(d: Draft): string | null {
    if (this.nameOpen || this.awaitingGarment) return null;
    if (this.proposal) return this.proposalSpoken ? null : this.proposalQuestion(d);
    if (this.held.length && !this.heldPrompted) return this.heldQuestion(d);
    if (this.clarification) return this.clarification;
    if (this.issue && !this.issueSpoken) return issuePrompt(this.issue, this.lang, d.customerName);
    if (this.issue || this.asked || !this.pending.length) return null;
    const list = this.pending
      .map(p => ({ ...p, value: d.items[p.item]?.measurements[p.key] as number }))
      .filter(p => p.value !== undefined && !this.approved.has(`${p.item}.${p.key}=${p.value}`));
    if (!list.length) return null;
    const said = this.describe(d, list);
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
  clearQuestions() { this.otherIssues = []; this.dismissProposal(); this.clarification = ''; this.pending = []; this.asked = null; this.issue = null; }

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
