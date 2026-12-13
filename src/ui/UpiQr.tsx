// The shop's UPI QR for what the customer pays now (advance, balance or the whole bill): any UPI app (GPay, PhonePe, Paytm)
// scans it and the amount is filled in. Made on the phone from the UPI ID; nothing is sent anywhere. The UPI ID can be
// typed right here (no trip to Settings): it is saved with the shop's settings for every later order.
import { useState } from 'react';
import qrcode from 'qrcode-generator';
import { upiLink } from '../lib/orders.ts';
import { readSettings } from '../app/settings.ts';

export interface QrOption { label: string; amount: number }

export function UpiQr({ upiId, shopName, options, note, lang }: { upiId?: string; shopName: string; options: QrOption[]; note: string; lang: 'hi' | 'en' }) {
  const hi = lang === 'hi';
  const [id, setId] = useState(() => (upiId || readSettings().upiId || '').trim());
  const [draftId, setDraftId] = useState('');
  const [pick, setPick] = useState(0);
  const [editing, setEditing] = useState(false);
  const opts = options.filter(o => o.amount > 0);
  if (!opts.length) return null;
  const chosen = opts[Math.min(pick, opts.length - 1)];
  const link = id ? upiLink(id, shopName || 'Naap', chosen.amount, note) : undefined;
  const save = () => {
    const v = draftId.trim();
    if (!upiLink(v, 'x', 1, 'x')) return;
    setId(v); setEditing(false); setDraftId('');
    window.dispatchEvent(new CustomEvent('naap:upi', { detail: v }));
  };
  const form = <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
    <label className="t-meta">{hi ? 'आपकी UPI ID (GPay या PhonePe में प्रोफ़ाइल पर लिखी होती है)' : 'Your UPI ID (shown on your GPay or PhonePe profile)'}
      <input value={draftId} onChange={e => setDraftId(e.target.value)} inputMode="email" autoCapitalize="none" spellCheck={false} placeholder="name@okaxis" maxLength={120}
        style={{ width: '100%', minHeight: 44, marginTop: 4 }} aria-invalid={!!draftId && !upiLink(draftId.trim(), 'x', 1, 'x')} /></label>
    <button type="button" className="btn btn-primary" disabled={!upiLink(draftId.trim(), 'x', 1, 'x')} onClick={save}>{hi ? 'QR बनाओ' : 'Make QR'}</button>
  </div>;
  if (!link || editing) return <section className="card card-pad upi-qr"><b>{hi ? 'UPI QR से पैसे लें' : 'Take money by UPI QR'}</b>
    <p className="t-meta">{hi ? 'अपनी UPI ID एक बार डालिए। फिर हर बिल पर रकम के साथ QR बन जाएगा।' : 'Enter your UPI ID once. Every bill then gets a QR with the amount filled in.'}</p>{form}</section>;
  const q = qrcode(0, 'M'); q.addData(link); q.make();
  return <section className="card card-pad upi-qr" style={{ textAlign: 'center' }}>
    {opts.length > 1 && <div className="seg" role="group" style={{ marginBottom: 8 }}>{opts.map((o, i) => <button key={i} type="button" aria-pressed={i === pick} onClick={() => setPick(i)}>{o.label} ₹{o.amount}</button>)}</div>}
    <b>{hi ? `स्कैन करके ₹${chosen.amount} भरें` : `Scan to pay ₹${chosen.amount}`}</b>
    <div style={{ width: 230, maxWidth: '70vw', margin: '10px auto', background: '#fff', padding: 8, borderRadius: 8 }} dangerouslySetInnerHTML={{ __html: q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }) }} />
    <p className="t-meta">{id} · GPay · PhonePe · Paytm · <button type="button" className="linkbtn" onClick={() => { setEditing(true); setDraftId(id); }}>{hi ? 'ID बदलें' : 'Change ID'}</button></p>
  </section>;
}
