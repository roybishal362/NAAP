import { Component, type ReactNode } from 'react';
import { db } from '../lib/db.ts';
import { localDay } from '../lib/schedule.ts';

// If any screen crashes, the tailor sees this instead of a blank page: her data is still on the phone,
// she can download it, and she can try again. Nothing here depends on the part of the app that failed.
export class Recovery extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { console.error('Naap screen error', error); }
  private async download() {
    const data = { customers: await db.customers.toArray(), orders: await db.orders.toArray(), designs: await db.designs.toArray(), exportedAt: new Date().toISOString() };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = `naap-backup-${localDay(new Date())}.json`;
    a.click();
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="recovery" role="alert">
      <h1>कुछ गड़बड़ हो गई</h1>
      <p>आपके ग्राहक और ऑर्डर इसी फ़ोन में सुरक्षित हैं। पहले बैकअप डाउनलोड कर लें, फिर दोबारा खोलें।</p>
      <p lang="en">Something went wrong on this screen. Your customers and orders are still on this phone. Download a backup, then reload.</p>
      <div className="recovery-actions">
        <button className="primary" onClick={() => void this.download()}>बैकअप डाउनलोड करें · Download backup</button>
        <button className="secondary" onClick={() => location.assign(location.pathname)}>दोबारा खोलें · Reload</button>
      </div>
    </main>;
  }
}
