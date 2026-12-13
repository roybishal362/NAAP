// The shop's UPI QR for what the customer owes now (advance or balance): any UPI app (GPay, PhonePe, Paytm) scans it
// and the amount is filled in. Made on the phone from the UPI ID in Settings; nothing is sent anywhere.
import qrcode from 'qrcode-generator';
import { upiLink } from '../lib/orders.ts';

export function UpiQr({ upiId, shopName, amount, note, lang }: { upiId?: string; shopName: string; amount: number; note: string; lang: 'hi' | 'en' }) {
  const hi = lang === 'hi';
  if (!(amount > 0)) return null;
  const link = upiLink(upiId, shopName || 'Naap', amount, note);
  if (!link) return <section className="card card-pad upi-qr"><b>{hi ? 'UPI QR' : 'UPI QR'}</b>
    <p className="t-meta">{hi ? 'सेटिंग में अपनी UPI ID डालें (जैसे name@okaxis), फिर यहाँ ₹' + amount + ' का QR दिखेगा। ग्राहक GPay/PhonePe से स्कैन करके भरेगा।' : 'Add your UPI ID in Settings (like name@okaxis) and a QR for ₹' + amount + ' shows here. The customer scans it with GPay or PhonePe.'}</p></section>;
  const q = qrcode(0, 'M'); q.addData(link); q.make();
  return <section className="card card-pad upi-qr" style={{ textAlign: 'center' }}>
    <b>{hi ? `स्कैन करके ₹${amount} भरें` : `Scan to pay ₹${amount}`}</b>
    <div style={{ width: 220, maxWidth: '70vw', margin: '10px auto', background: '#fff', padding: 8, borderRadius: 8 }} dangerouslySetInnerHTML={{ __html: q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }) }} />
    <p className="t-meta">{upiId} · GPay · PhonePe · Paytm</p>
  </section>;
}
