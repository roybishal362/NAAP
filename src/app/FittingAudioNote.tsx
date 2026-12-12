import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type FittingClip } from '../lib/db.ts';
import type { FittingVoice } from '../lib/fittingVoice.ts';
import type { Lang } from '../lib/format.ts';

const maxMs=12000;
function AudioPreview({blob,onReviewed}:{blob:Blob;onReviewed?:()=>void}) {
  const [src,setSrc]=useState('');
  useEffect(()=>{const url=URL.createObjectURL(blob);setSrc(url);return ()=>URL.revokeObjectURL(url);},[blob]);
  return src ? <audio controls preload="metadata" src={src} onEnded={onReviewed}/> : null;
}

export function FittingAudioNote({lang,session,value,onChange,onBusy,quiet}:{lang:Lang;session:FittingVoice|null;value?:FittingClip;
  onChange:(clip?:FittingClip)=>void;onBusy:(busy:boolean)=>void;quiet:()=>void}) {
  const hi=lang==='hi';
  const [operator,setOperator]=useState(false), [customer,setCustomer]=useState(false);
  const [mode,setMode]=useState<'idle'|'starting'|'recording'|'review'>('idle');
  const [reviewed,setReviewed]=useState(false);
  const [preview,setPreview]=useState<FittingClip>();
  const [error,setError]=useState(false);
  const recorder=useRef<MediaRecorder|null>(null),alive=useRef(true), hold=useRef(false);
  const cleanup=useRef<()=>void>(()=>{});
  const callbacks=useRef({onBusy,session});
  useEffect(()=>{callbacks.current={onBusy,session};},[onBusy,session]);
  useEffect(()=>{alive.current=true;return ()=>{alive.current=false;cleanup.current();if(hold.current && callbacks.current.session?.isActive)callbacks.current.session.resume();callbacks.current.onBusy(false);};},[]);
  const release=()=>{hold.current=false;onBusy(false);if(session?.isActive)session.resume();};
  const begin=async()=>{
    if (!operator || !customer || hold.current || !alive.current) return;
    hold.current=true;setReviewed(false);onBusy(true);setMode('starting');setError(false);quiet();
    const owner=session;
    let stream:MediaStream|undefined,timer:ReturnType<typeof setTimeout>|undefined;
    const stop=()=>{clearTimeout(timer);if(recorder.current?.state==='recording')recorder.current.stop();stream?.getTracks().forEach(t=>t.stop());};
    cleanup.current=stop;
    try {
      if(owner?.isActive) await owner.drain();
      if (!alive.current) return;
      if (owner?.isActive && !owner.audioTrack) throw new Error('Pause browser dictation before recording');
      stream=owner?.audioTrack ? new MediaStream([owner.audioTrack.clone()]) : await navigator.mediaDevices.getUserMedia({audio:true});
      if (!alive.current) {stop();return;}
      const device=new MediaRecorder(stream);
      recorder.current=device;
      const chunks:Blob[]=[];
      device.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      device.onstop=()=>{
        stop();recorder.current=null;
        if (!alive.current) return;
        const blob=new Blob(chunks,{type:device.mimeType || chunks[0]?.type});
        if (!blob.size || blob.size>1000000) {setError(true);setMode('idle');release();return;}
        setPreview({blob,expiresAt:Date.now()+7*86400000});setMode('review');
      };
      device.onerror=()=>{device.onstop=null;stop();if(alive.current){setError(true);setMode('idle');release();}};
      device.start();setMode('recording');timer=setTimeout(stop,maxMs);
    } catch {stop();if(alive.current){setMode('idle');setError(true);release();}}
  };
  const finish=(keep:boolean)=>{if(keep && preview && operator && customer)onChange(preview);setPreview(undefined);setMode('idle');release();};
  return <details className="mx-4 my-3"><summary>{hi?'निर्देश की आवाज़ रखें':'Attach a spoken instruction'}</summary>
    <p>{hi?'केवल ऑर्डर का निर्देश दोबारा बोलें। अधिकतम 12 सेकंड। रिकॉर्डिंग इसी डिवाइस पर सात दिन रहेगी और बैकअप में शामिल नहीं होगी।':'Repeat just the instruction for this order, up to 12 seconds. The recording stays on this device for seven days and is excluded from backups.'}</p>
    {value ? <><p>{hi?'निर्देश जोड़ा गया':'Instruction attached'} · {new Date(value.expiresAt).toLocaleDateString()}</p><button type="button" className="text-button" onClick={()=>onChange(undefined)}>{hi?'रिकॉर्डिंग हटाएँ':'Remove recording'}</button></> : <>
      <label><input type="checkbox" disabled={mode!=='idle'} checked={operator} onChange={e=>setOperator(e.target.checked)}/> {hi?'दुकान संचालक सहमत है':'Shop operator agrees to record'}</label>
      <label><input type="checkbox" disabled={mode!=='idle'} checked={customer} onChange={e=>setCustomer(e.target.checked)}/> {hi?'ग्राहक सहमत है':'Customer agrees to record'}</label>
      {mode==='idle' && <button type="button" className="secondary" disabled={!operator || !customer} onClick={()=>void begin()}>{hi?'निर्देश रिकॉर्ड करें':'Record instruction'}</button>}
      {mode==='starting' && <p role="status">{hi?'माइक खोल रहे हैं…':'Opening microphone…'}</p>}
      {mode==='recording' && <button type="button" className="secondary" onClick={()=>cleanup.current()}>{hi?'रिकॉर्डिंग रोकें':'Stop recording'}</button>}
      {mode==='review' && preview && <><AudioPreview blob={preview.blob} onReviewed={()=>setReviewed(true)}/><p>{hi?'रिकॉर्डिंग सुनें। निजी बात सुनाई दे तो हटाकर केवल निर्देश फिर रिकॉर्ड करें।':'Listen through the clip. If it includes a private aside, discard it and record the instruction again.'} · {new Date(preview.expiresAt).toLocaleDateString()}</p>
        <button type="button" className="secondary" disabled={!reviewed} onClick={()=>finish(true)}>{hi?'यह रिकॉर्डिंग रखें':'Keep this recording'}</button>
        <button type="button" className="text-button" onClick={()=>finish(false)}>{hi?'हटाएँ':'Discard recording'}</button></>}
    </>}
    {error && <p role="alert">{hi?'रिकॉर्डिंग उपलब्ध नहीं है।':'Recording unavailable. The written fitting remains available.'}</p>}
  </details>;
}

export function SavedFittingAudio({uid,lang}:{uid?:string;lang:Lang}) {
  const clip=useLiveQuery(()=>uid ? db.clips.get(uid) : undefined,[uid]);
  const [expired,setExpired]=useState(false),[error,setError]=useState(false);
  useEffect(()=>{
    setExpired(false);
    if (!clip || !uid) return;
    const expire=()=>{setExpired(true);void db.clips.delete(uid).catch(()=>setError(true));};
    const ms=clip.expiresAt-Date.now();
    if(ms<=0){expire();return;}
    const timer=setTimeout(expire,ms);return ()=>clearTimeout(timer);
  },[clip?.expiresAt,uid]);
  if (!clip || expired || clip.expiresAt<=Date.now() || !uid) return null;
  return <details><summary>{lang==='hi'?'ऑर्डर का रिकॉर्ड किया निर्देश':'Recorded order instruction'}</summary>
    <AudioPreview blob={clip.blob}/><p>{lang==='hi'?'यहाँ तक उपलब्ध':'Available until'} {new Date(clip.expiresAt).toLocaleString()}</p>
    <button type="button" className="btn btn-quiet" onClick={()=>void db.clips.delete(uid).catch(()=>setError(true))}>{lang==='hi'?'रिकॉर्डिंग हटाएँ':'Remove recording'}</button>
    {error && <p role="alert">{lang==='hi'?'फिर कोशिश करें।':'Please try again.'}</p>}</details>;
}
