/** Split a long fitting at pauses, retaining the start of quiet words. Incoming frames are 40 ms. */
export class Utterances {
  private lead: Float32Array[] = [];
  private frames: Float32Array[] = [];
  private levels: number[] = [];   // rms of each captured frame
  private quiet = 0;
  private floor = 0.001;
  private energy: number[] = [];
  private samples = 0;
  private voiced = 0;
  lastFrameVoiced = false;
  private readonly emit: (frames: Float32Array[]) => void;
  constructor(emit: (frames: Float32Array[]) => void) { this.emit = emit; }
  get hearing() { return this.frames.length > 0; }
  get frameCount() { return this.frames.length; }
  framesFrom(index:number) { return this.frames.slice(index); }
  recentFrames() { return this.frames.slice(-120); }
  push(frame: Float32Array) {
    let energy = 0;
    for (const v of frame) energy += v * v;
    const rms = Math.sqrt(energy / frame.length);
    this.energy.push(rms);
    if (this.energy.length > 50) this.energy.shift();
    // A fan can already be running when the mic opens. Learn its steady floor even during capture.
    if (++this.samples % 10 === 0 && this.energy.length >= 20) {
      const levels = [...this.energy].sort((a,b)=>a-b);
      const low = levels[Math.floor(levels.length * .15)];
      const high = levels[Math.floor(levels.length * .85)];
      if (!this.hearing || high < low * 1.6 || low < this.floor)
        this.floor = Math.min(.035, low);
    }
    const loud = rms > Math.max(.0025, this.floor * 1.9);
    this.lastFrameVoiced = loud;
    if (!this.hearing && !loud) {
      this.lead.push(frame);
      if (this.lead.length > 7) this.lead.shift();
      return;
    }
    if (!this.hearing) { this.levels = this.lead.map(f => Math.sqrt(f.reduce((n, v) => n + v * v, 0) / f.length)); this.frames = this.lead; this.lead = []; }
    this.frames.push(frame); this.levels.push(rms);
    if (loud) { this.quiet = 0; this.voiced++; } else this.quiet++;
    if (this.quiet >= 18 || (this.frames.length >= 100 && this.quiet >= 5)) this.flush();
    // A busy home is never silent (children, TV, a second tailor). Long stretches give the recognizer trouble,
    // so after 4–6 s cut at the softest moment and keep listening without losing any audio.
    else if (this.frames.length >= 150) this.cut();
  }
  private cut() {
    let at = 100;
    for (let i = 100; i < 150; i++) if (this.levels[i] < this.levels[at]) at = i;
    const head = this.frames.slice(0, at + 1), rest = this.frames.slice(at + 1), restLevels = this.levels.slice(at + 1);
    const floor = Math.max(.0025, this.floor * 1.9);
    if (this.levels.slice(0, at + 1).filter(l => l > floor).length >= 3) this.emit(head);
    this.frames = rest; this.levels = restLevels;
    this.voiced = restLevels.filter(l => l > floor).length; this.quiet = 0;
  }
  flush() {
    const frames = this.frames;
    const valid = this.voiced >= 3;
    this.lead = []; this.frames = []; this.levels = []; this.quiet = 0; this.voiced = 0;
    if (valid) this.emit(frames);
  }
}

export function wave(frames: Float32Array[], sampleRate: number): ArrayBuffer {
  const length = frames.reduce((n, f) => n + f.length, 0);
  const buffer = new ArrayBuffer(44 + 2 * length);
  const view = new DataView(buffer);
  const ascii = (pos: number, s: string) => [...s].forEach((ch, i) => view.setUint8(pos+i, ch.charCodeAt(0)));
  ascii(0,'RIFF'); view.setUint32(4,buffer.byteLength-8,true); ascii(8,'WAVE'); ascii(12,'fmt ');
  view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,1,true);
  view.setUint32(24,sampleRate,true); view.setUint32(28,sampleRate*2,true);
  view.setUint16(32,2,true); view.setUint16(34,16,true); ascii(36,'data'); view.setUint32(40,2*length,true);
  let offset = 44;
  for (const frame of frames) for (const v of frame) {
    view.setInt16(offset, Math.round(Math.max(-1, Math.min(1, v)) * 32767), true); offset += 2;
  }
  return buffer;
}
