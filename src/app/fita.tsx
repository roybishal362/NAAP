// Fita design-system primitives. Tape yellow ground, ink ticks, red cursor.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from './icons.tsx';
import type { Status } from '../lib/db.ts';

/** A measurement number the way a tailor writes it: 34 with a stacked ½. */
export function Num({ v, className = '' }: { v: number; className?: string }) {
  const whole = Math.floor(v);
  const frac = Math.round((v - whole) * 100) / 100;
  const map: Record<number, [string, string]> = { 0.25: ['1', '4'], 0.5: ['1', '2'], 0.75: ['3', '4'] };
  const f = map[frac];
  if (!f && frac !== 0) return <span className={`num ${className}`}>{v}</span>;
  return (
    <span className={`num ${className}`}>
      {whole > 0 || !f ? whole : ''}
      {f && <span className="frac"><span>{f[0]}</span><span>{f[1]}</span></span>}
    </span>
  );
}

export type MicState = 'idle' | 'listening' | 'hearing' | 'paused' | 'speaking' | 'denied';

/** 76px disc. Listening = ink disc with a ring of 40 tape ticks that pulse while speech is heard. */
export function MicDisc({ state, onClick, label, size = 76 }: { state: MicState; onClick?: () => void; label: string; size?: number }) {
  const live = state === 'listening' || state === 'hearing';
  const ring = live || state === 'speaking';
  const ticks = useMemo(() => Array.from({ length: 40 }, (_, i) => i), []);
  const cls = state === 'denied' ? 'bg-sheet text-red shadow-[inset_0_0_0_2.5px_var(--color-red)]'
    : live ? 'bg-ink text-tape'
    : state === 'paused' ? 'bg-paper-2 text-ink shadow-[inset_0_0_0_2px_var(--color-ink)]'
    : 'bg-tape text-ink shadow-mic';
  return (
    <button type="button" onClick={onClick} aria-label={label} aria-pressed={live}
      className={`relative grid place-items-center rounded-full transition-transform duration-150 active:scale-95 ${cls}`}
      style={{ width: size, height: size }}>
      {ring && (
        <span className="pointer-events-none absolute inset-0" aria-hidden="true">
          {ticks.map((i) => (
            <i key={i} className="absolute left-1/2 top-1/2 block rounded-[2px]"
              style={{
                width: 3, height: 10, margin: '-5px 0 0 -1.5px',
                background: state === 'speaking' ? 'var(--color-tape-deep)' : 'var(--color-ink)',
                transform: `rotate(${i * 9}deg) translateY(-${size / 2 + 11}px) scaleY(${state === 'hearing' ? 0.5 + ((i * 37) % 10) / 20 : 0.45})`,
                transition: 'transform 120ms ease-out',
                animation: state === 'hearing' || state === 'speaking' ? `micTick 0.9s ease-in-out ${(i % 8) * 0.07}s infinite alternate` : undefined,
                ['--r' as string]: `${i * 9}deg`,
                ['--ty' as string]: `-${size / 2 + 11}px`,
              }} />
          ))}
        </span>
      )}
      <Icon name={state === 'denied' ? 'micoff' : state === 'paused' ? 'pause' : 'mic'} size={size * 0.45} strokeWidth={2.2} />
    </button>
  );
}

/** A strip of tape whose ticks move while speech is heard. Numerals count seconds. */
export function TapeWave({ active, seconds = 0, ghost = false }: { active: boolean; seconds?: number; ghost?: boolean }) {
  const bars = useMemo(() => Array.from({ length: 56 }, (_, i) => ({
    major: i % 8 === 0, h: i % 8 === 0 ? 30 : i % 4 === 0 ? 20 : 12, lo: 0.35 + ((i * 53) % 10) / 25, d: 0.5 + ((i * 29) % 10) / 14, dl: ((i * 17) % 10) / 20,
  })), []);
  return (
    <div className={`relative flex h-[46px] justify-between overflow-hidden px-1.5 ${ghost ? 'bg-transparent h-[34px] px-0' : 'rounded-xs bg-tape'}`} aria-hidden="true">
      {bars.map((b, i) => (
        <i key={i} className="block rounded-b-[2px] bg-ink origin-top"
          style={{ width: b.major ? 3 : 2.5, height: b.h, animation: active ? `wv ${b.d}s ease-in-out ${b.dl}s infinite alternate` : undefined, ['--lo' as string]: b.lo }} />
      ))}
      {!ghost && [0, 1, 2, 3, 4, 5].map((k) => (
        <span key={k} className="num-tape absolute bottom-1 text-[11px] font-bold text-ink-2" style={{ left: `calc(${(k * 8 / 56) * 100}% + 10px)` }}>{seconds + k}</span>
      ))}
    </div>
  );
}

/** Mini tape under a just-landed value: scrolls so the red cursor sits on the number. */
export function MiniTape({ value }: { value: number }) {
  const start = Math.floor(value) - 3;
  return (
    <span className="absolute inset-x-0 bottom-0 block h-5 overflow-hidden border-t border-ink/20" aria-hidden="true">
      <span className="absolute inset-y-0 left-0 flex animate-[scrub_640ms_var(--ease-out)_both]" style={{ width: '200%' }}>
        {Array.from({ length: 8 }, (_, k) => (
          <span key={k} className="relative h-full flex-1 border-l-[1.5px] border-ink">
            {[1, 2, 3].map((q) => <span key={q} className="absolute top-0 h-1.5 border-l border-ink" style={{ left: `${q * 25}%` }} />)}
            <span className="num-tape absolute bottom-0.5 left-1 text-[10px] font-bold">{start + k}</span>
          </span>
        ))}
      </span>
      <span className="absolute top-0 h-full w-[2px] bg-red" style={{ left: '43%' }} />
    </span>
  );
}

const STATUS_ICON: Record<Status, IconName> = { new: 'sparkle', cutting: 'scissors', stitching: 'needle', ready: 'check', delivered: 'check' };
const STATUS_CLS: Record<Status, string> = {
  new: 'bg-paper-2 text-ink', cutting: 'bg-cutting-bg text-cutting', stitching: 'bg-stitching-bg text-stitching',
  ready: 'bg-ready-bg text-ready', delivered: 'bg-transparent text-ink-3 pl-0',
};
export function StatusChip({ status, label, onClick }: { status: Status; label: string; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-sm pl-2 pr-2.5 text-[15px] font-semibold leading-none ${STATUS_CLS[status]}`}>
      <Icon name={STATUS_ICON[status]} size={15} strokeWidth={2.4} />{label}
    </button>
  );
}

/** Numbered slip pinned on the cloth: the order number. */
export function SlipTag({ n }: { n: number | string }) {
  return (
    <span className="relative grid h-10 w-[52px] flex-none place-items-center rounded-[6px] bg-paper-2 num-tape text-lg font-bold">
      <span className="absolute left-[5px] top-1/2 -mt-[3px] h-1.5 w-1.5 rounded-full bg-paper" />{n}
    </span>
  );
}

export function IconButton({ icon, onClick, label, tone = 'plain', size = 56 }: { icon: IconName; onClick?: () => void; label: string; tone?: 'plain' | 'raised' | 'solid' | 'outline' | 'tape'; size?: number }) {
  const t = { plain: '', raised: 'bg-ink-line text-sheet', solid: 'bg-ink text-tape', outline: 'shadow-[inset_0_0_0_2px_var(--color-ink)]', tape: 'bg-tape text-ink' }[tone];
  return (
    <button type="button" onClick={onClick} aria-label={label} className={`grid flex-none place-items-center rounded-full transition active:scale-95 ${t}`} style={{ width: size, height: size }}>
      <Icon name={icon} />
    </button>
  );
}

/** Bilingual label: Hindi first, small English subtitle. */
export function Bi({ hi, en, sub = 'text-ink-3', className = '' }: { hi: ReactNode; en?: ReactNode; sub?: string; className?: string }) {
  return <span className={className}>{hi}{en && <span className={`en ml-1.5 text-en-sub font-medium ${sub}`}>{en}</span>}</span>;
}

/** Elapsed seconds since `on` became true. */
export function useSeconds(on: boolean) {
  const [s, setS] = useState(0);
  const t0 = useRef(0);
  useEffect(() => {
    if (!on) return;
    t0.current = Date.now(); setS(0);
    const id = window.setInterval(() => setS(Math.floor((Date.now() - t0.current) / 1000)), 500);
    return () => window.clearInterval(id);
  }, [on]);
  return s;
}

export const fmtTimer = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
