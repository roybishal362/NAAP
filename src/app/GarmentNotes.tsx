import { useState } from 'react';
import { agreedAnswer, decisionLine, isAgreed, makeNote } from '../lib/decisions.ts';
import type { Question } from '../lib/history.ts';
import type { Item } from '../lib/parse.ts';
import type { Lang } from '../lib/format.ts';

export type UpdateItem = (edit: (item: Item) => Item) => void | Promise<void>;

export function DecisionRow({ note, lang, onResolve }: { note: Question; lang: Lang; onResolve: (answer: string) => void | Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const hi = lang === 'hi';
  const agreed = isAgreed(note);
  return <div className={agreed ? 'decision-agreed' : 'decision-open'}><span>{agreed ? decisionLine(note,lang) : note.text}</span>
    {!!note.previousAnswers?.length && <details><summary>{hi?'पिछले जवाब':'Previous answers'}</summary><ul>{note.previousAnswers.map((a,i)=><li key={i}>{a.text}</li>)}</ul></details>}
    {editing ? <form onSubmit={async e => {
      e.preventDefault();
      if (!answer.trim() || saving) return;
      setSaving(true);
      try { await onResolve(answer); setEditing(false); }
      catch { setError(true); }
      finally { setSaving(false); }
    }}>
      <label>{hi ? 'ग्राहक ने क्या तय किया?' : 'What did the customer agree?'}
        <input autoFocus maxLength={300} value={answer} onChange={e => setAnswer(e.target.value)} /></label>
      <div><button className="btn btn-primary" disabled={!answer.trim() || saving}>{hi ? 'जवाब सहेजें' : 'Save answer'}</button>
      <button type="button" className="btn btn-quiet" disabled={saving} onClick={() => { setEditing(false); setAnswer(''); setError(false); }}>{hi ? 'रद्द करें' : 'Cancel'}</button></div>
      {error && <p role="alert">{hi ? 'जवाब सहेज नहीं पाए। फिर कोशिश करें।' : 'Could not save. Try again.'}</p>}
    </form> : <button className="btn btn-secondary" onClick={() => { setAnswer(note.answer ?? ''); setEditing(true); }}>{agreed ? (hi ? 'जवाब बदलें' : 'Change answer') : (hi ? 'जवाब दर्ज करें' : 'Record answer')}</button>}
  </div>;
}

export function GarmentNotes({ item, lang, update }: { item: Item; lang: Lang; update: UpdateItem }) {
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const hi = lang === 'hi';
  const notes = item.decisions ?? [];
  return <section className="garment-notes"><div className="note-heading"><h3>{hi ? 'फिटिंग की बातें' : 'Fitting decisions'}</h3>
    {!adding && <button className="btn btn-quiet" onClick={() => setAdding(true)}>{hi ? 'सवाल जोड़ें' : 'Add question'}</button>}</div>
    {notes.filter(n => n.kind === 'question').map(n => <DecisionRow key={n.id} note={n} lang={lang} onResolve={answer => update(current => ({
      ...current, decisions: current.decisions?.map(d => d.id === n.id ? { ...d, ...agreedAnswer(d, answer) } : d)
    }))} />)}
    {notes.some(n => n.kind === 'discussion') && <details><summary>{hi ? 'जिन बातों पर चर्चा हुई' : 'Discussed at the fitting'}</summary>
      <ul>{notes.filter(n => n.kind === 'discussion').map(n => <li key={n.id}>{n.text}</li>)}</ul></details>}
    {adding && <form onSubmit={async e => {
      e.preventDefault(); if (!text.trim() || saving) return;
      const note = makeNote(text); setSaving(true);
      try { await update(current => ({ ...current, decisions: [...current.decisions ?? [], note] })); setText(''); setAdding(false); setError(false); }
      catch { setError(true); } finally { setSaving(false); }
    }}><label>{hi ? 'काटने से पहले क्या पूछना है?' : 'What needs checking before cutting?'}
      <input autoFocus maxLength={300} value={text} onChange={e => setText(e.target.value)} /></label>
      <button className="btn btn-secondary" disabled={!text.trim() || saving}>{hi ? 'सवाल सहेजें' : 'Save question'}</button>
      <button className="btn btn-quiet" type="button" onClick={() => { setAdding(false); setError(false); setText(''); }}>{hi ? 'रद्द करें' : 'Cancel'}</button>
      {error && <p role="alert">{hi ? 'सहेज नहीं पाए।' : 'Could not save the question.'}</p>}
    </form>}
  </section>;
}
