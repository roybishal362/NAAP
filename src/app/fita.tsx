// Fita design-system primitives. Tape yellow ground, ink ticks, red cursor.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from './icons.tsx';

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
