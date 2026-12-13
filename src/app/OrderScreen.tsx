import { chosenPosition, garmentTarget } from '../lib/garmentTarget.ts';
import { fittingRecordLines } from '../lib/fittingRecord.ts';
import { fitClarification } from '../lib/fittingQuestions.ts';
import { askQuestion, direction, FALLBACK_QUESTION, fieldQuestion, guessField, namesPart, readReply, vagueFitting, type OpenQuestion } from '../lib/question.ts';
import { stitchingQuote, unbasedStitching } from '../lib/stitchingQuote.ts';
import { resolveFittingCustomer, rememberedFits, savedFits, distinctFits, lastFit, type SavedFit, reusableChoices, type DesignPreference } from '../lib/fittingMemory.ts';
import { specialistJobs } from '../lib/fittingRouter.ts';
import type { FittingListener } from './fittingChannel.ts';
import { LiveSlip } from './LiveSlip.tsx';
import { decisionLine, makeNote, recordPocket } from '../lib/decisions.ts';
import { designWithPhoto } from '../lib/photos.ts';
import './voiceCapture.css';
import './callTheme.css';
import { MeasurementBoard } from './MeasurementBoard.tsx';
import { lazy, Suspense, useLayoutEffect, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { nameKey, replyLanguage, screenSpeech, screenName } from '../lib/translit.ts';
import { type Measurements, type ParseResult } from '../lib/parse.ts';
import { newUid, withLog } from '../lib/history.ts';
import { emptyDraft, hasContent, type Draft } from '../lib/draft.ts';
import { dropUnsaved, keepUnsaved, readUnsaved } from '../lib/unsaved.ts';
import { fmtDate, fmtNum, fieldLabel, garmentLabel, readback, type Lang } from '../lib/format.ts';
import { localDay } from '../lib/schedule.ts';
import { FittingVoice, fittingSupported, warmFittingVoice, voiceOptions, offlineOptions, type VoiceEngine, type EngineStatus } from '../lib/fittingVoice.ts';
import { batchDescription, readBatchPlan, SpokenGroups } from '../lib/batchPlan.ts';
import { requestWorkReview } from '../lib/reviewWork.ts';
import { conversationPhrases, workLines } from '../lib/workTurn.ts';
import { readingFromAudio, verifyFitting } from '../lib/fittingVerification.ts';
import { fittingIntroduction, fittingPhrase, isNoise, namedField } from '../lib/dictation.ts';
import { Conversation, NAME_QUESTION, type Heard } from '../lib/conversation.ts';
import { prepareSpeech, primeClips, releaseSpeechClips, speak, stopSpeaking, type ListenState, type Rehear } from '../lib/speech.ts';
import { askDesk, BOOK_INTENTS, clipUrl, deskGreeting, deskReply, isThis, linkedLine, recordedLines, rulesDesk, yesNo, type DeskMemory } from '../lib/desk.ts';
import { changeOrder, db, saveCallAudio, saveDraft, type Customer, type FittingClip, type Order } from '../lib/db.ts';
import { askAgents, askExplain, askReply, askSummary, safeReply } from '../agents/pipeline.ts';
import { check } from '../agents/checker.ts';
import { UpiQr } from '../ui/UpiQr.tsx';
import { fastAnswer, fastMeasures } from '../agents/fast.ts';
import { moneyTalk } from '../agents/money.ts';
import { explainTerm, unknownTermQuestion } from '../agents/glossary.ts';
// The reply-wording model is off: Naap's line comes from code at once (speed: 2.5 s max was the bar, 13 Dec).
const REPLY_MODEL = typeof localStorage !== 'undefined' && localStorage.getItem('naap.replyModel') === 'on';
import { applyTurn, type Facts, type Who } from '../agents/turn.ts';
import { COMMON_ASKS, fillName, newCall } from '../agents/plan.ts';
import { readRates } from '../agents/rateCard.ts';
import { plainName } from '../agents/names.ts';
import type { BookOut } from '../agents/types.ts';
import { answer as answerBook, understand, whoIn, type Intent as BookIntent } from '../lib/ask.ts';
import { AgentTrace, type TraceView } from './AgentTrace.tsx';
import { issuePrompt, type CheckIssue } from '../lib/check.ts';
import { billTotals, type Studio } from '../lib/billing.ts';
import { DesignGallery } from './Catalogue.tsx';
import { addDesign, hasItemDetails } from '../lib/catalogue.ts';
import { requirementLines } from '../lib/requirements.ts';
import { BillBreakdown, ContactSheet, WorkSheet } from './ledger.tsx';
import { earcon } from '../lib/earcon.ts';
import { type FieldKey } from '../lib/vocab.ts';
import { SPEECH_LANGS } from './settings.ts';
import { t } from './i18n.ts';
import { Icon } from './icons.tsx';
import { Bi, IconButton, Num, TapeWave, fmtTimer, useSeconds } from './fita.tsx';
import { EditSheet, Sheet } from './ui.tsx';
import { DayLoadPicker } from '../ui/DayLoadPicker.tsx';
import { CallRecorder, callAudioOn } from '../lib/callRecorder.ts';

const FittingAudioNote=lazy(()=>import('./FittingAudioNote.tsx').then(m=>({default:m.FittingAudioNote})));

// Engine choice is a developer setting; tailors never see it. Open with ?debug to show it.
const DEBUG = typeof location !== 'undefined' && new URLSearchParams(location.search).has('debug');
const PICK = ['blouse', 'kurti', 'kurta', 'salwar', 'shirt', 'pant', 'lehenga', 'pyjama', 'petticoat', 'churidar', 'palazzo', 'frock', 'gown', 'coat', 'waistcoat', 'safari', 'bandhgala', 'sherwani'];

type Meta = 'customerName' | 'phone' | 'price' | 'advance' | 'notes' | 'delivery' | 'trial';
type EditTarget = { kind: 'm'; item: number; key: FieldKey; suggested?:number } | { kind: 'meta'; key: Meta } | null;

export interface OrderScreenProps {
  requestMic?:boolean;
  micDevice?:string;
  onDeviceChange:(id:string)=>void;
  preferredEngine: VoiceEngine;
  onEngineChange:(v:VoiceEngine)=>void;
  lang: Lang;
  speechLang: string;
  onSpeechLang: (code:string)=>void;
  studio: Studio;
  initial?: Draft;
  demo?: string[];
  onSaved: (o: Order) => void;
  onBack: () => void;
  onLookup: (name: string) => void;
  /** Naap Call: the first sentence asked about a bill, an order or a payment. Ask Naap answers it from the book. */
  onAsk?: (question: string, hint?: { intent: string; name?: string }) => void;
}

function saveInstruction(lang:Lang) {
  // Keep the spoken example distinct from the command so a real reply during playback is audible.
  return lang==='hi'?'पहले ऑर्डर कहें, फिर सेव करो।':'Say the word save, followed by the word order.';
}
function reviewSpeech(draft:Draft,lang:Lang) {
  return readback(draft,lang).replace(/Shall I save it\?$|सेव कर दूँ\?$/u,saveInstruction(lang));
}
function identifyDraft(d:Draft):Draft {
  if (d.sessionUid && d.items.every(i=>i.groupId)) return d;
  return {...d,sessionUid:d.sessionUid ?? newUid(),items:d.items.map(it=>it.groupId ? it : {...it,groupId:newUid()})};
}
/** A saved fit offered for the active garment. It is a suggestion: nothing is written until the tailor says "हाँ" or taps. */
function fitResult(garment:string,fit:SavedFit):ParseResult {
  return {intent:'order',items:[{garment,measurements:{...fit.measurements}}],removals:[],warnings:[]};
}
function fitTitle(fit:SavedFit,lang:Lang) {
  return (lang==='hi'?'पिछला नाप':'Last fit')+(fit.order?' · #'+fit.order:'')+(fit.piece?(lang==='hi'?' · पीस ':' · piece ')+fit.piece:'')+(fit.title?' · '+fit.title:'');
}

const hhmm = () => new Date().toTimeString().slice(0, 5);
/** The Book agent's reading → the Ask engine's intent (src/lib/ask.ts answers it from the book on the phone). */
function bookIntent(b: BookOut, heard?: string): BookIntent {
  // The agent sometimes drops the name ("How much does Neha owe?" → name null): the book on the phone finds it.
  const name = b.name ? plainName(b.name) : heard ?? '';
  const garment = b.garment ?? undefined;
  const hint = b.detail ?? undefined;   // "phone 417", "Rajendra Nagar wali": tells two customers of the same name apart
  switch (b.action) {
    case 'balance': return name ? { kind: 'balance', name, garment, hint } : { kind: 'money', which: 'owed' };
    case 'status': return name ? { kind: 'where', name, garment, hint } : { kind: 'list', which: b.which ?? 'open' };
    case 'list': return { kind: 'list', which: b.which ?? 'due' };
    case 'set_status': return name && b.status ? { kind: 'set', name, status: b.status, garment, hint } : { kind: 'unknown' };
    case 'pay': return name && b.amount ? { kind: 'pay', name, amount: b.amount, method: b.method === 'upi' || b.method === 'cash' ? b.method : undefined, garment, hint } : { kind: 'unknown' };
    case 'remind': return name ? { kind: 'remind', name, garment, hint } : { kind: 'unknown' };
    case 'customer': return name ? { kind: 'customer', name } : { kind: 'unknown' };
    case 'money': return { kind: 'money', which: /week|hafte|हफ़्ते|हफ्ते/iu.test(b.detail ?? '') ? 'week' : /owed|baaki|baki|udhaar|बाकी|उधार/iu.test(b.detail ?? '') ? 'owed' : 'today' };
    default: return { kind: 'unknown' };
  }
}

export default function OrderScreen({ requestMic, micDevice, onDeviceChange, preferredEngine, onEngineChange, lang, speechLang, onSpeechLang, studio, initial, demo, onSaved, onBack, onLookup, onAsk }: OrderScreenProps) {
  const [detectedSpeech,setDetectedSpeech]=useState<Lang>('hi');
  const voiceLang: Lang = speechLang==='auto' ? detectedSpeech : speechLang.startsWith('hi') ? 'hi' : speechLang.startsWith('en') ? 'en' : lang;
  const [openedOn] = useState(()=>localDay(new Date()));
  const [draft, renderDraft] = useState<Draft>(()=>identifyDraft({orderedOn:openedOn,...(initial ?? emptyDraft())}));
  const draftRef=useRef(draft);
  const setDraft=useCallback((update:Draft|((prev:Draft)=>Draft))=>{
    const next=identifyDraft(typeof update==='function' ? update(draftRef.current) : update);
    draftRef.current=next;
    renderDraft(next);
  },[]);
  // A slip left unsaved last time (✕, back, reload, a call) is offered back, never silently lost.
  const [unsaved, setUnsaved] = useState<Draft | undefined>(() => initial || demo ? undefined : readUnsaved());
  const [recoveryFailed,setRecoveryFailed]=useState(false);
  useEffect(() => { if (!demo && (!unsaved || hasContent(draft))) setRecoveryFailed(!keepUnsaved(draft) && hasContent(draft)); }, [draft, demo, unsaved]);
  const [phase, setPhase] = useState<'listening' | 'review'>('listening');
  const [askingName, setAskingName] = useState(false);
  // A question heard during the fitting (“would full sleeves cost more?”): shown, never applied without a tap.
  const [proposal, setProposal] = useState<{ text: string; result: ParseResult; change?: { item: number; key: FieldKey; from: number; to: number } }>();
  const [ls, setLs] = useState<ListenState>(fittingSupported() ? 'idle' : 'unsupported');
  const listening = ls === 'listening' || ls === 'hearing' || ls === 'processing';
  const [speaking, setSpeaking] = useState(false);
  const [interim, setInterim] = useState('');
  const [heard, setHeard] = useState<string[]>([]);
  const [providers,setProviders]=useState(offlineOptions);
  // Asked once per screen. The mic opens at the tap and learns the engine from this when the answer arrives.
  const [providersAsked] = useState(() => voiceOptions());
  const [engineStatus,setEngineStatus]=useState<EngineStatus>(preferredEngine);
  const [noWords,setNoWords]=useState(false);
  const [heardValue,setHeardValue]=useState<number>();
  const [devices,setDevices]=useState<MediaDeviceInfo[]>([]);
  const meter=useRef<HTMLMeterElement>(null);
  useEffect(()=>{
    const media=navigator.mediaDevices;
    if (!media?.enumerateDevices) return;
    let current=true;
    const refresh=()=>void media.enumerateDevices().then(list=>{if(current)setDevices(list.filter(d=>d.kind==='audioinput' && d.deviceId && d.deviceId!=='default' && d.deviceId!=='communications'));}).catch(()=>{});
    refresh(); media.addEventListener?.('devicechange',refresh);
    return ()=>{current=false;media.removeEventListener?.('devicechange',refresh);};
  },[listening]);
  const [landed, setLanded] = useState<string | null>(null); // "idx.key"
  // Values carried over from the last fit stay in chalk until she re-takes them (by voice or tap) or confirms them all.
  const [retaken, setRetaken] = useState<Set<string>>(() => new Set());
  const [carriedOk, setCarriedOk] = useState(false);
  useEffect(() => { if (landed) setRetaken((r) => (r.has(landed) ? r : new Set(r).add(landed))); }, [landed]);
  const [issue, setIssue] = useState<CheckIssue | null>(null);
  const [edit, setEdit] = useState<EditTarget>(null);
  const [panel, setPanel] = useState<'contact' | 'work' | 'catalogue' | null>(initial?.items.some((it) => it.catalogueTitle) ? 'work' : null);
  const [clip,setClip]=useState<FittingClip>();
  const clipRef=useRef<FittingClip|undefined>(undefined);
  const [micNotice,setMicNotice]=useState(!!requestMic);
  const [clipBusy,setClipBusy]=useState(false);
  const clipBusyRef=useRef(false);
  const clipOwner=useRef('');
  const [keepRecord,setKeepRecord]=useState(false);
  const recordRef=useRef(false);
  const [rememberGroup,setRememberGroup]=useState('');
  const rememberRef=useRef(''), preferenceRef=useRef<DesignPreference[]>([]);
  const blockedReadback=useRef(false);
  const [fitPrompt,setFitPrompt]=useState('');
  const [unspoken,setUnspoken]=useState('');
  const [saveError, setSaveError] = useState('');
  const [photoError, setPhotoError] = useState(false);
    const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [match, setMatch] = useState<{ id: number; orders: number; preferences?: string; phone?: string; address?: string; homeName?: string } | null>(null);
  const [prev, setPrev] = useState<Record<string, Measurements>>({});
  const historyRef=useRef<SavedFit[]>([]);
  const [fitMenu,setFitMenu]=useState<{scope:string;fits:SavedFit[]}>();
  const fitScope=(d:Draft)=>JSON.stringify([identityKey(d),d.active,d.items[d.active]?.groupId,d.items[d.active]?.garment]);
  const describeFit=(fit:SavedFit,language:Lang)=>{
    const hi=language==='hi';
    return ['#'+fit.order,(hi?'समूह ':'Group ')+fit.group,fit.piece && (hi?'पीस ':'Piece ')+fit.piece,fit.title,
      ...Object.entries(fit.measurements).map(([key,v])=>fieldLabel(key as FieldKey,language)+' '+fmtNum(v!)+'″')].filter(Boolean).join(' · ');
  };
  const [slipNo, setSlipNo] = useState<number>(1);

  const session = useRef<FittingVoice | null>(null);
  // The call's own audio, kept with the order until 30 days after delivery (Settings can switch it off).
  const callRec = useRef(new CallRecorder());
  const [recording, setRecording] = useState(false);
  const openingSheet=useRef(false);
  const panelRef=useRef(panel);
  useLayoutEffect(()=>{panelRef.current=panel;},[panel]);
  const [routedInstruction,setRoutedInstruction]=useState('');
  const openWork=useRef<(words?:string)=>void>(()=>{});
  const worksheetListener=useRef<FittingListener|null>(null);
  const subscribeWorksheet=useCallback((listener:FittingListener)=>{
    openingSheet.current=false;worksheetListener.current=listener;
    session.current?.resume();
    return ()=>{if(worksheetListener.current===listener) worksheetListener.current=null;};
  },[]);
  const [spokenGroups]=useState(()=>new SpokenGroups());
  const conv = useRef<Conversation>(null as unknown as Conversation);
  if (!conv.current) conv.current = new Conversation(voiceLang);
  conv.current.lang = voiceLang;
  const [asked, setAsked] = useState<Heard[] | null>(null);
  const [unchecked, setUnchecked] = useState<FieldKey[]>([]);
  const reviewing = useRef(false);
  const live = useRef(true);
  const [settling, setSettling] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [awaitingField, setAwaitingField] = useState<FieldKey>();
  const speechEpoch = useRef(0);
  // Naap Call front desk: open from the greeting until the customer is known (or three sentences have passed).
  const deskOpen = useRef(!demo && !initial);   // a typed first sentence is read by the front desk too
  const deskTurns = useRef(0);
  const deskEpoch = useRef(0);
  const runDesk = useRef<(text: string) => void>(() => {});
  const identityAsked = useRef('');
  // Question agent: a vague instruction gets one written question, asked when the tailor pauses.
  const questionTurn = useRef(0);
  const pendingQuestion = useRef<{ text: string; draft: Draft; at: number } | undefined>(undefined);
  // Naap asked how much to change one measurement: the next short reply ("एक इंच") answers it. `was` = its value when asked.
  const openQuestion = useRef<OpenQuestion & { scope: string; at: number; was?: number } | undefined>(undefined);
  // While the front desk reads a sentence, the pause loop waits: her one reply covers the name check and the read-back.
  const deskHold = useRef(0);
  const askVague = useRef<(text: string, fallback?: string) => void>(() => {});   // the slip identity Naap already asked "is this …?" about
  const handleTextRef = useRef<(text: string, fromMic?: boolean, uncertain?: boolean, rehear?: Rehear, bypass?: boolean) => void>(() => {});
  // Naap's agents (src/agents, api/ai/agents.js): on unless the shop turned them off (localStorage naap.agents = off).
  const agentsOn = useRef(typeof localStorage === 'undefined' || localStorage.getItem('naap.agents') !== 'off');
  const call = useRef(newCall());
  const agentChain = useRef<Promise<void>>(Promise.resolve());
  const agentEpoch = useRef(0);
  const agentFailures = useRef({ count: 0, until: 0 });
  const lastNaapLine = useRef('');
  /** Only the question in Naap's last line (the part to repeat after answering a side question). */
  const lastQuestion = (line: string) => { const parts = line.split(/(?<=[।?.])\s+/u).filter(Boolean); const q = parts.filter(x => /[?]\s*$/u.test(x)); return q.length ? q[q.length - 1] : line; };
  const goodbye = useRef('');
  const agentGate = useRef<(text: string, fromMic: boolean, uncertain: boolean) => boolean>(() => false);
  const agentTurn = useRef<(text: string, fromMic: boolean, rehear: Rehear | undefined, epoch: number) => Promise<void>>(async () => {});
  const [trace, setTrace] = useState<TraceView>();
  const playback = useRef({ active: false, echoUntil: 0 });
  const verifier = useRef<AbortController | null>(null);
  const lastUnclear = useRef<{ item: number; text: string; at: number } | undefined>(undefined);
  const reviewedDraft=useRef<Draft | undefined>(undefined);
  const phaseRef = useRef(phase); phaseRef.current = phase;
  const issueRef = useRef(issue); issueRef.current = issue;
  const prevRef = useRef(prev);
  const identityKey=(d:Draft)=>JSON.stringify([d.customerId,d.newCustomer,d.customerName,d.phone,d.homeName,d.address]);
  const memoryScope=useRef('');
  const [possible,setPossible]=useState<Customer[]>([]);
  const pendingIdentity=useRef<{scope:string;customers:Customer[];asked:boolean}|undefined>(undefined);
  prevRef.current=identityKey(draft)===memoryScope.current ? prev : {};
  const savedRef = useRef(false);
  const secs = useSeconds(listening || ls === 'paused' || ls === 'starting');

  useEffect(() => { db.orders.count().then((n) => setSlipNo(n + 1)); }, []);

  // Recognise a returning customer as soon as the name is heard; load their last measurements for Naap Check.
  useEffect(() => {
    let live = true;
    setMatch(null);setFitMenu(undefined);historyRef.current=[];setPrev({});setPossible([]);pendingIdentity.current=undefined;prevRef.current={};preferenceRef.current=[];
    (async () => {
      const identity=draft.newCustomer && !draft.customerId ? {choose:false} : resolveFittingCustomer(await db.customers.toArray(),draft);
      if (!live) return;
      if(identity.choose && identity.candidates?.length) {
        pendingIdentity.current={scope:identityKey(draft),customers:identity.candidates,asked:identityAsked.current===identityKey(draft)};
        setPossible(identity.candidates);
      }
      const c=identity.customer;
      if(!c?.id)return;
      const orders=await db.orders.where('customerId').equals(c.id).toArray();
      if (!live) return;
      historyRef.current=savedFits(c.id,orders);
      const fits=rememberedFits(c.id,orders);
      memoryScope.current=identityKey(draft);preferenceRef.current=c.designPreferences ?? [];
      setMatch({id:c.id,orders:orders.length,preferences:c.preferences,phone:c.phone,address:c.address,homeName:c.homeName});
      setPrev(Object.fromEntries(Object.entries(fits).map(([garment,fit])=>[garment,fit.measurements])));
    })();
    return () => { live = false; };
  }, [draft.customerName, draft.customerId, draft.newCustomer, draft.phone, draft.address, draft.homeName]);

  /** Mirror the conversation's open questions into React state. */
  const sync = useCallback(() => {
    const c = conv.current;
    issueRef.current = c.issue; setIssue(c.issue);
    setAsked(c.asked ? [...c.asked] : null);
    setUnchecked(c.unchecked(draftRef.current));
    setAskingName(c.nameOpen);
    setHeardValue(c.heldFor(draftRef.current.active));
    setProposal(c.proposal);
  }, []);

  const say = useCallback(async (text: string) => {
    const epoch = ++speechEpoch.current;
    const s = session.current;
    const wasActive = s?.isActive;
    playback.current.active = true;
    if (wasActive) {
      if (s!.canInterrupt) s!.resume();
      else s!.pause();
    }
    setSpeaking(true);
    conv.current.lastSaid = text;
    setUnspoken('');
    blockedReadback.current=true;
    const outcome=await speak(text, voiceLang,{firstClipMs:wasActive ? s!.firstClipBudget : undefined,
      onStart:()=>{if (live.current && epoch===speechEpoch.current) blockedReadback.current=false;},
      onDelay:()=>{if (live.current && epoch===speechEpoch.current) setFitPrompt(screenSpeech(text,lang));}});

    if (!live.current || epoch !== speechEpoch.current) return;
    if (outcome==='unavailable') {blockedReadback.current=true;setUnspoken(text);}
    else if (outcome==='played') blockedReadback.current=false;
    playback.current = { active:false, echoUntil:performance.now()+400 };
    setSpeaking(false);
    if (live.current && wasActive && session.current === s && !savedRef.current) s!.resume();
  }, [voiceLang,lang]);

  const doSave = useCallback(async () => {
    if (clipBusyRef.current || savedRef.current || reviewedDraft.current!==draftRef.current || !hasContent(draftRef.current)) return;
    savedRef.current = true;
    setBusy(true);setSaveError('');
    session.current?.stop();
    try {
      const o = await saveDraft(draftRef.current, lang === 'hi' ? 'ग्राहक' : 'Customer', studio, recordRef.current ? {lang,lines:fittingRecordLines(draftRef.current,lang)} : undefined,clipRef.current,rememberRef.current);
      // The call's audio goes with the order. A fresh recorder takes over so leaving the screen cannot drop it.
      const rec = callRec.current; callRec.current = new CallRecorder(); setRecording(false);
      if (o.uid) { const uid = o.uid; void rec.take().then(parts => parts.length ? saveCallAudio(uid, parts) : false).catch(() => {}); }
      // Ask the browser to keep the shop's data even when the phone runs low on space.
      void navigator.storage?.persist?.().catch(() => false);
      earcon.saved();
      void speak(goodbye.current || t('saved', voiceLang), voiceLang);
      // The call's conversation is kept with the order (to settle disputes), and its important points are added
      // when the summary agent answers. Both are removed 30 days after delivery.
      const lines = call.current.transcript.slice(-200);
      if (lines.length > 1 && o.id) {
        const id = o.id;
        void changeOrder(id, x => ({ ...x, conversation: { lines, deleteAfterDays: 30 } }))
          .then(() => askSummary(lines, voiceLang))
          .then(points => points?.length ? changeOrder(id, x => x.conversation ? { ...x, conversation: { ...x.conversation, summary: points } } : x) : undefined)
          .catch(() => {});
      }
      dropUnsaved();
      onSaved(o);
    } catch (error) {
      savedRef.current = false;
      setBusy(false);
      const reason=error instanceof Error ? error.message : '';
      setSaveError(reason==='missing-photo' ? (lang==='hi'?'एक फ़ोटो नहीं मिली। वापस जाकर उसे फिर जोड़ें या हटाएँ।':'A linked photo is missing. Go back and reattach or remove it.')
        : reason==='missing-piece' ? (lang==='hi'?'पीस की संख्या और हर पीस का नाप जाँचें।':'Check the piece count against the individual measurements and photos.')
        : t('saveError',lang));
    }
  }, [lang, voiceLang, onSaved, studio]);

  const review = useCallback(async () => {
    if (reviewing.current) return;
    reviewing.current = true;
    setSettling(true);
    const mic = session.current;
    const finishing = mic?.isActive;
    // Start fetching the full read-back now; the last phrase is still being written while it downloads.
    if (hasContent(draftRef.current)) prepareSpeech([reviewSpeech(draftRef.current, voiceLang)], voiceLang);
    if (finishing) await mic.drain();
    reviewing.current = false;
    if (!live.current) return;
    setSettling(false);
    if (finishing && mic?.hasFailed) return;
    if (!hasContent(draftRef.current)) { mic?.resume(); return; }
    const blocker = conv.current.reviewBlocker(draftRef.current);
    if (blocker) { mic?.resume(); sync(); await say(blocker); return; }
    const current=draftRef.current;
    const identity=current.newCustomer ? {choose:false} : resolveFittingCustomer(await db.customers.toArray(),current);
    if (!live.current || draftRef.current!==current) {mic?.resume();return;}
    if (identity.choose) {
      setPanel('contact');mic?.resume();
      await say(voiceLang==='hi'?'इस नाम से कौन सा ग्राहक है? फ़ोन नंबर देखकर चुनें।':'Which customer is this fitting for? Choose their record by phone number.');
      return;
    }
    conv.current.clearQuestions(); sync();
    const owner=JSON.stringify([current.sessionUid,current.customerId,current.customerName,current.phone]);
    if(clipOwner.current!==owner || reviewedDraft.current!==current) {setClip(undefined);clipRef.current=undefined;setKeepRecord(false);recordRef.current=false;setRememberGroup('');rememberRef.current='';}
    clipOwner.current=owner;
    reviewedDraft.current=current;
    phaseRef.current = 'review';
    setPhase('review');
    await say(reviewSpeech(draftRef.current, voiceLang));
  }, [voiceLang, say, sync]);

  const chooseContact=useCallback((customer?:Customer)=>{
    pendingIdentity.current=undefined;setPossible([]);
    setDraft(d=>customer ? {...d,customerId:customer.id,customerName:customer.name,phone:customer.phone,address:customer.address,homeName:customer.homeName,newCustomer:false}
      : {...d,customerId:undefined,newCustomer:true});
    if(panelRef.current==='contact') setPanel(null);
  },[setDraft]);

  const handleText = useCallback((text: string, fromMic = false, uncertain = false, rehear?: Rehear, bypass = false) => {
    // Naap's agents read the sentence first; any failure hands it back here with bypass=true (the rules engine).
    if (!bypass && agentGate.current(text, fromMic, uncertain)) {
      const epoch = ++agentEpoch.current;
      agentChain.current = agentChain.current.then(() => agentTurn.current(text, fromMic, rehear, epoch)).catch(() => {});
      return;
    }
    verifier.current?.abort();
    const c = conv.current;
    c.prev = identityKey(draftRef.current)===memoryScope.current ? prevRef.current : {};
    const original = draftRef.current;
    if (phaseRef.current==='listening' && fromMic && blockedReadback.current && fittingPhrase(text,{item:original.active},!!original.customerName).result.intent==='confirm') return;
    setFitPrompt('');
    // The reply to Naap's "कितना कम करना है?": a small amount becomes a change BY it (proposed from the current value), a big
    // number the final value. Expires after 25 s, when the slip moves to another garment, or when that value changes.
    const open=openQuestion.current;
    if (open && (performance.now()-open.at>25000 || open.scope!==fitScope(original) || original.items[original.active]?.measurements[open.field]!==open.was)) openQuestion.current=undefined;
    else if (open && !uncertain && phaseRef.current==='listening') {
      const read=readReply(text,open,open.was,c.lang);
      if (read && 'phrase' in read) { openQuestion.current=undefined; handleTextRef.current(read.phrase,false); return; }
      if (read) { openQuestion.current={...open,...read.keep,at:performance.now()}; setFitPrompt(screenSpeech(read.ask,lang)); void say(read.ask); return; }
    }
    // The front desk reads the opening sentence in parallel; the rules below still write any measurement at once.
    if (deskOpen.current && !uncertain && phaseRef.current==='listening' && !worksheetListener.current && !isNoise(text)) runDesk.current(text);
    const clarification=fitClarification(text,c.lang);
    if (clarification && phaseRef.current==='listening') {
      c.dismissProposal();sync();askVague.current(text,clarification);return;
    }
    const identity=pendingIdentity.current;
    if (!uncertain && identity?.scope===identityKey(original) && phaseRef.current==='listening') {
      const lastFour=text.trim().replace(/[०-९]/gu,c=>String(c.charCodeAt(0)-0x966)).match(/^(?:(?:ending (?:in )?|last four |आखिरी )?)((?:\d[ -]?){4})[.!। ]*$/iu)?.[1].replace(/\D/g,'');
      if (lastFour) {
        const rows=identity.customers.filter(c=>c.phone?.replace(/\D/gu,'').endsWith(lastFour));
        if(rows.length===1) chooseContact(rows[0]);
        else void say(lang==='hi'?'सूची से सही ग्राहक चुनें।':'Choose the matching customer from the list.');
        return;
      }
      if (/^(?:new customer|नया ग्राहक|नई ग्राहक)[.!। ]*$/iu.test(text.trim())) {chooseContact();return;}
      // One close match ("Priya" heard, "Priya Sharma" in the book): Naap asked "is this Priya Sharma?". Yes links her record.
      const only=identity.customers.length===1 ? identity.customers[0] : undefined;
      const answer=only ? yesNo(text) : undefined;
      if (only && answer==='yes') {
        chooseContact(only);
        // Her record is open: last time's fit of this garment goes up as a suggestion, and the pause after this line asks "यही लगाएँ?".
        void db.orders.where('customerId').equals(only.id!).toArray().then(orders=>{
          const d=draftRef.current, it=d.items[d.active];
          if (!live.current || d.customerId!==only.id || phaseRef.current!=='listening') return;
          const fit=it?.garment && !Object.keys(it.measurements).length ? lastFit(only.id!,orders,it.garment) : undefined;
          if (fit && it?.garment) { c.dismissProposal(); c.suggestWork(d,fitResult(it.garment,fit),fitTitle(fit,c.lang)); sync(); }
          const line=linkedLine(only.name,voiceLang,fit ? 'offered' : it?.garment ? 'measure' : 'garment');
          setFitPrompt(screenSpeech(line,lang)); void say(line);
        });
        return;
      }
      if (only && answer==='no') { chooseContact(); void say(voiceLang==='hi'?'ठीक है, नया ग्राहक।':'Okay, a new customer.'); return; }
    }
    if (phaseRef.current==='listening' && !panelRef.current && !openingSheet.current) {
      const open=/^(?:open (?:the )?(?:bill|worksheet|design and billing)|(?:बिल|डिज़ाइन) खोलो)[.!। ]*$/iu.test(text.trim());
      const target=garmentTarget(text,original.items,original.active);
      const scoped=target.scoped || target.explicit && (target.groups.length!==1 || target.groups[0]!==original.active) && specialistJobs([text]).length>0;
      if (scoped && uncertain) {void say(c.lang==='hi'?'समूह और नाप फिर बोलिए।':'Please repeat the group and measurement.');return;}
      if (stitchingQuote(text,original.items) || unbasedStitching(text,original.items)!==undefined) {
        c.dismissProposal();sync();openWork.current(uncertain ? undefined : text);return;
      }
      if (!uncertain && (open || scoped)) { openWork.current(scoped?text:undefined);return; }
    }
    if (!uncertain && phaseRef.current==='listening' && /^(?:use (?:the |her |his )?(?:usual|saved) design|पिछला डिज़ाइन लगाओ|पुरानी पसंद लगाओ)[.!। ]*$/iu.test(text.trim())) {
      const it=original.items[original.active];
      const pref=identityKey(original)===memoryScope.current && preferenceRef.current.find(p=>p.garment===it?.garment);
      if (pref) {
        const result:ParseResult={intent:'order',items:[{garment:pref.garment,measurements:{},requirements:pref.choices}],removals:[],warnings:[]};
        c.suggestWork(original,result,workLines(result,c.lang).join(', '));sync();
      } else void say(c.lang==='hi'?'इस ग्राहक और कपड़े की कोई सहेजी हुई पसंद नहीं मिली।':'There is no saved design preference for this customer and garment.');
      return;
    }
    const wantsFit=/^(?:use (?:the |her |his )?(?:previous|last|confirmed|saved) (?:fit|measurements)|(?:पिछला|पिछले|पुराना|पुराने) नाप (?:लो|लिखो|लगाओ)|pichla naap lo)[.!। ]*$/iu.test(text.trim());
    const menu=fitMenu?.scope===fitScope(original) ? fitMenu : undefined;
    if (phaseRef.current==='listening' && (wantsFit || menu)) {
      const garment=original.items[original.active]?.garment;
      const options=menu && !wantsFit ? menu.fits : identityKey(original)===memoryScope.current ? distinctFits(historyRef.current.filter(f=>f.garment===garment && (!/confirmed/iu.test(text) || f.confirmed))) : [];
      // In the menu a bare number picks a fit, "हाँ" takes the newest (listed first), "नहीं" closes it.
      const reply=menu && !wantsFit && !uncertain ? yesNo(text) : undefined;
      if (menu && reply==='no') { setFitMenu(undefined); void say(c.lang==='hi'?'ठीक है। नया नाप बताइए।':'Okay. Tell me the new measurements.'); return; }
      const pos=menu && !wantsFit ? reply==='yes' ? 1 : chosenPosition(text) : undefined;
      if (wantsFit || pos!==undefined) {
        const choice=uncertain ? undefined : pos!==undefined ? options[pos-1] : options.length===1 ? options[0] : undefined;
        // That same fit is already on screen (offered when she was linked): "पिछला नाप लो" is her yes, not a request
        // to show it again. Write it, the way a tap on "यही लगाएँ" does, and say "हो गया".
        const shown=c.proposal;
        if (wantsFit && choice && shown && shown.text===fitTitle(choice,c.lang)) {
          setFitMenu(undefined);
          const step=c.acceptProposal(original,shown,phaseRef.current);
          if (step.draft!==original) { const nd=withLog(original,step.draft,'voice'); draftRef.current=nd; setDraft(nd); }
          if (step.landed) setLanded(step.landed);
          setProposal(undefined); sync();
          if (step.say) { setFitPrompt(screenSpeech(step.say,lang)); void say(step.say); }
          return;
        }
        c.dismissProposal();sync();
        if (choice && garment) {
          setFitMenu(undefined);
          c.suggestWork(original,fitResult(garment,choice),fitTitle(choice,c.lang));sync();
        } else if (options.length) {
          setFitMenu({scope:fitScope(original),fits:options});
          // The list is on screen; reading nine numbers per fit aloud would take a minute.
          const line=c.lang==='hi'?`${options.length} पुराने नाप हैं, स्क्रीन पर देखिए। सबसे नया लगाऊँ? "हाँ" बोलें, या नंबर बोलें।`:`I have ${options.length} past fits on screen. Use the newest? Say yes, or say a number.`;
          setFitPrompt(screenSpeech(line,lang)); void say(line);
        } else { const line=c.lang==='hi'?'इस ग्राहक का इस कपड़े का पिछला नाप नहीं मिला। नया नाप बताइए।':'I have no past fit of this garment for this customer. Tell me the new measurements.'; setFitPrompt(screenSpeech(line,lang)); void say(line); }
        return;
      }
      setFitMenu(undefined);
    }
    if (!playback.current.active && performance.now() >= playback.current.echoUntil) c.lastSaid = '';
    if (!fromMic || uncertain || phaseRef.current!=='listening') spokenGroups.clear();
    const batch = phaseRef.current === 'listening' ? (fromMic && !uncertain ? spokenGroups.read(text,original.active) : readBatchPlan(text)) : undefined;
    if (batch) {
      if ('remaining' in batch) {c.dismissProposal();sync();return;}
      if (uncertain || !('plan' in batch) || (original.items[original.active]?.garment && original.items[original.active].garment !== batch.plan.garment)) {
        void say(lang==='hi'?'कपड़ा, डिज़ाइन नंबर और हर डिज़ाइन के पीस फिर बताइए।':'Please repeat the garment, design codes and count for each group.');
      } else {
        const line=batchDescription(batch.plan,lang);
        c.suggestWork(original,{intent:'order',items:[],warnings:[],removals:[],batchPlan:batch.plan,batchLang:lang},line);
        sync();
      }
      return;
    }
    const step = uncertain ? c.hearUncertain(text,original) : c.hear(text, original, phaseRef.current, undefined, fromMic);
    const prior = lastUnclear.current;
    lastUnclear.current = undefined;
    if (fromMic && phaseRef.current === 'listening' && !step.proposal && !step.action && !step.changed.length && !isNoise(text)) {
      const adjacent = prior && prior.item === original.active && performance.now()-prior.at < 5500;
      const incomplete = step.repeat || step.heardValue !== undefined;
      const shortFragment = text.trim().split(/\s+/u).length <= 4 && !/^(?:हाँ|हां|yes|no|haan|nahi|ठीक है|okay|ok|correct)[.!। ]*$/iu.test(text.trim());
      if (shortFragment || step.awaitingField) lastUnclear.current = { item: original.active, text, at: performance.now() };
      const words = adjacent ? prior.text+' '+text : text;
      const paired = Boolean(adjacent && (incomplete || namedField(prior.text) && !step.awaitingField));
      // Only an unclear fitting turn needs a second decoder. A single clip uses the local caption service.
      const acoustic = rehear && (paired || incomplete);
      const cloud = engineStatus === 'groq' && providers.groq && words.length <= 220;
      if (acoustic || cloud && incomplete && step.heardValue === undefined) {
        const controller = new AbortController(); verifier.current = controller;
        const signal = AbortSignal.any([controller.signal,AbortSignal.timeout(1500)]);
        const recover = async () => {
          let evidence = words;
          if (acoustic) {
            const joined = await rehear!(signal,paired ? 'paired' : 'single');
            const reading = joined && readingFromAudio(joined,step.heardValue);
            if (reading) return { ...reading, evidence:joined };
            if (joined && joined.length <= 220) evidence = joined;
          }
          // If a short field and number were heard separately, the verifier sees just those two turns.
          if (cloud && !signal.aborted) {
            const reading = await verifyFitting(evidence,signal);
            if (reading) return { ...reading, evidence };
          }
        };
        void recover().then(candidate => {
          if (!candidate || signal.aborted || !live.current || phaseRef.current !== 'listening' || reviewing.current ||
              original !== draftRef.current || !session.current?.isActive || c.proposal || c.issue) return;
          if (c.heldValue !== undefined && c.heldValue !== candidate.value) return;
          c.suggest(original,candidate.key,candidate.value,candidate.evidence); sync();
        }).catch(()=>{}); // Spoken clarification still works if this optional second reading times out.
      } else if (cloud && !incomplete && !step.awaitingField && original.items[original.active]?.garment && text.trim().split(/\s+/u).length >= 4) {
        const controller = new AbortController(); verifier.current = controller;
        const signal = AbortSignal.any([controller.signal,AbortSignal.timeout(1900)]);
        let offered:typeof c.proposal;
        const suggestions=new Map<string,ParseResult>();
        const jobs=specialistJobs(conversationPhrases(text));
        for (const job of jobs) void requestWorkReview(job.text,signal,job.role).then(result => {
          if (!result || signal.aborted || !live.current || !session.current?.isActive || reviewing.current ||
              phaseRef.current !== 'listening' || draftRef.current !== original || c.issue || c.proposal!==offered) return;
          suggestions.set(job.role,result);
          const merged:ParseResult={intent:'order',items:[{measurements:{}}],removals:[],warnings:[]};
          for (const value of suggestions.values()) {
            const item=value.items[0];
            if (item?.design) merged.items[0].design=item.design;
            Object.assign(merged.items[0].measurements,item?.measurements);
            for (const key of ['price','advance','shipping'] as const) if(value[key]!==undefined) merged[key]=value[key];
          }
          c.dismissProposal();c.suggestWork(original,merged,workLines(merged,c.lang).join(', '));
          offered=c.proposal;sync();
        });
      }
    }
    // "neeche se thoda sa kam kar do": a change with no exact value. The rules cannot write it, so ask (never guess).
    if (phaseRef.current==='listening' && !uncertain && !deskOpen.current && !step.proposal && !step.action && !step.changed.length && !step.say
        && step.heardValue===undefined && !step.awaitingField && !isNoise(text) && vagueFitting(text)) askVague.current(text);
    if (step.proposal) {
      if (phaseRef.current === 'review') { phaseRef.current = 'listening'; setPhase('listening'); }
      const d = draftRef.current, it = d.items[d.active];
      if (it && step.proposal.result.items?.some(candidate => candidate.requirements)) {
        const details=step.proposal.result.items.flatMap(i=>requirementLines({...i.requirements,instructions:undefined},lang));
        const note = makeNote(details.join(' · '), 'discussion');
        if (details.length && !it.decisions?.some(n => n.text === note.text && n.kind === note.kind)) {
          const next = { ...d, items: d.items.map((item, i) => i === d.active ? { ...item, decisions: [...item.decisions ?? [], note] } : item) };
          draftRef.current = next; setDraft(next);
        }
      }
      setProposal(step.proposal);
      const line = c.preview(draftRef.current);
      if (line) prepareSpeech([line],c.lang);
      return;
    }
    if (step.mentioned) setHeardValue(step.heardValue);
    setAwaitingField(step.awaitingField);
    setRepeat(step.repeat);
    if (step.draft.active !== draftRef.current.active) { session.current?.clearAudioContext(); setProposal(undefined); }
    if (step.draft !== draftRef.current) {
      const nd = withLog(draftRef.current, step.draft, 'voice');
      if (phaseRef.current === 'listening') nd.items[nd.active] = recordPocket(nd.items[nd.active], text);
      draftRef.current = nd; setDraft(nd);
    }
    if (step.landed) setLanded(step.landed);
    if (step.confirmed?.length) earcon.tick();
    sync();
    // Fetch the next read-back now, so the natural voice is ready the moment she pauses.
    const next = c.preview(draftRef.current);
    if (next) prepareSpeech([next], c.lang);
    if (step.action === 'reopen') { phaseRef.current = 'listening'; setPhase('listening'); }
    if (step.say) void say(step.say);
    if (step.action === 'save' && !panelRef.current && !openingSheet.current && !reviewing.current && !uncertain && reviewedDraft.current === draftRef.current) {
      if (!fromMic || /^(?:(?:yes|हाँ|हां|haan)[, ]+)?(?:please )?(?:save (?:the order|this order|order|it)|confirm order|(?:ऑर्डर|आर्डर|order) (?:सेव|सहेज|save)(?: (?:करो|कर दो|दो|karo|kar do))?)[.!। ]*$/iu.test(text.trim())) void doSave();
      else void say(saveInstruction(voiceLang));
    }
    if (step.action === 'review' && !panelRef.current && !openingSheet.current) void review();
    // While the front desk is open it decides where the opening sentence goes (with the same rules as its fallback).
    if (step.action === 'lookup' && !deskOpen.current && !hasContent(draftRef.current) && step.lookupName) { session.current?.stop(); onLookup(step.lookupName); }
  }, [fitMenu,doSave, onLookup, review, say, sync, engineStatus, providers.groq, lang, voiceLang, chooseContact, setDraft, spokenGroups]);

  handleTextRef.current = handleText;
  // ---- Naap's agents: which sentences they read ----
  agentGate.current = (text, _fromMic, uncertain) => {
    if (!agentsOn.current || uncertain || phaseRef.current !== 'listening' || !text.trim() || isNoise(text)) return false;
    if (worksheetListener.current || panelRef.current || openingSheet.current || openQuestion.current) return false;
    if (fitMenu?.scope === fitScope(draftRef.current)) return false;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
    if (performance.now() < agentFailures.current.until) return false;
    // The answer to "which Meera? say the last four digits / is this Meera Sharma?" goes to the identity check that asked.
    const identity = pendingIdentity.current;
    if (identity?.scope === identityKey(draftRef.current)) {
      const t = text.trim().replace(/[०-९]/gu, ch => String(ch.charCodeAt(0) - 0x966));
      if (t.length < 40 && /(?:\d[ -]?){4}[.!। ]*$/u.test(t)) return false;
      if (/^(?:new customer|नया ग्राहक|नई ग्राहक|nayi customer|naya customer|nayi grahak)[.!। ]*$/iu.test(t)) return false;
      if (identity.customers.length === 1 && yesNo(t) && t.split(/\s+/u).length <= 3) return false;
    }
    return true;
  };
  // ---- Naap's agents: one sentence → orchestrator + specialists (server) → checker + call plan (here) → reply ----
  agentTurn.current = async (text, fromMic, rehear, epoch) => {
    const started = performance.now();
    const s = call.current, c = conv.current, language = c.lang;
    const today = localDay(new Date());
    deskHold.current = performance.now() + 8000;   // the pause loop waits for this turn's reply
    s.transcript.push({ t: hhmm(), who: 'shop', text });
    const before = draftRef.current;
    // "Pleat kya hai?": a simple explanation at once, then the question Naap was asking (the fitting carries on).
    const meaning = explainTerm(text, language);
    if (meaning) {
      deskHold.current = 0;
      const line = [meaning, lastQuestion(lastNaapLine.current)].filter(Boolean).join(' ');
      s.transcript.push({ t: hhmm(), who: 'naap', text: meaning });
      setFitPrompt(screenSpeech(line, lang)); void say(line);
      return;
    }
    // "Total kitna hua?" is answered; "advance kitna doge?" is said to the customer, so Naap waits and the next number is the advance.
    const mt = moneyTalk(text, before, language);
    if (mt) {
      deskHold.current = 0;
      if (mt.expect) s.lastAsk = mt.expect;
      const line = mt.expect ? mt.line : [mt.line, lastQuestion(lastNaapLine.current)].filter(Boolean).join(' ');
      lastNaapLine.current = mt.expect ? mt.line : lastNaapLine.current;
      s.transcript.push({ t: hhmm(), who: 'naap', text: mt.line });
      setFitPrompt(screenSpeech(line, lang)); void say(line);
      return;
    }
    // A word she doesn't have in the glossary ("collar kya hota hai?"): the cloud explains it in a line.
    const unknownTerm = unknownTermQuestion(text);
    if (unknownTerm && !explainTerm(text, language)) {
      const answer = await askExplain(unknownTerm, language);
      if (!live.current || phaseRef.current !== 'listening') { deskHold.current = 0; return; }
      if (answer) {
        deskHold.current = 0;
        const line = [answer, lastQuestion(lastNaapLine.current)].filter(Boolean).join(' ');
        s.transcript.push({ t: hhmm(), who: 'naap', text: answer });
        setFitPrompt(screenSpeech(line, lang)); void say(line);
        return;
      }
    }
    // A measurements-only sentence is read on the phone (no round trip); everything else goes to the agents.
    const fast = fastMeasures(text) ?? fastAnswer(text, s.lastAsk, s.pending?.kind);
    const run = fast ?? await askAgents({
      q: text, asked: lastNaapLine.current || null, turns: s.transcript.slice(-5, -1).map(l => ({ who: l.who, text: l.text })),
      garment: before.items[before.active]?.garment ?? null, garments: before.items.map(i => i.garment).filter((g): g is string => !!g),
      today, lang: language, stage: s.lastAsk ?? null,
    });
    if (!live.current || phaseRef.current !== 'listening') { deskHold.current = 0; return; }
    if (!run) {
      // Slow, offline or rate-limited: the on-phone rules engine takes this sentence, silently.
      const f = agentFailures.current;
      f.count += 1;
      if (f.count >= 3) { f.until = performance.now() + 60000; f.count = 0; }
      deskHold.current = 0;
      setTrace({ steps: [], written: 0, refused: [], fallback: true, ms: performance.now() - started });
      handleTextRef.current(text, fromMic, false, rehear, true);
      return;
    }
    agentFailures.current.count = 0;
    const d = draftRef.current;
    const checked = check(run, text, d, today, language);
    // Who is it in the book? Only on the phone: names and phones never leave it for this.
    let who: Who | undefined;
    if (checked.customer?.name) {
      const id = resolveFittingCustomer(await db.customers.toArray(), { customerName: checked.customer.name, phone: checked.phone });
      who = { customer: id.customer, candidates: id.choose ? id.candidates : undefined };
      const g = checked.garment ?? d.items[d.active]?.garment;
      if (id.customer?.id && g) {
        const fit = lastFit(id.customer.id, await db.orders.where('customerId').equals(id.customer.id).toArray(), g);
        if (fit) who.lastFit = { result: fitResult(g, fit), title: fitTitle(fit, language) };
      }
    }
    const open = (await db.orders.toArray()).filter(o => o.status !== 'delivered');
    const due = (day: string) => open.filter(o => o.delivery === day).length;
    const now = draftRef.current;   // a tap may have changed the slip while the agents worked
    const out = applyTurn({ checked: now === d ? checked : check(run, text, now, today, language), draft: now, state: s, conv: c, lang: language, card: readRates(), due, who });
    if (out.draft !== now) {
      const nd = withLog(now, out.draft, 'voice', text);
      if (out.identityAsked) identityAsked.current = identityKey(nd);
      draftRef.current = nd; setDraft(nd);
    }
    if (out.landed) setLanded(out.landed);
    if (out.draft.customerName !== now.customerName) c.closeName();
    sync();
    const view: TraceView = { steps: run.trace, written: checked.done.length, refused: checked.rejected, ms: 0 };
    const finish = (line: string, reply?: TraceView['reply']) => {
      deskHold.current = 0;
      setTrace({ ...view, reply, ms: performance.now() - started });
      if (!line || epoch !== agentEpoch.current) return;   // a newer sentence is already being read; its reply covers this
      lastNaapLine.current = line;
      s.transcript.push({ t: hhmm(), who: 'naap', text: line });
      const mic = session.current;
      if (mic?.isActive && !mic.quiet) { pendingQuestion.current = { text: line, draft: draftRef.current, at: performance.now() }; return; }
      setFitPrompt(screenSpeech(line, lang)); void say(line);
    };
    if (out.action === 'silent') { finish(''); return; }
    if (out.action === 'repeat') { finish(lastNaapLine.current); return; }
    if (out.action === 'offer-fit') { deskHold.current = 0; handleTextRef.current('pichla naap lo', false, false, undefined, true); setTrace({ ...view, ms: performance.now() - started }); return; }
    if (out.action === 'same-design') { deskHold.current = 0; handleTextRef.current('पिछला डिज़ाइन लगाओ', false, false, undefined, true); setTrace({ ...view, ms: performance.now() - started }); return; }
    // The book agent failed on a busy minute: the phone's own reader (the one Ask uses) answers the question.
    if (out.action !== 'book' && run.route?.parts.some(p => p.agent === 'book') && !run.out.book && !hasContent(draftRef.current)) {
      const book = await db.orders.toArray(), own = understand(text, book);
      if (own.kind !== 'unknown') { finish(answerBook({ ...own, ...('name' in own && { hint: text }) }, book, language).text); return; }
    }
    if (out.action === 'book' && out.book) {
      const book = await db.orders.toArray();
      const intent = bookIntent(out.book, out.book.name ? undefined : whoIn(text, book)?.name);
      if (!hasContent(draftRef.current) && onAsk && intent.kind !== 'unknown') {
        // Nothing on the slip yet: Ask Naap opens with the answer (lists, payments and status changes need a tap there).
        deskHold.current = 0; session.current?.stop(); onAsk(text, { intent: intent.kind, name: 'name' in intent ? intent.name : undefined }); return;
      }
      const reply = answerBook(intent, book, language);
      finish(reply.text);
      return;
    }
    if (out.action === 'save') {
      deskHold.current = 0;
      setTrace({ ...view, ms: performance.now() - started });
      await finishCall(out.facts);
      return;
    }
    const facts = out.facts;
    if (!facts.done.length && !facts.ask && !facts.warn && !facts.steer) { finish(''); return; }
    // The closing read-back is already worded by code: no model is waited for (it took ~3 s on a long summary).
    const r = facts.close || fast || !REPLY_MODEL ? undefined : await askReply(facts, language, lastNaapLine.current, 1100);
    finish(fillName(safeReply(r, facts, language), draftRef.current.customerName, language), r?.trace);
  };
  /** "No, nothing else": the closing is done. Save the order, say goodbye to the customer, keep the conversation. */
  const finishCall = async (facts: Facts) => {
    const current = draftRef.current, language = conv.current.lang;
    if (!hasContent(current)) { void say(language === 'hi' ? 'अभी स्लिप पर कुछ नहीं लिखा है।' : 'Nothing is on the slip yet.'); return; }
    const identity = current.newCustomer || current.customerId ? { choose: false } : resolveFittingCustomer(await db.customers.toArray(), current);
    if (identity.choose) {
      setPanel('contact');
      void say(language === 'hi' ? 'इस नाम से कौन सा ग्राहक है? फ़ोन नंबर देखकर चुनें।' : 'Which customer is this? Choose their record by phone number.');
      return;
    }
    const r = await askReply(facts, language, lastNaapLine.current, 1800);
    goodbye.current = fillName(safeReply(r, facts, language), current.customerName, language);
    call.current.transcript.push({ t: hhmm(), who: 'naap', text: goodbye.current });
    conv.current.clearQuestions(); sync();
    reviewedDraft.current = draftRef.current;
    await doSave();
  };
  askVague.current = (text: string, fallback?: string) => {
    const d = draftRef.current, it = d.items[d.active];
    const turn = ++questionTurn.current;
    void (async () => {
      const asked = providers.groq ? await askQuestion(text, it?.garment, it?.measurements ?? {}, voiceLang, AbortSignal.timeout(3400)) : undefined;
      if (!live.current || turn !== questionTurn.current || draftRef.current !== d || phaseRef.current !== 'listening') return;
      if (asked === 'silent' && !fallback) return;      // the agent judged it talk between people
      // Without the model (offline, slow, rate limited) the rules still read which measurement and which way.
      const guess = guessField(text, it?.garment), way = direction(text);
      let line: string | undefined, field: FieldKey | undefined;
      if (asked && asked !== 'silent') { line = asked.text; field = asked.field ?? guess; }
      else if (fallback) line = fallback;
      else if (guess) { line = fieldQuestion(guess, way, voiceLang); field = guess; }
      else if (namesPart(text)) line = FALLBACK_QUESTION[voiceLang];
      if (!line) return;
      // A question about one measurement: the reply ("एक इंच") is read against it, in the direction the first sentence gave.
      openQuestion.current = field ? { field, way, scope: fitScope(d), at: performance.now(), was: it?.measurements[field] } : undefined;
      const mic = session.current;
      if (mic?.isActive && !mic.quiet) { pendingQuestion.current = { text: line, draft: d, at: performance.now() }; return; }
      setFitPrompt(screenSpeech(line, lang)); void say(line);
    })();
  };
  // Naap Call front desk. The model reads WHO and WHAT from the opening sentence (only that sentence leaves the phone),
  // src/lib/desk.ts checks it against the words heard, the customer is looked up on the phone, and Naap says what it did.
  runDesk.current = (text: string) => {
    const turn = ++deskEpoch.current;
    if (++deskTurns.current >= 3) deskOpen.current = false;
    const slip = draftRef.current.sessionUid;
    deskHold.current = performance.now() + 3600;
    void (async () => { try {
      const ai = providers.groq ? await askDesk(text, voiceLang, AbortSignal.timeout(3200)) : undefined;
      const reading = ai ?? rulesDesk(text, await db.orders.toArray());
      if (!reading || !live.current || turn !== deskEpoch.current || draftRef.current.sessionUid !== slip || phaseRef.current !== 'listening') return;
      const d = draftRef.current;
      const measured = d.items.some(it => Object.keys(it.measurements).length > 0);
      if (reading.intent === 'other') return;
      if (BOOK_INTENTS.includes(reading.intent)) {
        // A bill, an order's status, a payment or a customer: Ask Naap answers from the book. Never mid-fitting.
        if (measured || !onAsk) return;
        deskOpen.current = false;
        session.current?.stop();
        onAsk(text, { intent: reading.intent, name: reading.name });
        return;
      }
      if (reading.intent === 'unclear') {
        if (!d.customerName && !measured && reading.say) { setFitPrompt(screenSpeech(reading.say, lang)); void say(reading.say); }
        return;
      }
      const name = reading.name;
      // A different person, or the same name heard cleaner in the same script: the rules wrote "Seema Aa" for
      // "Seema ji aa gayi" (one key, "sim"). Never swap scripts for the same name (मीरा stays मीरा).
      const current = d.customerName ?? '';
      const devanagari = (s: string) => /[ऀ-ॿ]/u.test(s);
      if (name && current !== name && (nameKey(current) !== nameKey(name) || devanagari(current) === devanagari(name))) {
        setDraft(x => ({ ...x, customerName: name, customerId: undefined, newCustomer: undefined }));
        conv.current.closeName(); sync();
      }
      const missing = reading.garments.filter(g => !draftRef.current.items.some(it => it.garment === g));
      // The desk writes the garment itself; that word must not start a second desk turn ("kurti" alone), which made
      // this turn stale and dropped its reply: Naap went silent after "Rekha ji aayi hain, kurti ka naap lena hai".
      if (missing.length) { const open = deskOpen.current; deskOpen.current = false; handleTextRef.current(missing.join(' '), false); deskOpen.current = open; }
      const who = draftRef.current.customerName;
      deskOpen.current = !who && deskTurns.current < 3;
      let memory: DeskMemory | undefined;
      let fit: SavedFit | undefined;
      if (who) {
        const identity = resolveFittingCustomer(await db.customers.toArray(), { ...draftRef.current, customerName: who });
        const known = identity.customer?.id;
        const close = identity.choose && identity.candidates?.length === 1 ? identity.candidates[0] : undefined;
        const it = draftRef.current.items[draftRef.current.active];
        // One customer by this exact name: her last fit of this garment is offered back, never written until "हाँ".
        if (known && it?.garment && !Object.keys(it.measurements).length) fit = lastFit(known, await db.orders.where('customerId').equals(known).toArray(), it.garment);
        memory = { returning: Boolean(known), offered: Boolean(fit), twoMatches: Boolean(identity.choose && (identity.candidates?.length ?? 0) > 1), confirmName: close?.name };
        // The desk asks "is this …?" or for the phone digits itself; the identity check that follows does not ask again.
        if (close || memory.twoMatches) { identityAsked.current = identityKey(draftRef.current); if (pendingIdentity.current?.scope === identityAsked.current) pendingIdentity.current.asked = true; }
      }
      if (!live.current || turn !== deskEpoch.current || draftRef.current.sessionUid !== slip) return;
      const now = draftRef.current, active = now.items[now.active];
      if (fit && active?.garment === fit.garment && !Object.keys(active.measurements).length) { conv.current.dismissProposal(); conv.current.suggestWork(now, fitResult(fit.garment, fit), fitTitle(fit, conv.current.lang)); sync(); }
      else if (memory) memory.offered = false;
      const garments = draftRef.current.items.map(it => it.garment).filter((g): g is string => Boolean(g));
      const line = deskReply({ ...reading, name: who, garments }, voiceLang, memory);
      setFitPrompt(screenSpeech(line, lang));
      void say(line);
    } finally { if (turn === deskEpoch.current) deskHold.current = 0; } })();
  };

  // The cloud recognizer gave up and the phone's own took over: the phrase in flight was lost, so say so once.
  useEffect(() => {
    if (engineStatus === 'cloud-busy') void say(voiceLang === 'hi' ? 'आख़िरी नाप दोबारा बोलिए' : 'Please say the last measurement again');
  }, [engineStatus, say, voiceLang]);

  // Naap speaks only when the tailor pauses: a read-back of what it heard, or a Naap Check question.
  useEffect(() => {
    if (phase !== 'listening' || !listening) return;
    const timer = window.setInterval(() => {
      const mic = session.current;
      if (openingSheet.current || worksheetListener.current || !mic?.quiet || playback.current.active || reviewing.current || phaseRef.current !== 'listening') return;
      if (performance.now() < deskHold.current) return;
      const identity=pendingIdentity.current;
      if(identity && !identity.asked && identity.scope===identityKey(draftRef.current)) {
        identity.asked=true;
        void say(identity.customers.length===1 ? isThis(identity.customers[0].name,voiceLang) : voiceLang==='hi'?'कौन सा ग्राहक है? फ़ोन के आखिरी चार अंक या नया ग्राहक बोलें।':'Which customer is this? Say the last four phone digits, or say new customer.');return;
      }
      const waiting = pendingQuestion.current;
      if (waiting) {
        pendingQuestion.current = undefined;
        // Still the same slip and garment (a note written meanwhile does not make the question stale).
        if (performance.now() - waiting.at < 9000 && fitScope(draftRef.current) === fitScope(waiting.draft)) { setFitPrompt(screenSpeech(waiting.text, lang)); void say(waiting.text); return; }
      }
      const line = conv.current.prompt(draftRef.current);
      if (!line) return;
      sync();
      if (issueRef.current) earcon.ask();
      void say(line);
    }, 100);
    return () => window.clearInterval(timer);
  }, [phase, listening, say, sync, lang]);

  const toggleMic = async () => {
    if (settling) return;
    if (!fittingSupported()) { setLs('unsupported'); return; }
    if (session.current?.isActive) {
      const mic = session.current;
      setSettling(true); await mic.drain(); if (!mic.hasFailed) mic.stop(); setSettling(false); return;
    }
    setNoWords(false);
    spokenGroups.clear();
    session.current = new FittingVoice(speechLang, {
      turnScope:()=>worksheetListener.current ?? (draftRef.current.sessionUid+'|'+(draftRef.current.items[draftRef.current.active]?.groupId ?? '')),
      onStaleTurn:()=>{if(live.current)setRepeat(true);},
      onInterim: text => {
      if(worksheetListener.current) { worksheetListener.current.interim(text);return; }
      setInterim(text);
      // Only a clear interruption stops playback on a provisional caption. Other speech waits for final recognition.
      if (playback.current.active && session.current?.canInterrupt && /^(?:no|actually|sorry|nahi|नहीं|नही|गलत)(?:[\s,]|$)/iu.test(text.trim()) && !conv.current.playbackEcho(text)) {
        speechEpoch.current++; stopSpeaking();
        playback.current = { active:false, echoUntil:performance.now()+400 }; setSpeaking(false);
      }
    }, onFinal: onRecognized, onState: (s) => {
      setLs(s);
      if (s === 'denied' || s === 'error') document.getElementById('cmd-in')?.focus();
    } }, providersAsked.then(p => p.groq ? preferredEngine : 'local'), setEngineStatus, micDevice, level=>{ if(meter.current) meter.current.value=level; });
    const mic = session.current;
    void mic.start().then(() => {
      const track = mic.audioTrack;
      if (track && callAudioOn() && live.current && session.current === mic && callRec.current.begin(track)) {
        setRecording(true);
        track.addEventListener('ended', () => { if (live.current) setRecording(false); }, { once: true });
      }
    });
    // Naap Call: a fresh slip starts like a phone call. Naap greets, then the first sentence says what to do and for whom.
    const opening = draftRef.current;
    if (!demo && !opening.customerName && !hasContent(opening)) {
      deskOpen.current = true; deskTurns.current = 0;
      const hello = deskGreeting(voiceLang);
      call.current = newCall();
      call.current.asked.who = 1; call.current.lastAsk = 'who';
      lastNaapLine.current = hello;
      call.current.transcript.push({ t: hhmm(), who: 'naap', text: hello });
      setFitPrompt(screenSpeech(hello, lang));
      void say(hello);
    }
  };

  const onRecognized=useCallback((text:string, uncertain=false, rehear?:Rehear)=>{
    if (clipBusyRef.current) return;
    if (speechLang==='auto' && !uncertain && text.trim() && !conv.current.playbackEcho(text)) setDetectedSpeech(last=>replyLanguage(text,last));
    if (worksheetListener.current) {
      const intro=fittingIntroduction(text);
      if (intro && !playback.current.active && phaseRef.current==='listening') {
        if (uncertain) {
          setHeard(h=>[...h.slice(-199),text]);
          void say(conv.current.lang==='hi'?'ग्राहक का नाम फिर बोलें।':'Please repeat the customer name.');return;
        }
        setHeard(h=>[...h.slice(-199),text]);
        handleText(intro.name+' ji ka maap le rahe hain',true);
        if (intro.tail && nameKey(draftRef.current.customerName ?? '')===nameKey(intro.name)) worksheetListener.current.final(intro.tail,false);
        return;
      }
      worksheetListener.current.final(text,uncertain);
      return;
    }
    setNoWords(!text.trim());
    if (!text.trim()) {
      const prior = lastUnclear.current;
      if (!rehear || !prior || performance.now()-prior.at >= 5500 || phaseRef.current !== 'listening' || playback.current.active) return;
      // A genuinely voiced clip can yield an empty transcript. Try the adjacent audio before losing a split value.
      verifier.current?.abort();
      const controller = new AbortController(); verifier.current = controller;
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(1500)]);
      const d = draftRef.current;
      lastUnclear.current = undefined;
      if (prior.item !== d.active) return;
      void rehear(signal).then(words => {
        const candidate = words && readingFromAudio(words,conv.current.heldValue);
        if (!candidate || !words || signal.aborted || !session.current?.isActive || !live.current || d !== draftRef.current || reviewing.current || phaseRef.current !== 'listening' || conv.current.proposal || conv.current.issue) return;
        conv.current.suggest(d,candidate.key,candidate.value,words); sync();
      }).catch(()=>{});
      return;
    }
    if (playback.current.active || performance.now() < playback.current.echoUntil) {
      if (conv.current.playbackEcho(text)) return;
      if (playback.current.active && session.current?.canInterrupt) {
        speechEpoch.current++; stopSpeaking(); playback.current = { active:false, echoUntil:performance.now()+400 }; setSpeaking(false);
      }
    }
    setHeard(h=>[...h.slice(-199),text]); handleText(text, true, uncertain, rehear);
  },[handleText,sync,speechLang,say]);
  useEffect(() => { session.current?.setHandlers({ onFinal:onRecognized }); }, [onRecognized]);
  useEffect(()=>{ let mounted=true; void providersAsked.then(p=>{if(mounted)setProviders(p);}); return ()=>{mounted=false;}; },[]);

  useEffect(() => {
    live.current = true;
    if (!demo) void warmFittingVoice();
    prepareSpeech([t('saved', voiceLang), t('whatToChange', voiceLang), NAME_QUESTION[voiceLang], voiceLang === 'hi' ? 'कौन सा नाप बदलूँ?' : 'Which one should I change?'], voiceLang);
    if (!demo) prepareSpeech(COMMON_ASKS(voiceLang), voiceLang);
    primeClips(recordedLines(voiceLang).map((line, i) => [line, clipUrl(voiceLang, i)]), voiceLang);
    return () => { live.current = false; verifier.current?.abort(); session.current?.stop(); session.current = null; callRec.current.discard(); stopSpeaking(); releaseSpeechClips(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Scripted demo: types each line like live speech, then feeds it in.
  useEffect(() => {
    if (!demo) return;
    let cancelled = false;
    setLs('hearing');
    (async () => {
      for (const line of demo) {
        for (let i = 1; i <= line.length && !cancelled; i += 2) { setInterim(line.slice(0, i)); await new Promise((r) => setTimeout(r, 30)); }
        if (cancelled) return;
        setInterim('');
        onRecognized(line);
        if (/ho gaya|हो गया/.test(line)) { await new Promise((r) => setTimeout(r, 11000)); continue; }
        // The tailor pauses: Naap asks about what it heard, exactly as in a live fitting.
        await new Promise((r) => setTimeout(r, 1300));
        if (cancelled) return;
        const ask = phaseRef.current === 'listening' ? conv.current.prompt(draftRef.current) : null;
        sync();
        if (ask) { if (issueRef.current) earcon.ask(); await say(ask); await new Promise((r) => setTimeout(r, 900)); }
      }
      setLs('idle');
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const active = draft.items[draft.active] ?? draft.items[0];
  const activeIdx = draft.items.indexOf(active);
  useEffect(() => {
    if (listening && active.garment) prepareSpeech([garmentLabel(active.garment,voiceLang)],voiceLang);
  },[listening,active.garment,voiceLang]);
  const provisional = useMemo<Measurements>(() => {
    if (!interim) return {};
    const {result} = fittingPhrase(interim,{item:activeIdx},true);
    if (result.items.length!==1 || result.warnings.includes('unassigned-number')) return {};
    const spoken=result.items[0];
    if (spoken.garment && active.garment && spoken.garment!==active.garment) return {};
    return spoken.measurements;
  },[interim,activeIdx,active.garment]);
  const { balance } = billTotals(draft);
  const openPanel = async (next: 'contact' | 'work' | 'catalogue') => {
    if (settling) return;
    if (next==='work') openingSheet.current=true;
    if (next==='work' && session.current?.isActive) {
      setSettling(true);
      await session.current.drain();
      setSettling(false);
      if (!live.current || savedRef.current) return;
      if (playback.current.active) {
        speechEpoch.current++;stopSpeaking();playback.current={active:false,echoUntil:performance.now()+400};setSpeaking(false);
      }
    }
    setPanel(next);
  };
  useLayoutEffect(()=>{openWork.current=(words='')=>{setRoutedInstruction(words);void openPanel('work');};});
  const micOn = listening || ls==='starting' || ls==='paused';
  const switching = useRef(false);
  const pickGarment = async (g: string, index?: number) => {
    if (switching.current) return;
    switching.current = true;
    verifier.current?.abort();
    const mic = session.current;
    const recording = mic?.isActive;
    try {
    if (recording) { setSettling(true); await mic.drain(); }
    verifier.current?.abort();
    mic?.clearAudioContext(); lastUnclear.current = undefined;
    if (!live.current || phaseRef.current !== 'listening' || savedRef.current) return;
    const d = draftRef.current, cur = d.items[d.active];
    const nd: Draft = structuredClone(d);
    if (index !== undefined && nd.items[index]) nd.active = index;
    else if (!cur.garment || (cur.garment !== g && !conv.current.hasUnresolvedItem(d.active) && !cur.decisions?.length && !cur.referencePhotoId && !cur.clothPhotoId && !cur.sketch?.length && !cur.quantity && !cur.requirements && !cur.design && !Object.keys(cur.measurements).length)) nd.items[d.active].garment = g;
    else if (cur.garment !== g) {
      const found = nd.items.findIndex(it => it.garment === g);
      if (found >= 0) nd.active = found; else { nd.items.push({ garment: g, measurements: {} }); nd.active = nd.items.length - 1; }
    }
    draftRef.current = nd; setDraft(nd); conv.current.selectGarment(); conv.current.context = { item: nd.active };
    conv.current.deferProposal(d); setAwaitingField(undefined); setRepeat(false); sync();
    } finally {
      switching.current = false; setSettling(false);
      if (recording && live.current && !savedRef.current) mic.resume();
    }
  };

  const saveEdit = (v: string) => {
    if (!edit) return;
    const nd: Draft = structuredClone(draftRef.current);
    if (edit.kind === 'm') {
      const n = parseFloat(v);
      // A typed value is her own check, so it counts as approved. “8229” is a slip of the finger, not a size.
      if (Number.isFinite(n) && (n <= 0 || n >= 100)) { setEdit(null); return; }
      if (Number.isFinite(n)) {
        nd.items[edit.item].measurements[edit.key] = n;
        setLanded(edit.item+'.'+edit.key);
        conv.current.context={item:edit.item,field:edit.key,awaiting:false};
        conv.current.approved.add(`${edit.item}.${edit.key}=${n}`);
      } else delete nd.items[edit.item].measurements[edit.key];
      const open = conv.current.issue;
      if (open && open.item === edit.item && open.key === edit.key) conv.current.nextIssue();
      conv.current.pending = conv.current.pending.filter(p => !(p.item === edit.item && p.key === edit.key));
      if (conv.current.heldFor(edit.item) === edit.suggested && edit.suggested !== undefined) conv.current.dismissHeld();
      setHeardValue(undefined); setAwaitingField(undefined); setRepeat(false); setNoWords(false);
    } else if (edit.key === 'price' || edit.key === 'advance') {
      const n = Number(v); nd[edit.key] = v.trim() && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : undefined;
    } else nd[edit.key] = v.trim() || undefined;
    const logged = withLog(draftRef.current, nd, 'tap'); draftRef.current=logged; setDraft(logged); setEdit(null); sync();
    // A name typed in answer to “किसका ऑर्डर है?” moves straight on to the read-back.
    if (edit.kind === 'meta' && edit.key === 'customerName' && nd.customerName && conv.current.nameOpen) { conv.current.closeName(); sync(); void review(); }
  };

  /* ------------------------------ READ-BACK ------------------------------ */
  if (phase === 'review') {
    const allMs = draft.items.filter(hasItemDetails);
    return (
      <div className="min-h-dvh bg-tape pb-10 text-ink">
        <div className="flex h-[60px] items-center gap-2 px-2.5">
          <IconButton icon="back" label={t('back', lang)} tone="tape" onClick={() => setPhase('listening')} />
          <div className="min-w-0 flex-1">
            <b className="block truncate text-[19px] font-bold leading-tight">{draft.customerName ? screenName(draft.customerName,lang) : t('customer', lang)} · {garmentLabel(allMs[0]?.garment, lang)}</b>
            <span className="en block text-en-sub text-ink-2">Check before saving</span>
          </div>
          <IconButton icon="replay" label={t('readBack', lang)} tone="tape" onClick={() => void say(reviewSpeech(draft, voiceLang))} />
        </div>
        <div className="flex items-center gap-3 px-5 pt-2">
          <div><b className="block text-lg font-bold leading-tight">{speaking ? (lang === 'hi' ? 'सुना रही हूँ' : 'Reading back') : (lang === 'hi' ? 'आपकी पर्ची' : 'Your slip')}</b>
            {lang === 'hi' && <span className="en block text-en-sub text-ink-2">{speaking ? 'Reading back' : 'Order slip'}</span>}</div>
          <div className="flex-1"><TapeWave active={speaking} ghost /></div>
        </div>

        <div className="relative mx-4 mt-3.5 rounded-md bg-sheet px-4 pb-3 pt-4"
          style={{ WebkitMask: 'radial-gradient(circle 5px at 50% 0,#0000 98%,#000) 0 0/16px 100% repeat-x', mask: 'radial-gradient(circle 5px at 50% 0,#0000 98%,#000) 0 0/16px 100% repeat-x' }}>
          <div className="flex items-baseline justify-between border-b-[1.5px] border-ink pb-2.5">
            <b className="text-[17px] font-bold">{lang === 'hi' ? 'पर्ची' : 'Slip'}</b>
            <span className="num-tape text-[15px] font-bold">{'NP-' + String(slipNo).padStart(4, '0')} · {fmtDate(draft.orderedOn || openedOn,lang)}</span>
          </div>
          {allMs.map((it, gi) => (
            <div key={gi}>
              {(allMs.length > 1 || (it.quantity ?? 1) > 1) && <div className="pt-2 text-[15px] font-bold">{garmentLabel(it.garment, lang)} × {it.quantity ?? 1}</div>}
              {it.catalogueTitle && <strong>{it.catalogueTitle}</strong>}
              {requirementLines(it.requirements,lang).map((line,i) => <p key={i} className="design-note">{line}</p>)}
              {it.decisions?.filter(n=>n.kind==='question').map(n=><p key={n.id} className="design-note">{decisionLine(n,lang)}</p>)}
              {it.referenceDetail && <p className="design-note">{it.referenceDetail}</p>}
              {it.design && <p className="design-note">{it.design}</p>}
              <div className="grid grid-cols-3">
                {(Object.entries(it.measurements) as [FieldKey, number][]).map(([k, v], i) => (
                  <div key={k} className={`py-2 ${i % 3 ? 'border-l border-rule pl-3' : ''} border-b border-rule`}>
                    <b className="block text-[15px] font-semibold leading-tight text-ink-2">{fieldLabel(k, lang)}</b>
                    <Num v={v} className="mt-0.5 block text-[30px] font-semibold leading-none" />
                  </div>
                ))}
              </div>
            </div>
          ))}
          <div className="mt-1.5 border-t-[1.5px] border-dashed border-ink-3 pt-2.5">
            <div className="mb-2 text-sm">{lang==='hi'?'ऑर्डर लिया':'Booked on'} · {fmtDate(draft.orderedOn || openedOn,lang)}{draft.rush && (lang==='hi'?' · ज़रूरी':' · Urgent')}</div>
            {draft.delivery && (
              <div className="flex items-center gap-2.5 rounded-sm bg-tape-soft px-2.5 py-2">
                <Icon name="speaker" size={20} />
                <span className="text-[15px] font-semibold text-ink-2">{t('delivery', lang)}</span>
                <b className="text-[17px] font-bold">{fmtDate(draft.delivery, lang)}</b>
              </div>
            )}
            {draft.trial && (
              <div className="mt-1.5 flex items-center gap-2.5 rounded-sm bg-tape-soft px-2.5 py-2">
                <Icon name="speaker" size={20} />
                <span className="text-[15px] font-semibold text-ink-2">{lang === 'hi' ? 'ट्रायल' : 'Trial'}</span>
                <b className="text-[17px] font-bold">{fmtDate(draft.trial, lang)}</b>
              </div>
            )}
            <BillBreakdown value={draft} lang={lang} />
          </div>
        </div>

        <div className="flex items-baseline gap-3 px-5 pt-4">
          <h2 className="text-hi-hero font-bold">{lang === 'hi' ? 'सही है?' : 'Is it right?'}</h2>
          {lang === 'hi' && <span className="en text-base text-ink-2">Is it right?</span>}
        </div>
        <details className="mx-4 my-3"><summary>{lang==='hi'?'फिटिंग का सारांश':'Fitting record'}</summary>
          <p>{lang==='hi'?'सहेजने पर यह सारांश दुकान के संचालक द्वारा जाँचा हुआ माना जाएगा।':'Saving marks this summary as reviewed by the shop operator.'}</p>
          <ul>{fittingRecordLines(draft,lang).map((line,i)=><li key={i}>{line}</li>)}</ul>
          <label><input type="checkbox" checked={keepRecord} onChange={e=>{setKeepRecord(e.target.checked);recordRef.current=e.target.checked;}}/> {lang==='hi'?'इस ऑर्डर के साथ सारांश रखें':'Keep this summary with the order'}</label>
        </details>
        {draft.customerName && draft.items.some(it=>reusableChoices(it)) && <label className="form-field mx-4">
          <span>{lang==='hi'?'अगली बार के लिए डिज़ाइन पसंद':'Design preference for the next visit'}</span>
          <select value={rememberGroup} onChange={e=>{setRememberGroup(e.target.value);rememberRef.current=e.target.value;}}>
            <option value="">{lang==='hi'?'केवल इस ऑर्डर में':'This order only'}</option>
            {draft.items.map((it,i)=>reusableChoices(it) && <option key={it.groupId} value={it.groupId}>{i+1}. {it.catalogueTitle ?? garmentLabel(it.garment,lang)} · {requirementLines(reusableChoices(it),lang).join(', ')}</option>)}
          </select></label>}
        <Suspense fallback={null}><FittingAudioNote lang={lang} session={session.current} value={clip} onChange={c=>{setClip(c);clipRef.current=c;}}
          onBusy={v=>{clipBusyRef.current=v;setClipBusy(v);}} quiet={()=>{speechEpoch.current++;stopSpeaking();setSpeaking(false);playback.current.active=false;}}/></Suspense>
        <p className="mx-4">{lang==='hi'?'सहेजने के लिए “ऑर्डर सेव करो” बोलें।':'Say “save order” to finish.'}</p>
        {saveError && <p className="mx-4" role="alert">{saveError}</p>}
        <button type="button" disabled={busy || clipBusy} onClick={() => void doSave()} className="mx-4 mt-3.5 flex h-[72px] w-[calc(100%-32px)] items-center gap-3.5 rounded-md bg-ink px-4.5 text-left text-tape active:scale-[.99]">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-tape text-ink"><Icon name="check" size={22} strokeWidth={2.6} /></span>
          <span><b className="block text-[23px] font-bold leading-tight">{lang === 'hi' ? 'हाँ, सेव करो' : 'Yes, save it'}</b></span>
        </button>
        <button type="button" onClick={() => { phaseRef.current = 'listening'; setPhase('listening'); void say(t('whatToChange', voiceLang)); }} className="mx-4 mt-2.5 flex h-16 w-[calc(100%-32px)] items-center gap-3.5 rounded-md px-4.5 text-left shadow-[inset_0_0_0_2px_var(--color-ink)]">
          <Icon name="pencil" />
          <span><b className="block text-[19px] font-bold leading-tight">{lang === 'hi' ? 'नहीं, बदलना है' : 'No, change something'}</b></span>
        </button>
        <div className="flex items-center gap-2 px-5 pt-4 text-[15px] font-semibold text-ink-2">
          <span className="grid h-[22px] w-[22px] place-items-center rounded-full bg-ink text-tape"><Icon name="mic" size={13} strokeWidth={2.6} /></span>
          {listening ? (lang === 'hi' ? 'सुन रहे हैं। बोलिए “हाँ” या “नहीं”।' : 'Listening. Say “yes” or “no”.') :
            speaking ? t('readBack',lang) : <button type="button" onClick={toggleMic}>{lang==='hi'?'बोलकर जवाब दें':'Answer by voice'}</button>}
        </div>
      </div>
    );
  }

  /* ------------------------------ LISTENING ------------------------------ */
  const lastHeard = heard[heard.length - 1];
  return (
    <div className="capture-layout relative min-h-dvh bg-ink text-sheet">
      <section className="capture-head" aria-label={t('newOrder', lang)}>
      <div className="flex h-[60px] items-center gap-2 px-2.5">
        <IconButton icon="x" label={t('back', lang)} tone="raised" onClick={() => { session.current?.stop(); onBack(); }} />
        <div className="min-w-0 flex-1">
          <b className="block text-[19px] font-bold leading-tight">{t('newOrder', lang)}</b>
          <span className="en block text-en-sub text-ink-soft">{lang === 'hi' ? 'पर्ची' : 'Slip'} {'NP-' + String(slipNo).padStart(4, '0')}</span>
        </div>
        <IconButton icon="keyboard" label={t('typeInstead', lang)} tone="raised" onClick={() => document.getElementById('cmd-in')?.focus()} />
      </div>

      <div className="flex items-center gap-2.5 px-5 pt-0.5">
        <span className={`h-2.5 w-2.5 rounded-full ${listening ? 'bg-red shadow-[0_0_0_3px_rgb(200_35_26/.35)]' : 'bg-ink-soft'}`} />
        <b className="text-xl font-bold leading-snug text-tape">
          {ls === 'starting' ? (lang === 'hi' ? 'माइक तैयार हो रहा है…' : 'Preparing microphone…') : settling ? (lang === 'hi' ? 'आखिरी नाप लिख रहे हैं…' : 'Finishing the last phrase…') : ls === 'processing' ? (lang === 'hi' ? 'सुन रहे हैं · नाप लिखा जा रहा है' : 'Listening · transcribing') : ls === 'denied' ? t('micDenied', lang) : ls === 'error' ? (lang === 'hi' ? 'आखिरी बात लिख नहीं पाए। फिर बोलें या नीचे लिखें।' : 'The last phrase could not be transcribed. Repeat it or type it below.') : ls === 'unsupported' ? t('noSpeech', lang) : speaking ? (lang === 'hi' ? 'बोल रही हूँ' : 'Speaking') : listening ? t('listening', lang) : t('tapToSpeak', lang)}
        </b>
        {listening && !speaking && lang === 'hi' && <span className="en text-en-sub text-ink-soft">Listening</span>}
        <span className="num ml-auto text-base font-semibold text-ink-soft">{fmtTimer(secs)}</span>
      </div>
      {recoveryFailed && <p role="alert" className="mx-5">{lang==='hi'?'ड्राफ़्ट की कॉपी नहीं बन पाई। फ़िटिंग बंद करने से पहले ऑर्डर सहेजें।':'Draft recovery is unavailable. Save this order before closing the fitting.'}</p>}
      {unsaved && !hasContent(draft) && <div role="status" className="mx-5 mt-2 flex flex-wrap items-center gap-2 rounded-sm bg-tape/20 px-3 py-2 text-[16px]">
        <span className="min-w-0 flex-1 font-semibold">{lang === 'hi' ? 'अधूरा ऑर्डर बचा है' : 'An unsaved order is waiting'}{unsaved.customerName ? ` · ${unsaved.customerName}` : ''}{unsaved.items[0]?.garment ? ` · ${garmentLabel(unsaved.items[0].garment, lang)}` : ''}</span>
        <button type="button" className="h-11 rounded-sm bg-tape px-4 font-bold text-ink" onClick={() => { const d = { ...unsaved, orderedOn: unsaved.orderedOn ?? openedOn }; draftRef.current = d; setDraft(d); setUnsaved(undefined); }}>{lang === 'hi' ? 'खोलें' : 'Open'}</button>
        <button type="button" className="h-11 rounded-sm px-3 font-semibold shadow-[inset_0_0_0_2px_currentColor]" onClick={() => { dropUnsaved(); setUnsaved(undefined); }}>{lang === 'hi' ? 'हटाएँ' : 'Discard'}</button>
      </div>}
      <label className="garment-choice">{lang==='hi'?'कपड़ा':'Garment'}
        <select aria-label={lang==='hi'?'कपड़ा':'Garment'} value={active.garment ?? ''} onChange={e=>pickGarment(e.target.value)}>
          <option disabled value="">{lang==='hi'?'कपड़ा चुनें':'Choose garment'}</option>
          {PICK.map(g=><option key={g} value={g}>{garmentLabel(g,lang)}</option>)}
        </select></label>
      {fitMenu && fitMenu.scope===fitScope(draft) && <section className="fit-history-choice mx-5" aria-label={lang==='hi'?'पुराना नाप चुनें':'Choose a past fit'}>
        <strong>{lang==='hi'?'कौन सा पुराना नाप?':'Which past fit?'}</strong>
        {fitMenu.fits.map((f,i)=><button type="button" key={i} onClick={()=>handleText(String(i+1))}>{i+1}. {describeFit(f,lang)}</button>)}
      </section>}
      {(micOn || lastHeard || interim || unspoken || fitPrompt) && <section className="voice-transcript call-pane mx-5 mt-3" aria-label={lang==='hi'?'बोले हुए शब्द':'Transcript'}>
        <div className="voice-transcript-title">{micOn ? (lang==='hi'?'Naap से बात चल रही है':'On a call with Naap') : (lang==='hi'?'बोले हुए शब्द':'Transcript')}{interim && <small>{lang==='hi'?'सुन रही हूँ…':'Live…'}</small>}</div>
        {/* A call: the tailor's words, then Naap's answer under them. Before anything is heard, only Naap's greeting shows. */}
        {(interim || lastHeard || !fitPrompt) && <p className={'call-you'+(interim?' voice-partial':'')}><b>{lang==='hi'?'आप':'You'}</b><span>{screenSpeech(interim || lastHeard || '',lang) || (lang==='hi'?'माइक पर बोलें। आपके शब्द यहाँ दिखेंगे।':'Speak into the microphone. Your words will appear here.')}</span></p>}
        {(heard.length>1 || lastHeard && screenSpeech(lastHeard,lang)!==lastHeard) && <details><summary>{lang==='hi'?'पूरी बातचीत':'Full transcript'} ({heard.length})</summary>
          <ol>{heard.map((line,i)=><li key={i}>{line}</li>)}</ol></details>}
        {fitPrompt && <p role="status" className="call-naap"><b>Naap</b><span>{fitPrompt}</span></p>}
        <AgentTrace trace={trace} lang={lang} />
        <button type="button" className="text-button catalogue-link" onClick={() => void openPanel('catalogue')}><Icon name="hanger" size={17}/>{lang==='hi'?'कैटलॉग से डिज़ाइन चुनें':'Pick a design from the catalogue'}</button>
        {unspoken && <div role="status"><small>{lang==='hi'?'आवाज़ उपलब्ध नहीं है':'Voice unavailable'}</small><p>{screenSpeech(unspoken,lang)}</p>
          <button className="text-button" type="button" onClick={()=>void say(unspoken)}>{lang==='hi'?'फिर सुनें':'Retry voice'}</button></div>}
      </section>}
      <MeasurementBoard key={activeIdx+':'+(active.garment ?? '')} update={editItem=>{
        const d=draftRef.current;
        if(!d.items[activeIdx] || d.items[activeIdx].garment!==active.garment) return;
        const next={...d,items:d.items.map((it,i)=>i===activeIdx?editItem(it):it)};
        draftRef.current=next; setDraft(next);
      }} draft={draft} lang={lang} landed={landed} previous={prev[active.garment??'-']}
        flagged={issue?.item===activeIdx?issue.key:undefined} unchecked={unchecked} provisional={provisional} awaiting={awaitingField}
        noWords={noWords} unclear={repeat} heardValue={heardValue} processing={ls==='processing' || settling}
        onItem={index=>void pickGarment(draft.items[index].garment ?? '',index)}
        onEdit={(key,suggested)=>setEdit({kind:'m',item:activeIdx,key,suggested})}
        carried={initial?.repeatFrom === undefined || carriedOk ? [] : (Object.keys(initial.items[activeIdx]?.measurements ?? {}) as FieldKey[])
          .filter((k) => !retaken.has(activeIdx + '.' + k) && draft.items[activeIdx]?.measurements[k] === initial.items[activeIdx]?.measurements[k])}
        onConfirmCarried={() => setCarriedOk(true)}/>
        {/* “किसका ऑर्डर है?” — asked once when she finishes without naming the customer. */}
        {askingName && !draft.customerName && (
          <div className="mx-5 mt-3 rounded-md border-2 border-tape bg-sheet p-3.5 text-ink" role="status">
            <p className="text-[19px] font-bold leading-snug">{lang === 'hi' ? 'किसका ऑर्डर है?' : 'Whose order is this?'}</p>
            <p className="mt-0.5 text-[15px] text-ink-3">{lang === 'hi' ? 'ग्राहक का नाम बोलिए, या यहाँ लिखिए।' : 'Say the customer’s name, or type it here.'}</p>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <button type="button" onClick={() => setEdit({ kind: 'meta', key: 'customerName' })} className="h-14 rounded-md text-center bg-ink text-[17px] font-bold text-tape">{lang === 'hi' ? 'नाम लिखें' : 'Type name'}</button>
              <button type="button" onClick={() => { conv.current.closeName(); sync(); void review(); }} className="h-14 rounded-md text-center text-[17px] font-bold shadow-[inset_0_0_0_2px_var(--color-ink)]">{lang === 'hi' ? 'बिना नाम आगे' : 'Skip'}</button>
            </div>
          </div>
        )}
        {/* A question, not a decision: one tap applies it, or it is dropped. */}
        {proposal && (
          <div className="mx-5 mt-3 rounded-md border-2 border-dashed border-[#6F8BDB] bg-sheet p-3.5 text-ink" role="status">
            <p className="text-[15px] font-bold text-[#2B4FB8]">{proposal.change ? (lang === 'hi' ? 'बदलाव का सुझाव · अभी कुछ नहीं बदला' : 'Suggested change · nothing changed yet') : (lang === 'hi' ? 'इस सुझाव की पुष्टि करें' : 'Confirm this suggestion')}</p>
            <p className="mt-1 text-[18px] font-semibold leading-snug">“{proposal.text}”</p>
            {!proposal.change && proposal.result.items.some(it=>Object.keys(it.measurements).length) && <p className="mt-1">
              {garmentLabel(draft.items[conv.current.proposal?.item ?? activeIdx]?.garment,lang)} · {proposal.result.items.flatMap(it=>Object.entries(it.measurements).map(([key,value])=>fieldLabel(key as FieldKey,lang)+' '+fmtNum(value!)+'″')).join(', ')}
            </p>}
            {proposal.change && <p className="mt-2 flex items-baseline gap-2 text-[20px] font-bold"><span>{fieldLabel(proposal.change.key, lang)}</span>
              <span className="num text-ink-3 line-through">{fmtNum(proposal.change.from)}″</span><span aria-hidden="true">→</span><span className="num text-[#2B4FB8]">{fmtNum(proposal.change.to)}″</span></p>}
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <button type="button" onClick={() => { const step = conv.current.acceptProposal(draftRef.current, proposal, phaseRef.current); const nd = withLog(draftRef.current, step.draft, 'voice'); draftRef.current = nd; setDraft(nd); if (step.landed) setLanded(step.landed); setProposal(undefined); sync(); }}
                className="h-14 rounded-md text-center bg-ink text-[17px] font-bold text-tape">{lang === 'hi' ? 'यही लगाएँ' : 'Apply it'}</button>
              <button type="button" onClick={() => { conv.current.dismissProposal(); sync(); }} className="h-14 rounded-md text-center text-[17px] font-bold shadow-[inset_0_0_0_2px_var(--color-ink)]">{lang === 'hi' ? 'रहने दें' : 'Leave it'}</button>
            </div>
          </div>
        )}
        {/* Naap Check */}
        {issue && (
          <div className="mx-5 mt-3 rounded-md border-2 border-red bg-sheet p-3.5 text-ink" role="alert">
            <div className="flex items-center gap-2 text-[15px] font-bold text-red"><Icon name="alert" size={18} />{lang === 'hi' ? 'नाप जाँच' : 'Naap Check'}</div>
            <p className="mt-1 text-[18px] font-semibold leading-snug">{issuePrompt(issue, lang, draft.customerName)}</p>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <button type="button" onClick={() => { conv.current.confirmIssue(draftRef.current); sync(); }} className="h-14 rounded-md text-center bg-ink text-[17px] font-bold text-tape">{lang === 'hi' ? 'हाँ, सही है' : 'Yes, correct'}</button>
              <button type="button" onClick={() => { const nd = structuredClone(draft);
                if (issue.prev !== undefined) nd.items[issue.item].measurements[issue.key] = issue.prev;
                else delete nd.items[issue.item].measurements[issue.key];
                conv.current.context = {item:issue.item,field:issue.key,awaiting:true};
                conv.current.nextIssue(); const logged = withLog(draftRef.current, nd, 'tap'); draftRef.current = logged; setDraft(logged); sync(); }}
                className="h-14 rounded-md text-center text-[17px] font-bold shadow-[inset_0_0_0_2px_var(--color-ink)]">{issue.prev !== undefined ? (lang === 'hi' ? `पुराना रखो (${issue.prev})` : `Keep ${issue.prev}`) : (lang === 'hi' ? 'फिर बोलूँगी' : 'I will repeat')}</button>
            </div>
          </div>
        )}

        {/* Read-back: what Naap heard since the last check, approved by voice ("हाँ") or here. */}
        {asked && !issue && (
          <div className="readback-card mx-5 mt-3 rounded-md border-2 border-tape bg-sheet p-3.5 text-ink" role="status">
            <div className="flex items-center gap-2 text-[15px] font-bold"><Icon name="check" size={17} />{lang === 'hi' ? 'Naap ने यह सुना' : 'Naap heard'}</div>
            <p className="mt-1 text-[20px] font-semibold leading-snug">{asked.map(a => `${fieldLabel(a.key, lang)} ${fmtNum(draft.items[a.item]?.measurements[a.key] ?? a.value)}″`).join(' · ')}</p>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <button type="button" onClick={() => { conv.current.approveAsked(draftRef.current); earcon.tick(); sync(); }} className="h-14 rounded-md text-center bg-ink text-[17px] font-bold text-tape">{lang === 'hi' ? 'हाँ, लिखो' : 'Yes, write it'}</button>
              <button type="button" onClick={() => handleText(lang === 'hi' ? 'नहीं' : 'no')} className="h-14 rounded-md text-center text-[17px] font-bold shadow-[inset_0_0_0_2px_var(--color-ink)]">{lang === 'hi' ? 'बदलना है' : 'Change it'}</button>
            </div>
          </div>
        )}

      {recording && <p role="status" className="mx-5 mt-2 flex flex-wrap items-center gap-2 rounded-sm bg-sheet px-3 py-2 text-[15px] ring-1 ring-rule">
        <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-full bg-[#B3261E]" />
        <span className="font-semibold">{lang==='hi'?'बातचीत रिकॉर्ड हो रही है':'Recording this call'}</span>
        <span className="text-ink-3">{lang==='hi'?'ऑर्डर के साथ इसी फ़ोन पर, डिलीवरी के 30 दिन बाद अपने-आप हटेगी':'Kept with the order on this phone, deleted 30 days after delivery'}</span>
        <button type="button" className="ml-auto min-h-11 rounded-sm px-3 font-semibold underline" onClick={() => { callRec.current.discard(); setRecording(false); }}>{lang==='hi'?'मत रखो':"Don't keep"}</button>
      </p>}
      {engineStatus==='cloud-busy' && <p role="status" className="mx-5 mt-2 rounded-sm bg-tape/25 px-3 py-2 text-[15px] font-semibold">{lang==='hi'?'ऑनलाइन पहचान व्यस्त है। अब फ़ोन की अपनी पहचान से सुन रहे हैं। आख़िरी नाप दोबारा बोलिए।':'Online recognition is busy. Now listening with the phone’s own recognition. Say the last measurement again.'}</p>}
      <details className="fitting-voice-settings mx-5"><summary>{lang==='hi'?'माइक और भाषा':'Microphone & language'} · {SPEECH_LANGS.find(l=>l.code === speechLang)?.label ?? speechLang}</summary>
      <div className="mt-2 flex items-center gap-2 text-sm text-ink-soft"><label htmlFor="fitting-language">{lang==='hi'?'बोलने की भाषा':'Speaking language'}</label>
        <select id="fitting-language" className="rounded-sm border border-ink-soft bg-ink px-2 py-1 text-sheet" value={speechLang}
          disabled={listening || ls==='starting' || ls==='paused' || settling} onChange={e=>onSpeechLang(e.target.value)}>
          {SPEECH_LANGS.map(v=><option key={v.code} value={v.code}>{v.label}</option>)}
        </select></div>
      <div className="mx-5 mt-2 text-sm text-ink-soft">
        {providers.groq && DEBUG ? <label>{lang==='hi'?'आवाज़ पहचान':'Recognition'} <select aria-label={lang==='hi'?'आवाज़ पहचान':'Recognition engine'} className="rounded-sm border border-ink-soft bg-ink px-2 py-1 text-sheet"
          disabled={micOn || settling} value={preferredEngine} onChange={e=>{const v=e.target.value as VoiceEngine;onEngineChange(v);setEngineStatus(v);}}>
          <option value="local">{lang==='hi'?'इस कंप्यूटर पर':'On this computer'}</option><option value="groq">{lang==='hi'?'ऑनलाइन आवाज़ पहचान':'Online speech recognition'}</option></select></label> :
          DEBUG && engineStatus!=='browser' && (lang==='hi'?'आवाज़ पहचान · इस कंप्यूटर पर':'Recognition · On this computer')}
        {engineStatus==='fallback' && <p role="status">{lang==='hi'?'Groq उपलब्ध नहीं है। अब इस कंप्यूटर पर सुन रहे हैं।':'Groq is unavailable. Using local recognition.'}</p>}
        {engineStatus==='browser' && <p role="status">{lang==='hi'?'ब्राउज़र की आवाज़ पहचान चालू है।':'Using browser speech recognition.'}</p>}
      </div>
      {devices.length>1 && <label className="mx-5 mt-2 block text-sm">{lang==='hi'?'माइक्रोफ़ोन':'Microphone'} <select disabled={micOn || settling} value={micDevice??''} onChange={e=>onDeviceChange(e.target.value)} className="max-w-full rounded-sm border border-ink-soft bg-ink px-2 py-1 text-sheet">
        <option value="">{lang==='hi'?'डिवाइस का डिफ़ॉल्ट':'System default'}</option>{devices.map((d,i)=><option key={d.deviceId} value={d.deviceId}>{d.label || 'Mic '+(i+1)}</option>)}</select></label>}
      <p className="mt-2 text-sm text-ink-soft">{lang==='hi'?'आखिरी नाप सुनने के लिए “नाप दोहराओ” बोलें।':'Say “repeat the last measurement” to hear it back.'}</p>
      </details>
        {!micOn && <p className="mx-5 mt-2 text-[15px] leading-snug text-ink-soft">{lang==='hi'?'सहमति मिलने पर माइक चालू करें। आवाज़ पहचानने के लिए ऑनलाइन सेवा का उपयोग हो सकता है।':'Start the mic with everyone’s agreement. Speech may be processed by the selected online service.'}</p>}
      {engineStatus!=='browser' && engineStatus!=='cloud-busy' && <label className="voice-level mx-5 mt-3">{lang==='hi'?'माइक का स्तर':'Mic level'} <meter ref={meter} min={0} max={1} defaultValue={0}/></label>}



      <form className="cmdbar mx-5 mt-4" onSubmit={(e) => {
        e.preventDefault();
        if (typed.trim()) { setHeard(h=>[...h.slice(-199),typed.trim()]);handleText(typed);setTyped(''); }
      }}>
        <label className="cmd-lbl" htmlFor="cmd-in">{lang === 'hi' ? 'बोलिए, या यहाँ लिखिए' : 'Say it, or type it here'}</label>
        <div className="cmd-row">
          <input id="cmd-in" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" inputMode="text" enterKeyHint="send"
            placeholder={lang === 'hi' ? 'कमर 24, छाती 34, लंबाई 42' : 'waist 24, chest 34, length 42'} aria-label={t('typeInstead', lang)} />
          <button type="submit" aria-label={t('done', lang)} disabled={!typed.trim()}><Icon name="arrow" size={18} /></button>
        </div>
        <div className="cmd-eg" aria-hidden="true">{(lang === 'hi' ? ['कमर 24', 'छाती 34 कमर 30', 'कंधा 15 बाजू 22'] : ['waist 24', 'chest 34 waist 30', 'shoulder 15 sleeve 22']).map((x) => <button type="button" key={x} onClick={() => setTyped(x)}>{x}</button>)}</div>
      </form>
      </section>

      {!!possible.length && <section aria-label={lang==='hi'?'ग्राहक चुनें':'Choose customer'} className="mx-5 my-3">
        <p>{lang==='hi'?'ग्राहक के फ़ोन के आखिरी चार अंक बोलें या चुनें।':'Say the last four phone digits or choose the customer.'}</p>
        {possible.map(c=><button className="secondary" key={c.id} onClick={()=>chooseContact(c)}>{c.name} · {c.phone?.slice(-4) || '#'+c.id}</button>)}
        <button className="text-button" onClick={()=>chooseContact()}>{lang==='hi'?'नया ग्राहक':'New customer'}</button>
      </section>}
      {/* paper panel */}
      <div className="capture-paper relative mt-4 min-h-[calc(100dvh-320px)] rounded-t-lg bg-paper pb-48 text-ink">
        <div className="flex items-center gap-3 px-5 pt-4">
          <button type="button" className="min-w-0 flex-1 text-left" onClick={() => openPanel('contact')}>
            <b className="block truncate text-[22px] font-bold leading-[1.45]">{draft.customerName ? screenName(draft.customerName,lang) : <span className="text-ink-3">{t('namePh', lang)}</span>}</b>
            <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] font-medium text-ink-3">
              {match && <span className="inline-flex h-6 items-center gap-1 rounded-[6px] bg-ink px-2 text-[13px] font-semibold text-tape"><Icon name="check" size={13} strokeWidth={2.8} />{lang === 'hi' ? 'पुराना ग्राहक' : 'Returning'}</span>}
              {match && <span>{match.orders} {lang === 'hi' ? 'ऑर्डर' : match.orders === 1 ? 'order' : 'orders'}</span>}
              {draft.phone && <span className="num">· {draft.phone}</span>}
            </span>
          </button>
          <div className="flex-none text-right">
            <b className="block text-lg font-bold leading-tight">{garmentLabel(active?.garment, lang)}</b>
            <span className="en block text-en-sub text-ink-3">{active?.garment ? (lang === 'hi' ? `${garmentLabel(active.garment, 'en')} · इंच` : 'Inches') : (lang === 'hi' ? 'कपड़े का नाम बोलें' : 'Say the garment')}</span>
          </div>
        </div>

        <div className="order-detail-actions">
          <button type="button" className="secondary" onClick={() => openPanel('contact')}><Icon name="user" size={16} />{t('customerDetails',lang)}</button>
          <button type="button" className="primary" onClick={() => openWork.current()}><Icon name="scissors" size={16} />{t('workDetails',lang)}</button>
        </div>
        {match?.preferences && <p className="draft-note">{t('preferences',lang)} · {match.preferences}</p>}
        <button className="text-button catalogue-link" onClick={() => openPanel('catalogue')}><Icon name="hanger" size={17}/>{t('addFromCatalogue',lang)}</button>

        <LiveSlip draft={draft} lang={lang} landed={landed} />
        {/* delivery and money */}
        <div className="mx-5 mt-4 grid grid-cols-2 gap-2">
          <label className="col-span-2 flex min-h-14 items-center justify-between gap-2 rounded-md bg-sheet px-3.5 ring-1 ring-rule">
            <span>{lang==='hi'?'ऑर्डर लेने की तारीख':'Booked on'}</span>
            <input type="date" value={draft.orderedOn || openedOn} onChange={e=>setDraft({...draft,orderedOn:e.target.value || undefined})}/>
          </label>
          <label className="col-span-2 flex min-h-11 items-center gap-2 px-1"><input type="checkbox" checked={!!draft.rush} onChange={e=>setDraft({...draft,rush:e.target.checked})}/>
            {lang==='hi'?'ज़रूरी ऑर्डर':'Mark as urgent'}</label>
          <button type="button" onClick={() => setEdit({ kind: 'meta', key: 'delivery' })} className="col-span-2 flex h-14 items-center gap-2.5 rounded-md bg-sheet px-3.5 text-left ring-1 ring-rule">
            <Icon name="book" size={20} />
            <Bi hi={<span className="text-[15px] font-semibold text-ink-2">{t('delivery', lang)}</span>} />
            <b className="ml-auto text-[17px] font-bold">{draft.delivery ? fmtDate(draft.delivery, lang) : <span className="font-medium text-ink-3">—</span>}</b>
          </button>
          <button type="button" onClick={() => setEdit({ kind: 'meta', key: 'trial' })} className="col-span-2 flex h-14 items-center gap-2.5 rounded-md bg-sheet px-3.5 text-left ring-1 ring-rule">
            <Icon name="book" size={20} />
            <span className="text-[15px] font-semibold text-ink-2">{lang === 'hi' ? 'ट्रायल की तारीख' : 'Trial date'}</span>
            <b className="ml-auto text-[17px] font-bold">{draft.trial ? fmtDate(draft.trial, lang) : <span className="font-medium text-ink-3">—</span>}</b>
          </button>
          {!draft.materials?.length && draft.shipping === undefined && (['price', 'advance'] as const).map((k) => (
            <button key={k} type="button" onClick={() => setEdit({ kind: 'meta', key: k })} className="flex h-14 items-center justify-between rounded-md bg-sheet px-3.5 ring-1 ring-rule">
              <span className="text-[15px] font-semibold text-ink-2">{t(k === 'price' ? 'stitchingFee' : k, lang)}</span>
              <span className="num text-[22px] font-semibold">{draft[k] !== undefined ? `₹${draft[k]}` : <span className="text-ink-3">—</span>}</span>
            </button>
          ))}
          {(!!draft.materials?.length || draft.shipping !== undefined) && <div className="col-span-2"><BillBreakdown value={draft} lang={lang} /></div>}
          {!draft.materials?.length && draft.shipping === undefined && balance !== undefined && <div className="col-span-2 text-right text-[15px] font-semibold text-ink-2">{t('balance', lang)} <span className="num text-lg font-extrabold text-ink">₹{balance}</span></div>}
          {draft.price !== undefined && draft.price > 0 && <div className="col-span-2"><UpiQr shopName={studio?.shopName ?? 'Naap'} lang={lang} note="Naap order"
            options={[...(draft.advance ? [{ label: lang==='hi'?'एडवांस':'Advance', amount: draft.advance }] : []), { label: lang==='hi'?'पूरा बिल':'Full bill', amount: billTotals(draft).total ?? draft.price }]} /></div>}
          {draft.notes && <div className="col-span-2 rounded-md bg-sheet p-3 text-[16px] ring-1 ring-rule"><span className="text-ink-3">{t('notes', lang)}: </span>{draft.notes}</div>}
        </div>


      </div>

      {/* dock */}
      <div className="order-dock fitting-dock fixed inset-x-0 bottom-0 z-20 mx-auto bg-paper text-ink">
        <div className="flex items-center gap-3">
          <button type="button" onClick={toggleMic} disabled={settling || speaking || !!demo} aria-pressed={micOn} className="voice-dock-mic">
            <Icon name={micOn?'pause':'mic'} size={22}/>{micOn?(lang==='hi'?'रोकें':'Stop'):(lang==='hi'?'बोलें':'Speak')}</button>
          <button type="button" disabled={settling || (!hasContent(draft) && !listening)} onClick={() => {
            const q = conv.current.askName(draftRef.current); sync();
            if (q) void say(q); else void review();
          }}
            className="flex min-h-12 flex-1 items-center gap-3 rounded-md bg-tape px-4.5 text-left text-ink disabled:opacity-40 active:bg-tape-deep">
            <span><b className="block text-xl font-bold leading-tight">{lang === 'hi' ? 'हो गया, सुनाओ' : 'Done, read back'}</b></span>
            <Icon name="arrow" className="ml-auto" />
          </button>
        </div>
      </div>

      {photoError && <p role="alert">{lang==='hi'?'फ़ोटो सहेज नहीं पाए।':'Could not save the reference photo.'}</p>}
      {micNotice && <Sheet title={lang==='hi'?'फिटिंग का माइक':'Fitting microphone'} onClose={()=>setMicNotice(false)}>
        <p>{lang==='hi'?'माइक नाप और काम के निर्देश लिखता है। चुनी हुई ऑनलाइन सेवा आवाज़ प्रोसेस कर सकती है। सभी की सहमति से शुरू करें।':'The mic fills measurements and work instructions. The selected online service may process speech. Start when everyone agrees.'}</p>
        <button type="button" className="primary" onClick={()=>{setMicNotice(false);void toggleMic();}}>{lang==='hi'?'सुनना शुरू करें':'Start listening'}</button>
        <button type="button" className="secondary" onClick={()=>setMicNotice(false)}>{lang==='hi'?'लिखकर भरें':'Use the form'}</button>
      </Sheet>}
      {panel === 'catalogue' && <Sheet title={t('catalogue',lang)} onClose={() => setPanel(null)}>
        <DesignGallery lang={lang} onChoose={async (design) => { try { const selected = await designWithPhoto(design); setRoutedInstruction(''); await openPanel('work'); setDraft((d) => addDesign(d, selected)); } catch { setPhotoError(true); } }} />
        <button className="secondary wide" onClick={() => setPanel(null)}>{t('cancel',lang)}</button>
      </Sheet>}
      {panel === 'work' && <WorkSheet initialInstruction={routedInstruction} onVoiceApplied={(work,active,source)=>{
        setDraft(d=>withLog(d,{...d,...work,active},source));
      }} channel={{microphone:()=>session.current,toggle:toggleMic,remember:text=>setHeard(h=>[...h.slice(-199),text]),subscribe:subscribeWorksheet,state:ls,transcript:heard}} value={draft} lang={lang} speechLang={speechLang} engine={preferredEngine} micDevice={micDevice} onClose={() => setPanel(null)} onSave={(work,finish) => {
        setDraft(d=>withLog(d,{...d,...work,items:work.items.length ? work.items : [{measurements:{}}],active:Math.max(0,Math.min(d.active,work.items.length-1))},'tap'));
        setPanel(null);
        if (finish) {
          const question=conv.current.askName(draftRef.current);sync();
          if (question) void say(question);else void review();
        }
      }} />}
      {panel === 'contact' && <ContactSheet forOrder lang={lang} customerId={draft.customerId ?? match?.id}
        initial={{ name:draft.customerName ?? '', phone:draft.phone ?? match?.phone, address:draft.address ?? match?.address, homeName:draft.homeName ?? match?.homeName }}
        onClose={() => setPanel(null)} onSave={(c,id) => {
          setDraft((d) => ({ ...d, customerId:id, newCustomer:id===undefined, customerName:c.name, phone:c.phone, address:c.address, homeName:c.homeName })); setPanel(null);
        }} />}
      {edit && edit.kind === 'meta' && (edit.key === 'delivery' || edit.key === 'trial') && (() => {
        const key = edit.key;
        const pick = (iso: string | undefined) => { const nd = { ...draftRef.current, [key]: iso }; draftRef.current = nd; setDraft(nd); };
        return <Sheet title={key === 'trial' ? (lang === 'hi' ? 'ट्रायल की तारीख' : 'Trial date') : t('delivery', lang)} onClose={() => setEdit(null)}>
          <DayLoadPicker lang={lang} value={draft[key]} onPick={pick} />
          {draft[key] && <button type="button" onClick={() => pick(undefined)} className="mt-3 flex h-12 w-full items-center justify-center rounded-md text-[16px] font-semibold text-ink-2 ring-1 ring-rule">{lang === 'hi' ? 'तारीख हटाएँ' : 'Clear the date'}</button>}
          <button type="button" onClick={() => setEdit(null)} className="mt-4 flex h-14 w-full items-center justify-center rounded-md bg-ink font-bold text-tape">{t('done', lang)}</button>
        </Sheet>;
      })()}
      {edit && (edit.kind === 'm' || (edit.key !== 'delivery' && edit.key !== 'trial')) && (
        <EditSheet lang={lang}
          numeric={edit.kind === 'm' || edit.key === 'price' || edit.key === 'advance'}
          fractions={edit.kind === 'm'}
          phone={edit.kind === 'meta' && edit.key === 'phone'}
          title={edit.kind === 'm' ? fieldLabel(edit.key, lang) : t(edit.key === 'customerName' ? 'namePh' : edit.key === 'phone' ? 'phonePh' : edit.key === 'price' ? 'stitchingFee' : edit.key === 'trial' ? 'delivery' : edit.key, lang)}
          value={edit.kind === 'm' ? (edit.suggested ?? draft.items[edit.item].measurements[edit.key]) : draft[edit.key]}
          onSave={saveEdit} onClose={() => setEdit(null)} />
      )}
    </div>
  );
}
