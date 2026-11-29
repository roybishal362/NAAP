// Subtle earcons made with Web Audio (no files, no keys): a soft tape "tick" style, never beeps.
let ctx: AudioContext | null = null;
const ac = () => {
  if (!ctx) { const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext; if (C) ctx = new C(); }
  return ctx;
};

function tone(freq: number, start: number, dur: number, gain = 0.06, type: OscillatorType = 'sine') {
  const c = ac(); if (!c) return;
  const o = c.createOscillator(); const g = c.createGain();
  o.type = type; o.frequency.value = freq;
  const t = c.currentTime + start;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t); o.stop(t + dur + 0.02);
}

export const earcon = {
  /** listening started: two soft rising ticks */
  start() { tone(660, 0, 0.09); tone(990, 0.08, 0.11); },
  /** listening stopped */
  stop() { tone(880, 0, 0.08); tone(587, 0.07, 0.12); },
  /** a value landed on the card */
  tick() { tone(1320, 0, 0.05, 0.035, 'triangle'); },
  /** needs attention (Naap Check) */
  ask() { tone(523, 0, 0.12, 0.05); tone(523, 0.16, 0.12, 0.05); },
  /** saved */
  saved() { tone(784, 0, 0.12); tone(1046, 0.1, 0.22); },
};
