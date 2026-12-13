// Records the call at the counter (the same microphone Naap listens on) so the order keeps what was really said.
// One part per microphone session, Opus at 24 kbit/s (about 180 KB a minute). Kept on this device only, with the
// order, until 30 days after delivery (see sweepCallRecords in db.ts). The shop can switch it off in Settings, or for
// one call with the "don't keep" button on the call screen.
import { storageKey } from './workspace.ts';

const PREF = storageKey('naap.keepCallAudio', 'keepCallAudio');
export const callAudioOn = () => { try { return localStorage.getItem(PREF) !== 'off'; } catch { return true; } };
export const setCallAudioOn = (on: boolean) => { try { localStorage.setItem(PREF, on ? 'on' : 'off'); } catch { /* private mode */ } };

const PART_MAX_MS = 20 * 60000;
export type CallPart = { blob: Blob; at: number; ms: number };

export class CallRecorder {
  private rec?: MediaRecorder;
  private done: Promise<void> = Promise.resolve();
  private timer?: ReturnType<typeof setTimeout>;
  private kept = true;
  parts: CallPart[] = [];
  get recording() { return this.rec?.state === 'recording'; }
  get keeping() { return this.kept; }

  /** Starts a part on the live microphone track. The part ends by itself when the track ends (the mic is closed). */
  begin(track: MediaStreamTrack): boolean {
    if (!this.kept || this.recording || typeof MediaRecorder === 'undefined' || track.readyState !== 'live') return false;
    try {
      const type = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find(t => MediaRecorder.isTypeSupported?.(t));
      const rec = new MediaRecorder(new MediaStream([track]), { ...(type && { mimeType: type }), audioBitsPerSecond: 24000 });
      const chunks: Blob[] = [], at = Date.now();
      this.done = new Promise<void>(resolve => {
        rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
        rec.onstop = () => {
          if (chunks.length && this.kept) this.parts.push({ blob: new Blob(chunks, { type: rec.mimeType || chunks[0].type }), at, ms: Date.now() - at });
          resolve();
        };
        rec.onerror = () => resolve();
      });
      rec.start(5000);
      this.rec = rec;
      this.timer = setTimeout(() => void this.end(), PART_MAX_MS);
      return true;
    } catch { return false; }
  }
  /** Ends the current part and waits for its audio. */
  async end() {
    clearTimeout(this.timer);
    if (this.rec && this.rec.state !== 'inactive') { try { this.rec.stop(); } catch { /* already stopped */ } }
    await this.done;
    this.rec = undefined;
  }
  /** "Don't keep this call": stops and forgets everything recorded in this call. */
  discard() { this.kept = false; this.parts = []; void this.end(); }
  /** Ends recording and hands over the parts (for saving with the order). */
  async take(): Promise<CallPart[]> { await this.end(); const p = this.parts; this.parts = []; return this.kept ? p : []; }
}
