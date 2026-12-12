import { piecePhotos, photoCount, photoKinds, photoLimit, photoPatch, type PiecePhoto } from '../lib/piecePhotos.ts';
import { memo, useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db.ts';
import { garmentLabel, type Lang } from '../lib/format.ts';
import { photoId, readPhoto, storePhoto } from '../lib/photos.ts';
import type { Item } from '../lib/parse.ts';
import { canTranscribeInk, maxStrokePoints, maxStrokes, sketchHeight, sketchWidth, strokePath, transcribeInk } from '../lib/sketch.ts';
import { I } from '../ui/Icon.tsx';
import './garmentWorkTools.css';

const bounds = `0 0 ${sketchWidth} ${sketchHeight}`;
const InkLines = memo(function InkLines({ lines }: { lines?: number[][][] }) {
  return <>{lines?.map((line, i) => <path key={i} d={strokePath(line)}/>)}</>;
});

function Photo({ id, label }: { id: string; label: string }) {
  const photo = useLiveQuery(() => db.photos.get(id), [id]);
  return <figure className="work-photo">{photo && <img src={photo.data} alt={label}/>}<figcaption>{label}</figcaption></figure>;
}

const photoNames = {fabric:['Fabric','कपड़ा'], lace:['Lace','लेस'], trim:['Trim','सजावट']} as const;
function photoCaption(photo:PiecePhoto, lang:Lang) {
  const hi=lang==='hi';
  const kind=photo.kind==='fabric' ? (hi?'ग्राहक का कपड़ा':'Customer’s cloth') : photoNames[photo.kind][hi?1:0];
  return [kind, photo.piece && (hi?'पीस ':'Piece ')+photo.piece, photo.label].filter(Boolean).join(' · ');
}

export function CutterAttachments({ item, lang }: { item: Item; lang: Lang }) {
  const hi = lang === 'hi';
  if (!piecePhotos(item).length && !item.referencePhotoId && !item.sketch?.length) return null;
  const sketchLabel = hi ? 'डिज़ाइन का स्केच' : 'Design sketch';
  return <div className="cut-attachments">
    {piecePhotos(item).map(p=><Photo key={p.id+'/'+(p.piece ?? 0)} id={p.id} label={photoCaption(p,lang)}/>)}
    {item.referencePhotoId && <Photo id={item.referencePhotoId} label={hi ? 'डिज़ाइन संदर्भ' : 'Design reference'}/>}
    {!!item.sketch?.length && <figure><svg className="work-ink" viewBox={bounds} role="img" aria-label={sketchLabel}><InkLines lines={item.sketch}/></svg>
      <figcaption>{sketchLabel}</figcaption></figure>}
  </div>;
}

interface WorkToolsProps {
  item: Item;
  items?: Item[];
  lang: Lang;
  onChange: (patch: Partial<Item>) => void;
  onBusyChange?: (busy: boolean) => void;
}

function SketchEditor({ item, lang, onChange }: WorkToolsProps) {
  const hi = lang === 'hi';
  const active = useRef<{ id: number; points: number[][] } | null>(null);
  const livePath = useRef<SVGPathElement>(null);
  const [writing, setWriting] = useState(false);
  const [note, setNote] = useState('');
  const [reading, setReading] = useState(false);
  const [inkError, setInkError] = useState(false);
  const [redo, setRedo] = useState<number[][][]>([]);
  const lines = item.sketch ?? [];
  const textLimit = Math.max(0, 1000 - (item.requirements?.instructions?.trim().length ?? 0) - (item.requirements?.instructions?.trim() ? 1 : 0));
  function addPoint(e: PointerEvent<SVGSVGElement>) {
    const current = active.current;
    const matrix = e.currentTarget.getScreenCTM();
    if (!current || current.id !== e.pointerId || !matrix) return;
    const vector = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    const x = Math.max(0, Math.min(sketchWidth, Math.round(vector.x)));
    const y = Math.max(0, Math.min(sketchHeight, Math.round(vector.y)));
    const last = current.points.at(-1);
    if (last?.[0] === x && last[1] === y) return;
    if (current.points.length === maxStrokePoints) current.points = current.points.filter((_, i) => i % 2 === 0);
    current.points.push([x, y]);
    livePath.current?.setAttribute('d', strokePath(current.points));
  }
  function finish(e: PointerEvent<SVGSVGElement>) {
    if (active.current?.id !== e.pointerId) return;
    if (e.type === 'pointerup') addPoint(e);
    const points = active.current.points;
    active.current = null;
    livePath.current?.removeAttribute('d');
    if (points.length) { onChange({ sketch: [...lines, points] }); setRedo([]); }
  }
  return <div className="ink-editor">
    <svg viewBox={bounds} className="work-ink ink-input" aria-label={hi ? 'स्केच स्लेट' : 'Design sketch pad'} role="img"
      onPointerDown={e => {
        if (active.current || !e.isPrimary || e.button !== 0 || lines.length >= maxStrokes) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        active.current = { id: e.pointerId, points: [] };
        addPoint(e);
      }} onPointerMove={addPoint} onPointerUp={finish} onLostPointerCapture={finish} onPointerCancel={finish}>
      <InkLines lines={lines}/><path ref={livePath}/>
    </svg>
    <div className="ink-toolbar">
      <button type="button" className="btn btn-quiet btn-sm" disabled={!lines.length} onClick={() => {
        setRedo([lines[lines.length - 1], ...redo]); onChange({ sketch: lines.length > 1 ? lines.slice(0, -1) : undefined });
      }}><I n="undo" s={16}/>{hi ? 'पिछली रेखा हटाएँ' : 'Undo stroke'}</button>
      {!!redo.length && <button type="button" className="btn btn-quiet btn-sm" onClick={() => {
        onChange({ sketch: [...lines, redo[0]] }); setRedo(redo.slice(1));
      }}>{hi ? 'रेखा वापस लाएँ' : 'Redo stroke'}</button>}
      <button className="btn btn-secondary btn-sm" type="button" aria-expanded={writing} onClick={() => setWriting(!writing)}>
        <I n="keyboard" s={16}/>{hi ? 'हाथ से नोट लिखें' : 'Handwrite a note'}</button>
    </div>
    {lines.length >= maxStrokes && <p role="status">{hi ? 'स्लेट भर गई है। एक रेखा हटाएँ या नोट जोड़ें।' : 'The slate is full. Undo a stroke or add a written note.'}</p>}
    {writing && <div className="ink-note">
      <label className="form-field"><span>{hi ? 'कारीगर के लिए नोट' : 'Note for the cutter'}</span>
        <textarea autoFocus rows={2} maxLength={textLimit} value={note} onChange={e => setNote(e.target.value)}/></label>
      <small>{hi ? 'टैबलेट का हस्तलिपि कीबोर्ड खोलें या यहाँ टाइप करें।' : 'Use your tablet’s handwriting keyboard here, or type.'}</small>
      <div className="ink-toolbar">
        {canTranscribeInk() && !!lines.length && <button type="button" className="btn btn-secondary btn-sm" disabled={reading || !!note.trim()} onClick={async () => {
          setReading(true); setInkError(false);
          try {
            const words = await transcribeInk(lines,lang);
            if (words) setNote(words); else setInkError(true);
          } catch { setInkError(true); } finally { setReading(false); }
        }}>{reading ? (hi ? 'पढ़ रहे हैं…' : 'Reading…') : (hi ? 'स्लेट की लिखावट पढ़ें' : 'Read handwriting from slate')}</button>}
        <button type="button" className="btn btn-secondary btn-sm" disabled={!note.trim() || note.trim().length > textLimit} onClick={() => {
          const instructions = [item.requirements?.instructions?.trim(), note.trim()].filter(Boolean).join('\n');
          onChange({ requirements: { ...item.requirements, instructions } }); setNote(''); setWriting(false);
        }}>{hi ? 'निर्देश में जोड़ें' : 'Add to instructions'}</button>
      </div>
      {inkError && <p role="status">{hi ? 'लिखावट पढ़ी नहीं गई। हस्तलिपि कीबोर्ड इस्तेमाल करें।' : 'Could not read the strokes. Use the handwriting keyboard to enter the note.'}</p>}
    </div>}
  </div>;
}

export function GarmentWorkTools({ item, items = [item], lang, onChange, onBusyChange }: WorkToolsProps) {
  const hi = lang === 'hi', cameraId = useId(), uploadId = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const photos=piecePhotos(item);
  const count=photoCount(items);
  const [kind,setKind]=useState<PiecePhoto['kind']>('fabric');
  const [piece,setPiece]=useState('');
  const [description,setDescription]=useState('');
  const target = piece && (item.quantity ?? 1)>1 ? Number(piece) : undefined;
  const badPiece = target!==undefined && (!Number.isInteger(target) || target<1 || target>(item.quantity ?? 1));
  const [photoError, setPhotoError] = useState(false);
  const mounted = useRef(true);
  const pending = useRef(false);
  const notifyBusy = useRef(onBusyChange);
  useLayoutEffect(() => { notifyBusy.current = onBusyChange; }, [onBusyChange]);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; if (pending.current) notifyBusy.current?.(false); };
  }, []);
  async function attach(file?: File) {
    if (!file || pending.current || badPiece) return;
    setPhotoError(false); setBusy(true); pending.current = true; notifyBusy.current?.(true);
    try {
      const data=await readPhoto(file);
      const id=await photoId(data);
      if (!mounted.current) return;
      const known=items.some(it=>piecePhotos(it).some(p=>p.id===id));
      if (!known && count>=photoLimit) {setPhotoError(true);return;}
      await storePhoto(data,id);
      if (!mounted.current) return;
      const link:PiecePhoto={id,kind,...(target && {piece:target}),...(description.trim() && {label:description.trim()})};
      onChange(photoPatch([...photos.filter(p=>p.id!==id || p.piece!==target),link]));
      setDescription('');
    } catch { if (mounted.current) setPhotoError(true); }
    finally {
      pending.current = false;
      if (mounted.current) { setBusy(false); notifyBusy.current?.(false); }
    }
  }
  const label = hi ? 'ग्राहक का कपड़ा' : 'Customer’s cloth';
  return <details className="garment-work-tools" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary><I n="edit" s={16}/>{hi ? 'स्केच और कपड़े की फ़ोटो' : 'Sketch & cloth photo'}
      {(item.clothPhotoId || !!item.sketch?.length) && <I n="check" s={16}/>}</summary>
    {open && <div className="work-tool-body">
      <div className="work-tool-group"><h4>{label}</h4>
        <p>{hi ? 'इस ऑर्डर में फ़ोटो' : 'Order photos'} · {count}/{photoLimit}</p>
        {photos.map((p,i)=><div key={p.id+'/'+(p.piece ?? 0)}>
          <Photo id={p.id} label={photoCaption(p,lang)+' · '+garmentLabel(item.garment,lang)}/>
          <button type="button" className="btn btn-quiet btn-sm" disabled={busy} onClick={()=>onChange(photoPatch(photos.filter((_,n)=>n!==i)))}>{hi?'फ़ोटो हटाएँ':'Remove photo'} · {i+1}</button>
        </div>)}
        <div className="feature-grid">
          <label className="form-field"><span>{hi?'फ़ोटो किसकी है?':'Photo subject'}</span><select value={kind} onChange={e=>setKind(e.target.value as PiecePhoto['kind'])}>{photoKinds.map(k=><option key={k} value={k}>{photoNames[k][hi?1:0]}</option>)}</select></label>
          {(item.quantity ?? 1)>1 && <label className="form-field"><span>{hi?'पीस नंबर':'Piece number'}</span><input type="number" min="1" max={item.quantity} value={piece} placeholder={hi?'पूरा समूह':'Whole group'} onChange={e=>setPiece(e.target.value)}/></label>}
          <label className="form-field"><span>{hi?'पहचान का नाम':'Photo label'}</span><input maxLength={80} value={description} onChange={e=>setDescription(e.target.value)} placeholder={hi?'जैसे नीला रेशम':'e.g. Blue silk'}/></label>
        </div>
        <div className="ink-toolbar">
          <label className="btn btn-secondary btn-sm work-upload" htmlFor={cameraId}><I n="camera" s={16}/>
            {hi ? 'फ़ोटो लें' : 'Take photo'}<input id={cameraId} type="file" accept="image/*" capture="environment" disabled={busy || badPiece}
              onChange={e => { void attach(e.target.files?.[0]); e.target.value = ''; }}/></label>
          <label className="btn btn-secondary btn-sm work-upload" htmlFor={uploadId}>{hi ? 'फ़ाइल चुनें' : 'Choose image'}
            <input id={uploadId} type="file" accept="image/jpeg,image/png,image/webp,image/avif" disabled={busy || badPiece}
              onChange={e => { void attach(e.target.files?.[0]); e.target.value = ''; }}/></label>

        </div>
        {busy && <p role="status">{hi ? 'फ़ोटो सहेज रहे हैं…' : 'Saving cloth photo…'}</p>}
        {photoError && count>=photoLimit && <p role="alert">{hi?'नई फ़ोटो के लिए एक पुरानी फ़ोटो हटाएँ।':'Remove a photo before adding an eleventh image.'}</p>}
        {photoError && count<photoLimit && <p role="alert">{hi ? 'फ़ोटो नहीं जुड़ी। JPEG या PNG चुनकर फिर कोशिश करें।' : 'Could not attach the photo. Try a JPEG or PNG image.'}</p>}
      </div>
      <div className="work-tool-group"><h4>{hi ? 'डिज़ाइन का स्केच' : 'Design sketch'}</h4>
        <SketchEditor item={item} lang={lang} onChange={onChange}/></div>
    </div>}
  </details>;
}
