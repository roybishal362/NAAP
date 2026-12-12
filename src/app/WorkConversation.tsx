import { stitchingQuote, unbasedStitching } from '../lib/stitchingQuote.ts';
import { money } from '../lib/billing.ts';
import { replyLanguage, screenSpeech } from '../lib/translit.ts';
import { chosenPosition, garmentTarget, groupInstruction } from '../lib/garmentTarget.ts';
import { fitClarification, questionChoices, questionText, selectQuestion } from '../lib/fittingQuestions.ts';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FittingVoice, fittingSupported, voiceOptions } from '../lib/fittingVoice.ts';
import { applyWork, conversationPhrases, hearWork, isReadbackEcho, workConfirmation, workLines, workReadback, type WorkValue } from '../lib/workTurn.ts';
import { groupCatalogueClauses, readBatchPlan, SpokenGroups } from '../lib/batchPlan.ts';
import { specialistJobs } from '../lib/fittingRouter.ts';
import { requestWorkReview } from '../lib/reviewWork.ts';
import { fittingPhrase, isNoise } from '../lib/dictation.ts';
import { piecePhotos } from '../lib/piecePhotos.ts';
import { garmentLabel, pieceFitLines, type Lang } from '../lib/format.ts';
import { prepareSpeech, releaseSpeechClips, speak, stopSpeaking, type ListenState } from '../lib/speech.ts';
import type { FittingChannel, FittingListener } from './fittingChannel.ts';
import type { ParseResult } from '../lib/parse.ts';
import { Icon } from './icons.tsx';

const hiText=(lang:Lang,hi:string,en:string)=>lang==='hi'?hi:en;

type Batch = { base:string; active:number; turns:ParseResult[]; revision:number; offered:boolean };
type Props = {initialInstruction?:string; channel?:FittingChannel; lang:Lang; speechLang?:string; engine:'local'|'groq'; micDevice?:string; active:number; onFinish?:()=>void; value:WorkValue; onApply:(v:WorkValue,source:'voice'|'tap')=>void; onBusyChange?:(busy:boolean)=>void};

function summary(value:WorkValue, batch:Batch, lang:Lang):string[] {
  const batchPlans=batch.turns.filter(r=>r.batchPlan);
  const preview = applyWork(value,batch.active,batch.turns);
  const itemLines=preview.items.flatMap((item,index)=>{
    const base=value.items[index];
    const measurements=Object.fromEntries(Object.entries(item.measurements).filter(([k,v])=>base?.measurements[k as keyof typeof item.measurements]!==v));
    const requirements=Object.fromEntries(Object.entries(item.requirements ?? {}).filter(([k,v])=>base?.requirements?.[k as keyof typeof item.requirements]!==v));
    const quantity=base?.quantity!==item.quantity ? item.quantity : undefined;
    const design=base?.design!==item.design ? item.design : undefined;
    const pieces=pieceFitLines(item,lang,base);
    if (base?.garment===item.garment && !pieces.length && !Object.keys(measurements).length && !Object.keys(requirements).length && !quantity && !design) return [];
    const addressed=batch.turns.filter(r=>r.workGroupId && r.workGroupId===item.groupId);
    const labels=addressed.length ? [...new Set(piecePhotos(item).filter(p=>!p.piece || addressed.some(r=>r.workPiece===p.piece)).map(p=>p.label).filter(Boolean))] : [];
    const header=addressed.length ? [(lang==='hi'?'समूह ':'Group ')+(index+1),item.catalogueTitle,...labels].filter(Boolean).join(' · ') : undefined;
    const fields=workLines({intent:'order',items:[{garment:item.garment,measurements,requirements,quantity,design}],removals:[],warnings:[]},lang);
    return [...(header ? [header] : []),...fields,...pieces];
  });
  const result:ParseResult = {items:[],intent:'order',removals:[],warnings:[]};
  for (const key of ['price','advance','shipping'] as const) if (preview[key] !== value[key]) result[key] = preview[key];
  result.materials = preview.materials?.filter((line)=>!value.materials?.some(m=>m.name.toLowerCase()===line.name.toLowerCase() && m.unit===line.unit && m.quantity===line.quantity && m.rate===line.rate));
  if (batchPlans.length && JSON.stringify(preview.items)!==JSON.stringify(value.items)) {
    const otherTurns=batch.turns.filter(r=>!r.batchPlan);
    const otherChanges=otherTurns.length ? summary(value,{...batch,turns:otherTurns},lang) : [];
    return [...batchPlans.flatMap(r=>r.batchPlan!.groups.map(g=>g.quantity+' × '+g.code)), ...otherChanges];
  }
  const quote=batch.turns.filter(t=>t.price!==undefined).at(-1)?.unitQuote;
  return [...itemLines,...(quote && result.price!==undefined ? [quote.count+' × '+money(quote.rate)+' = '+money(quote.total)] : []),...workLines(result,lang)];
}

export function WorkConversation(props:Props) {
  const {lang,active,value} = props, hi = lang==='hi';
  const latest = useRef(props);
  useLayoutEffect(()=>{ latest.current=props; });
  const [localState,setState]=useState<ListenState>('idle');
  const state=props.channel?.state ?? localState;
  const [input,setInput]=useState('');
  const [log,setLog]=useState<string[]>([]);
  const lastQuestion=useRef<{active:number; base:string; result:ParseResult} | undefined>(undefined);
  const [interim,setInterim]=useState('');
  const [feedback,setFeedback]=useState('');
  const [question,setQuestion]=useState('');
  const spokenLang=useRef<Lang>(props.speechLang==='en-IN' ? 'en' : 'hi');
  const turn=useRef(0);
  const askedAt=useRef(-1);
  const rateBasis=useRef<{base:string;amount:number;active:number}|undefined>(undefined);
  const targetQuestion=useRef<{base:string;ids:string[];results:{result:ParseResult;pieces?:Record<number,number>}[];prompt:(language:Lang)=>string}|undefined>(undefined);
  const [pending,setPending]=useState<Batch>();
  const pendingRef=useRef<Batch|undefined>(undefined);
  const [spokenGroups]=useState(()=>new SpokenGroups());
  const revision=useRef(0);
  const mic=useRef<FittingVoice|null>(null);
  const mounted=useRef(true);
  const reviewer=useRef<AbortController|null>(null);
  const [checking,setChecking]=useState(false);
  const speaking=useRef(false);
  const audible=useRef(-1);
  const [reading,setReading]=useState(false);
  const playback=useRef({words:'',echoUntil:0,generation:0});
  const waiting=useRef(false);
  const initialApplied=useRef(false);
  const open = ['starting','listening','hearing','processing','paused'].includes(state);
  const update = (batch?:Batch)=>{pendingRef.current=batch;setPending(batch);};
  const interrupt=useCallback(()=>{
    if (!speaking.current) return;
    playback.current.generation++;
    playback.current.echoUntil=performance.now()+1400;
    stopSpeaking();
    speaking.current=false;
    setReading(false);
    if (!waiting.current) mic.current?.resume();
  },[]);
  const apply = useCallback((source:'voice'|'tap')=>{
    const p=pendingRef.current;
    if (!p) return;
    interrupt();
    const cur=latest.current;
    if (cur.active!==p.active || JSON.stringify(cur.value)!==p.base) {
      setFeedback(cur.lang==='hi'?'विवरण बदल गया है। आखिरी बात फिर बोलें।':'The order changed during review. Repeat the last instruction.');update();return;
    }
    const next=applyWork(cur.value,p.active,p.turns);
    if (next.items.length > 20) {setFeedback(cur.lang==='hi'?'एक ऑर्डर में 20 समूह रख सकते हैं।':'An order can hold 20 garment groups.');update();return;}
    const openTarget=targetQuestion.current;
    if(openTarget?.base===p.base && openTarget.ids.every(id=>next.items.some(item=>item.groupId===id))) openTarget.base=JSON.stringify(next);
    cur.onApply(next,source); update(); setInput('');
    setFeedback(cur.lang==='hi'?'विवरण भर दिया।':'Added to design and billing.');
  },[interrupt]);
  const handle = useCallback((words:string, fromMic:boolean, uncertain=false)=>{
    const cur=latest.current;
    if (!words.trim() || !mounted.current) return;
    if (reviewer.current && fittingPhrase(words,{item:cur.active},true).result.intent==='confirm') return;
    if (fromMic && !uncertain) spokenLang.current=cur.speechLang==='auto' ? replyLanguage(words,spokenLang.current) : cur.speechLang?.startsWith('hi') ? 'hi' : cur.speechLang?.startsWith('en') ? 'en' : cur.lang;
    const token=++turn.current;
    setQuestion('');
    const ask=(message:(language:Lang)=>string)=>{
      setFeedback(message(cur.lang));
      if(fromMic && askedAt.current!==token) setQuestion(message(spokenLang.current));
    };
    if (!fromMic) interrupt();
    reviewer.current?.abort(); reviewer.current=null; setChecking(false);
    if (cur.channel) cur.channel.remember(words);
    else setLog(old=>[...old.slice(-199),words]);
    setInterim('');
    if (!fromMic || uncertain) spokenGroups.clear();
    let found=false;
    let discussed=false;
    const unresolved:string[]=[];
    const invalidate=()=>{
      interrupt();update();lastQuestion.current=undefined;targetQuestion.current=undefined;audible.current=-1;
    };
    if (/^\s*(?:no|nope|actually|correction|sorry|nahi|nahin|गलत|नहीं|नही)[,\s]+\S/iu.test(words)) invalidate();
    if (fitClarification(words,cur.lang)) {invalidate();ask(language=>fitClarification(words,language)!);return;}
    const basis=rateBasis.current;
    rateBasis.current=undefined;
    if (basis && basis.base===JSON.stringify(cur.value) && basis.active===cur.active && !uncertain) {
      const answer=words.trim().toLowerCase().replace(/[.!।]+$/u,'');
      if (/^(?:each|per (?:piece|item)|each piece|हर पीस|प्रति पीस|har piece)$/u.test(answer)) words='stitching '+basis.amount+' per piece';
      else if (/^(?:total|whole order|for the whole order|कुल|पूरे ऑर्डर का|poora order)$/u.test(answer)) words='total stitching '+basis.amount;
    }
    const target=targetQuestion.current;
    const answer=chosenPosition(words);
    if (target && target.base!==JSON.stringify(cur.value)) targetQuestion.current=undefined;
    if (targetQuestion.current && target && answer!==undefined) {
      const id=target.ids[answer-1];
      if (uncertain || !id) {ask(target.prompt);return;}
      const p=pendingRef.current;
      update({base:target.base,active:cur.active,turns:[...(p?.turns ?? []),...target.results.map(({result,pieces})=>({...result,workGroupId:id,workPiece:result.workPiece ?? pieces?.[cur.value.items.findIndex(it=>it.groupId===id)]}))],revision:++revision.current,offered:!fromMic});
      targetQuestion.current=undefined;setFeedback('');return;
    }
    const clauses=groupCatalogueClauses(conversationPhrases(words));
    for (const [i,clause] of clauses.entries()) {
      const groups=fromMic && !uncertain ? spokenGroups.read(clause,cur.active) : readBatchPlan(clause);
      if (groups && 'remaining' in groups) {
        ask(language=>language==='hi'?`बाकी ${groups.remaining} पीस का डिज़ाइन नंबर बताएं।`:`Give the design code for the remaining ${groups.remaining} ${groups.remaining===1?'piece':'pieces'}.`);
        return;
      }
      if (groups && (!('plan' in groups) || uncertain || (cur.value.items[cur.active]?.garment && groups.plan.garment!==cur.value.items[cur.active].garment))) {
        update();setFeedback(cur.lang==='hi'?'डिज़ाइन नंबर, पीस और कुल गिनती जाँचें।':'Check the design codes, piece counts and total for this garment.');
        return;
      }
      const p=pendingRef.current;
      const {result}=fittingPhrase(clause,{item:cur.active},true);
      if (result.intent==='finish' && cur.onFinish && clauses.length===1 && !uncertain) {
        if (targetQuestion.current) ask(targetQuestion.current.prompt);
        else if (p) ask(language=>language==='hi'?'पहले ये विवरण जाँचें।':'Confirm or correct the pending details first.');
        else cur.onFinish();
        return;
      }
      const items=p ? applyWork(cur.value,cur.active,p.turns).items : cur.value.items;
      const amount=unbasedStitching(clause,items);
      if (amount!==undefined) {
        invalidate();rateBasis.current={amount,base:JSON.stringify(cur.value),active:cur.active};
        ask(language=>language==='hi'?money(amount)+' हर पीस की सिलाई है या पूरे ऑर्डर की?': 'Is '+money(amount)+' per piece or for the whole order?');
        return;
      }
      const quote=stitchingQuote(clause,items);
      if (quote && quote!=='clarify' && !uncertain) {
        const change:ParseResult={intent:'order',items:[],warnings:[],removals:[],price:quote.total,unitQuote:quote};
        update({base:JSON.stringify(cur.value),active:cur.active,turns:[...(p?.turns??[]),change],revision:++revision.current,offered:!fromMic});
        found=true;continue;
      }
      if (quote || result.warnings.includes('order-total-needed')) {
        invalidate();
        discussed=true;
        ask(language=>language==='hi'?'पूरे ऑर्डर की अंतिम राशि बोलें।':'Say the final charge for the whole order.');
        continue;
      }
      if (targetQuestion.current && result.intent==='confirm') {ask(targetQuestion.current.prompt);return;}
      if (targetQuestion.current && result.intent==='deny') {targetQuestion.current=undefined;setFeedback('');}
      if (result.intent==='confirm' || result.intent==='deny') {
        discussed=true;
        if (result.intent==='deny' && clauses[i+1] && hearWork(clauses[i+1],cur.active,cur.lang)) continue;
        if (!p && result.intent === 'confirm' && !uncertain && lastQuestion.current?.active === cur.active && lastQuestion.current.base === JSON.stringify(cur.value)) {
          update({base:lastQuestion.current.base,active:cur.active,turns:[lastQuestion.current.result],revision:++revision.current,offered:!fromMic});
          found=true;
        } else if (p?.offered && !uncertain && (!fromMic || audible.current===p.revision)) { if (result.intent==='confirm') apply(fromMic?'voice':'tap'); else {update();setFeedback(cur.lang==='hi'?'ठीक है। सुधार बताएं।':'Discarded. Say the correction.');} }
        else if (p && uncertain) {
          // Repeat the figures. A weakly recognized approval must never change a charge.
          update({...p,offered:!fromMic,revision:++revision.current});
          ask(language=>language==='hi'?'जवाब साफ़ नहीं था। विवरण जाँचकर फिर बोलें।':'I missed your answer. Check the details and say it again.');
        }
        lastQuestion.current=undefined;
        continue;
      }
      lastQuestion.current=undefined;
      const read=groups && 'plan' in groups ? {question:false,result:{intent:'order',items:[],warnings:[],removals:[],batchPlan:groups.plan,batchLang:cur.lang} as ParseResult} : hearWork(groupInstruction(clause),cur.active,cur.lang);
      if (!read) {
        const target=garmentTarget(clause,cur.value.items,cur.active);
        if (target.scoped && !specialistJobs([groupInstruction(clause)]).length) {
          invalidate();
          discussed=true;ask(language=>hiText(language,'समूह, पीस और उसका नाप साथ बोलें।','Say the group or piece, followed by its measurement and value.'));continue;
        }
        if (!isNoise(clause) && clause.trim().split(/\s+/u).length>=3) unresolved.push(clause);
        continue;
      }
      const garmentDetails=read.result.items.some(it=>Object.keys(it.measurements).length || it.requirements || it.design || it.garment);
      if ((garmentDetails || read.result.items.some(it=>it.quantity!==undefined)) && !groups) {
        const target=garmentTarget(clause,cur.value.items,cur.active);
        if ((target.piece!==undefined || target.pieceByGroup) && (read.result.items.some(it=>it.quantity!==undefined || it.design || it.requirements) || !read.result.items.some(it=>Object.keys(it.measurements).length))) {
          discussed=true;ask(language=>hiText(language,'इस पीस के लिए नाप और संख्या बोलें।','Say the measurement and value for this piece.'));continue;
        }
        read.result.workPiece=target.piece;
        if (target.explicit && target.groups.length!==1) {
          discussed=true;
          if (!target.groups.length) {invalidate();}
          const ids=target.groups.map(i=>cur.value.items[i].groupId!);
          const labels=target.groups.map((i,n)=>(n+1)+'. '+(cur.value.items[i].catalogueTitle ?? garmentLabel(cur.value.items[i].garment,cur.lang))+' ('+(i+1)+')');
          const prompt=(language:Lang)=>target.pieceOnly && !ids.length ? hiText(language,'समूह और पीस नंबर जाँचकर नाप दोहराएँ।','Check the group and piece number and repeat the measurement.')
            : ids.length ? hiText(language,'कौन सा समूह? ','Which group? ')+labels.join(' · ')
            : hiText(language,'इस फ़ोटो का समूह नहीं मिला। सही समूह और नाप फिर बोलें।','No group matches that reference. Say the group and measurement again.');
          const {price,advance,shipping,materials}=read.result;
          if (ids.length && !read.question && (price!==undefined || advance!==undefined || shipping!==undefined || materials?.length)) {
            const billing:ParseResult={intent:'order',items:[],warnings:[],removals:[],price,advance,shipping,materials};
            update({base:JSON.stringify(cur.value),active:cur.active,turns:[...(p?.turns ?? []),billing],revision:++revision.current,offered:!fromMic});
          }
          if (ids.length && !uncertain && !read.question) {
            const prior=targetQuestion.current;
            const results=prior?.base===JSON.stringify(cur.value) && JSON.stringify(prior.ids)===JSON.stringify(ids) ? prior.results : [];
            targetQuestion.current={base:JSON.stringify(cur.value),ids,prompt,results:[...results,{result:{...read.result,price:undefined,advance:undefined,shipping:undefined,materials:undefined},pieces:target.pieceByGroup}]};
          }
          ask(prompt);continue;
        }
        if (target.explicit && target.groups.length===1) read.result.workGroupId=cur.value.items[target.groups[0]].groupId;
      }
      // Questions remain in the transcript. An answer must specify the chosen design.
      if (read.question) {
        discussed=true;
        if (!/(?:^|\s)(?:or|या|ya|either)(?:\s|$)/iu.test(clause) && !uncertain) lastQuestion.current={active:cur.active,base:JSON.stringify(cur.value),result:read.result};
        ask(language=>language==='hi'?'विकल्प सुने। चुना हुआ विकल्प बोलें।':'Options heard. Say the design or amount you chose.');continue;}
      const base=JSON.stringify(cur.value);
      const turns=p?.base===base && p.active===cur.active ? p.turns : [];
      const batch={base,active:cur.active,turns:[...turns,read.result],revision:++revision.current,offered:!fromMic};
      if (!summary(cur.value,batch,cur.lang).length) {
        if (p) {
          update();found=true;
          ask(language=>language==='hi'?'सुधार के बाद पहले वाला विवरण सही है।':'The correction matches the current order.');
        }
        continue;
      }
      found=true;update(batch);setFeedback('');
    }
    const jobs=specialistJobs(unresolved);
    if (!discussed && jobs.length && !uncertain && cur.engine==='groq' && !/[?？]/u.test(words)) {
      const controller = new AbortController(); reviewer.current=controller;
      const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(1900)]);
      const base=JSON.stringify(cur.value);
      const previous=pendingRef.current;
      let expected=previous?.revision;
      const received = new Map<string,ParseResult>();
      setChecking(true);
      void voiceOptions(signal).then(async options => {
        if (!options.groq || signal.aborted) return;
        await Promise.all(jobs.map(async ({role,text}) => {
          const target=garmentTarget(text,cur.value.items,cur.active);
          if (target.explicit && (target.groups.length!==1 || target.piece!==undefined && role!=='measurements')) return;
          const result=await requestWorkReview(groupInstruction(text),signal,role);
          if (!result || signal.aborted || !mounted.current || reviewer.current!==controller ||
              cur.active!==latest.current.active || base!==JSON.stringify(latest.current.value) ||
              pendingRef.current?.revision!==expected) return;
          if (role!=='billing') {result.workGroupId=cur.value.items[target.groups[0]]?.groupId;result.workPiece=target.piece;}
          received.set(role,result);
          const turns=jobs.flatMap(job=>received.get(job.role) ?? []);
          const batch={base,active:cur.active,turns:[...(previous?.turns ?? []),...turns],revision:++revision.current,offered:!fromMic};
          if (!summary(cur.value,batch,cur.lang).length) return;
          expected=batch.revision;
          update(batch);
          setFeedback('');
        }));
        if (!received.size && !pendingRef.current && jobs.length && !signal.aborted) {
          const choices=questionChoices(jobs.map(j=>j.role));
          const choice=await selectQuestion(jobs.map(j=>j.text).join(' '),choices,AbortSignal.any([signal,AbortSignal.timeout(650)]));
          if (choice && mounted.current && token===turn.current && base===JSON.stringify(latest.current.value) && cur.active===latest.current.active) ask(language=>questionText(choice,language));
        }
      }).catch(()=>{}).finally(()=>{
        if (mounted.current && reviewer.current===controller) {reviewer.current=null;setChecking(false);}
      });
    }
    if (!discussed && !found && !pendingRef.current) {
      const [role]=questionChoices(jobs.map(j=>j.role));
      if (role) ask(language=>questionText(role,language));
      else setFeedback(cur.lang==='hi'?'कोई ऑर्डर विवरण नहीं बदला।':'No order details changed.');
    }
  },[apply,interrupt,spokenGroups]);
  const listener = useCallback(():FittingListener => {
    const group=latest.current.active;
    let preparedAmount=false;
    return {
      interim:text=>{
        if (!mounted.current || group!==latest.current.active || speaking.current) return;
        setInterim(text);
        if (preparedAmount || !text.trim()) return;
        // Start the audio for an explicit price while transcription finishes. Only final speech can change the sheet.
        const clause=conversationPhrases(text)[0];
        if (!clause) return;
        const heard=hearWork(clause,group,lang);
        if (!heard || heard.question) return;
        const {price,advance,shipping}=heard.result;
        if (price===undefined && advance===undefined && shipping===undefined) return;
        const labels=workLines({intent:'order',items:[],removals:[],warnings:[],price,advance,shipping},lang);
        prepareSpeech(workReadback(labels,lang).slice(0,1),lang);
        preparedAmount=true;
      },
      final:(text,uncertain)=>{
        preparedAmount=false;
        const session=mic.current;
        if (!session || !mounted.current || group!==latest.current.active) return;
        if (speaking.current || performance.now()<playback.current.echoUntil) {
          if (isReadbackEcho(text,playback.current.words)) return;
          if (speaking.current) {
            if (!session.canInterrupt) return;
            const {intent}=fittingPhrase(text,{item:group},true).result;
            const correction=/^\s*(?:no|actually|sorry|instead|nahi|नहीं|नही|गलत|बदलो)(?:[\s,.।]|$)/iu.test(text);
            if (intent!=='confirm' && intent!=='deny' && !correction) {
              const cur=latest.current;
              const heard=hearWork(groupInstruction(text),group,cur.lang);
              if (uncertain || !heard || heard.question) return;
              const target=garmentTarget(text,cur.value.items,group);
              if (target.groups.length===1) {
                const r={...heard.result,workGroupId:cur.value.items[target.groups[0]].groupId,workPiece:target.piece};
                const preview=applyWork(cur.value,group,pendingRef.current?.turns ?? []);
                if (JSON.stringify(preview)===JSON.stringify(applyWork(preview,group,[r]))) return;
              }
            }
            interrupt();
          }
        }
        handle(text,true,uncertain);
      },
    };
  },[active,lang,handle,interrupt]);
  useEffect(()=>{
    if (props.initialInstruction && !initialApplied.current) {
      initialApplied.current=true;handle(props.initialInstruction,!!latest.current.channel?.microphone()?.isActive);
    }
  },[props.initialInstruction,handle]);
  const handlerRef=useRef<FittingListener|null>(null);
  const subscribe=props.channel?.subscribe;
  useLayoutEffect(()=>{
    const h=listener();
    handlerRef.current=h;
    if (!subscribe) return;
    const channel=latest.current.channel!;
    mic.current=channel.microphone();
    const release=subscribe({
      interim:text=>{mic.current=channel.microphone(); handlerRef.current?.interim(text);},
      final:(text,uncertain)=>{mic.current=channel.microphone(); handlerRef.current?.final(text,uncertain);},
    });
    return ()=>{release();};
  },[subscribe,listener]);
  const run = async ()=>{
    if (waiting.current) return;
    spokenGroups.clear();
    if (props.channel) {
      if (!props.channel.microphone()?.isActive) prepareSpeech([workConfirmation[lang]],lang);
      waiting.current=true;interrupt();
      try {await props.channel.toggle();mic.current=props.channel.microphone();}
      finally {waiting.current=false;if (mounted.current && pendingRef.current) update({...pendingRef.current,offered:true});}
      return;
    }
    const current=mic.current;
    if (current?.isActive) {
      waiting.current=true;
      interrupt();
      try { await current.drain(); current.stop(); }
      finally { waiting.current=false; if (mounted.current && pendingRef.current) update({...pendingRef.current,offered:true}); }
      return;
    }
    if (!fittingSupported()) {setState('unsupported');return;}
    prepareSpeech([workConfirmation[lang]],lang);
    const session=new FittingVoice(props.speechLang ?? (hi?'hi-IN':'en-IN'),{
      onInterim:text=>handlerRef.current?.interim(text),
      onFinal:(text,uncertain)=>handlerRef.current?.final(text,!!uncertain),
      onState:s=>{if(mounted.current)setState(s);},
    },voiceOptions().then(v=>v.groq ? latest.current.engine : 'local'),undefined,props.micDevice);
    mic.current=session;void session.start();
  };
  useEffect(()=>{
    mounted.current=true;
    return ()=>{mounted.current=false;reviewer.current?.abort();if (!latest.current.channel) {mic.current?.stop();releaseSpeechClips();}if(speaking.current){stopSpeaking();if(latest.current.channel) mic.current?.resume();} latest.current.onBusyChange?.(false);};
  },[]);
  useEffect(()=>{latest.current.onBusyChange?.((latest.current.channel ? state==='hearing' || state==='processing' || state==='starting' : open) || !!pending || checking);},[open,state,pending,checking]);
  useEffect(()=>{
    if (!open || (!question && (targetQuestion.current || !pending || pending.offered))) return;
    const audioLang=spokenLang.current;
    const parts=question ? [question] : workReadback(summary(latest.current.value,pending!,audioLang),audioLang);
    prepareSpeech(parts.slice(0,1),audioLang);
    const timer=window.setInterval(()=>{
      const m=mic.current, p=pendingRef.current;
      if (!m?.quiet || speaking.current || waiting.current || (!question && reviewer.current)) return;
      const cur=latest.current;
      if (question) {askedAt.current=turn.current;setQuestion('');}
      else {
      if (!p || p.offered) return;
      if (p.base!==JSON.stringify(cur.value) || p.active!==cur.active) {update();return;}
      if (p.revision!==pending?.revision) return;
      update({...p,offered:true});
      }
      if (!m.canInterrupt) m.pause();
      speaking.current=true;setReading(true);
      playback.current.words=parts.join(' ');
      const generation=++playback.current.generation;
      const arm=()=>{if (p && !question && pendingRef.current?.revision===p.revision) audible.current=p.revision;};
      void speak(parts,audioLang,{firstClipMs:m.firstClipBudget,onDelay:()=>{if(mounted.current && generation===playback.current.generation) setFeedback(cur.lang==='hi'?'आवाज़ लोड हो रही है…':'Loading voice…');},onStart:parts.length===2 ? arm : undefined,onLastPart:arm}).then(outcome=>{
        if (!mounted.current || generation!==playback.current.generation) return;
        if (outcome==='played') {setFeedback(previous=>previous==='Loading voice…' || previous==='आवाज़ लोड हो रही है…' ? '' : previous);if(p && !question) audible.current=p.revision;}
        if (outcome==='unavailable') setFeedback(cur.lang==='hi'?'आवाज़ उपलब्ध नहीं है। विवरण पढ़कर पुष्टि करें।':'Voice unavailable. Read the details before confirming.');
      }).finally(()=>{
        if (!mounted.current || generation!==playback.current.generation || m!==mic.current) return;
        playback.current.echoUntil=performance.now()+1400;
        speaking.current=false;setReading(false);
        if (!waiting.current) m.resume();
      });
    },100);
    return ()=>clearInterval(timer);
  },[open,pending,question]);
  const transcript=props.channel ? [...props.channel.transcript,...log] : log;
  const lines=pending ? summary(value,pending,lang) : [];
  const tentative=interim && hearWork(groupInstruction(interim),active,lang);
  const tentativeLines=tentative && !tentative.question ? workLines(tentative.result,lang) : [];
  return <section className="work-conversation" aria-label={hi?'बातचीत से भरें':'Fitting conversation'}>
    <div className="work-voice-head"><strong>{hi?'बातचीत से भरें':'Fitting conversation'}</strong>
      <button className="secondary" type="button" aria-pressed={open} onClick={()=>void run()}><Icon name={open?'pause':'mic'} size={16}/>{open?(hi?'सुनना रोकें':'Stop listening'):(hi?'सुनना शुरू करें':'Listen')}</button></div>
    {!open && <p>{hi?'सभी की सहमति से माइक खोलें। ऑनलाइन आवाज़ सेवा का उपयोग हो सकता है।':'Start with everyone’s agreement. The selected online service may process speech.'}</p>}
    {open && <p role="status">{reading?(hi?'विवरण सुना रहे हैं…':'Reading back the details…'):screenSpeech(interim,lang) || (state==='processing'?(hi?'बोले हुए शब्द जाँच रहे हैं…':'Checking speech…'):(hi?'माइक चालू है':'Microphone on'))}</p>}
    {!!tentativeLines.length && <p className="work-partial">{hi?'अभी सुना जा रहा है':'Heard so far'} · {tentativeLines.join(' · ')}</p>}
    {['error','denied','unsupported'].includes(state) && <p role="status">{hi?'माइक उपलब्ध नहीं है। नीचे लिखें या कीबोर्ड से बोलें।':'Microphone unavailable. Type or use keyboard dictation below.'}</p>}
    <label className="form-field"><span>{hi?'बोलकर या लिखकर निर्देश दें':'Type or dictate instructions'}</span>
      <textarea rows={2} value={input} onChange={e=>setInput(e.target.value)} placeholder={hi?'जैसे, सिलाई 500, शिपिंग 70, एडवांस नहीं':'e.g. Stitching 500, shipping 70, no advance'}/></label>
    {input.trim() && <button type="button" className="text-button" onClick={()=>handle(input,false)}>{hi?'निर्देश जाँचें':'Review instructions'}</button>}
    {transcript.length>0 && <details><summary>{hi?'बातचीत':'Transcript'} ({transcript.length})</summary><ol>{transcript.map((line,i)=><li key={i}>{screenSpeech(line,lang)}{screenSpeech(line,lang)!==line && <small lang="hi"> · {line}</small>}</li>)}</ol></details>}
    {pending && <div className="work-voice-review"><strong>{hi?'भरे जाने वाले विवरण':'Review changes'}</strong><p>{lines.join(' · ')}</p>
      <button type="button" className="secondary" disabled={checking} onClick={()=>apply('tap')}>{hi?'विवरण भरें':'Apply details'}</button>
      <button type="button" className="text-button" onClick={()=>{interrupt();reviewer.current?.abort();reviewer.current=null;setChecking(false);update();}}>{hi?'छोड़ें':'Discard'}</button></div>}
    {checking && <p role="status">{hi ? 'बातचीत जाँच रहे हैं…' : 'Checking the conversation…'}</p>}
    {!checking && feedback && <p role="status">{feedback}</p>}
    {!pending && input.trim() && <button type="button" className="text-button" onClick={()=>{
      const current=latest.current,items=current.value.items.map((item,i)=>i===current.active?{...item,design:[item.design,input.trim()].filter(Boolean).join('\n')}:item);
      current.onApply({...current.value,items},'tap');setInput('');setFeedback(hi?'डिज़ाइन नोट जोड़ दिया।':'Design note added.');
    }}>{hi?'डिज़ाइन नोट में जोड़ें':'Add as a design note'} · {garmentLabel(value.items[active]?.garment,lang)}</button>}
  </section>;
}
