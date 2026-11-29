// One icon set: 24px grid, 2px round stroke, colour from the surrounding text. No emoji anywhere.
import type { SVGProps } from 'react';

const P: Record<string, string> = {
  hanger: '<path d="M9.5 7a2.5 2.5 0 1 1 4 2c-1 .7-1.5 1.1-1.5 2.5l9 5.6a1.2 1.2 0 0 1-.7 2.2H3.7a1.2 1.2 0 0 1-.7-2.2l9-5.6"/>',
  mic: '<rect x="9" y="2.5" width="6" height="11.5" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>',
  micoff: '<path d="M15 9.5V5.5a3 3 0 0 0-5.6-1.5M9 9v2a3 3 0 0 0 5 2.2M5.5 11a6.5 6.5 0 0 0 10.7 5M18.5 11a6.5 6.5 0 0 1-.6 2.7M12 17.5V21M3.5 3.5l17 17"/>',
  pause: '<path d="M9 5.5v13M15 5.5v13"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6.5 10h.01M10 10h.01M13.5 10h.01M17 10h.01M7.5 14h9"/>',
  home: '<path d="M3.5 10.5 12 3.8l8.5 6.7V19a1.5 1.5 0 0 1-1.5 1.5h-4v-6h-6v6H5A1.5 1.5 0 0 1 3.5 19z"/>',
  book: '<rect x="6" y="2.5" width="14" height="19" rx="2"/><path d="M3.5 7h4M3.5 12h4M3.5 17h4M10.5 8h6M10.5 12h6M10.5 16h3.5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 20.5c1.4-3.9 4.4-6 8-6s6.6 2.1 8 6"/>',
  sliders: '<path d="M3.5 7h9M18.5 7h2M3.5 17h3M12.5 17h8"/><circle cx="15.5" cy="7" r="2.5"/><circle cx="9.5" cy="17" r="2.5"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.8-4.8"/>',
  phone: '<path d="M5 3.5h3.2l1.8 4.8-2.4 1.5a11.5 11.5 0 0 0 6.6 6.6l1.5-2.4 4.8 1.8V19a2 2 0 0 1-2 2C10.3 21 3 13.7 3 5.5a2 2 0 0 1 2-2z"/>',
  chat: '<path d="M3.5 20.5l1.3-4A8.5 8.5 0 1 1 8 19.6z"/><path d="M9 9.2c0 3 2.7 5.8 5.8 5.8l1-1.6-2-1-1 .8a4 4 0 0 1-2-2l.8-1-1-2z" stroke-width="1.6"/>',
  check: '<path d="M4.5 12.5 9.5 17.5 19.5 6.5"/>',
  chev: '<path d="m9 5.5 6.5 6.5L9 18.5"/>',
  back: '<path d="M20 12H4.5M10.5 5.5 4 12l6.5 6.5"/>',
  replay: '<path d="M3.5 4v5.5H9"/><path d="M4.4 15a8 8 0 1 0 .9-6.9L3.5 9.5"/>',
  speaker: '<path d="M3.5 9h4l5-4v14l-5-4h-4z"/><path d="M16 8.5a4.8 4.8 0 0 1 0 7M18.8 5.8a8.6 8.6 0 0 1 0 12.4"/>',
  pencil: '<path d="M4 20h4L19.5 8.5l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  scissors: '<circle cx="6" cy="6.5" r="3"/><circle cx="6" cy="17.5" r="3"/><path d="M8.6 8.2 20 18M8.6 15.8 20 6"/>',
  needle: '<path d="M20.5 3.5 6 18l-2.5 2.5"/><path d="M17.2 4.3l2.5 2.5"/><path d="M14 5.5C9 6 5 9 9 12.5s1 8-5 7.5"/>',
  alert: '<path d="M12 3.5 2.5 20.5h19z"/><path d="M12 10v4.5M12 17.5h.01"/>',
  arrow: '<path d="M4 12h15.5M13.5 5.5 20 12l-6.5 6.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  download: '<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>',
  sparkle: '<path d="M12 3.5v4M12 16.5v4M3.5 12h4M16.5 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/>',
};

export type IconName = keyof typeof P;

export function Icon({ name, size = 24, ...rest }: { name: IconName; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}
      dangerouslySetInnerHTML={{ __html: P[name] }} />
  );
}

/** Naap's mark: a speech bubble made of measuring tape, with voice bars inside. Takes the theme's colours. */
export function NaapMark({ size = 26 }: { size?: number }) {
  const bubble = 'M21 13H43A9 9 0 0 1 52 22V32A9 9 0 0 1 43 41H29L18 50L21 41A9 9 0 0 1 12 32V22A9 9 0 0 1 21 13Z';
  return <svg width={size} height={size} viewBox="8 9 48 45" aria-hidden="true" focusable="false">
    <path d={bubble} fill="none" stroke="currentColor" strokeWidth="6.2" strokeLinejoin="round"/>
    <path d={bubble} fill="none" stroke="var(--forest, #6f2744)" strokeWidth="2.6" strokeDasharray="0.8 3.2" strokeLinejoin="round"/>
    <g fill="currentColor"><rect x="24.6" y="23.5" width="3.6" height="7" rx="1.8"/><rect x="30.2" y="20" width="3.6" height="14" rx="1.8"/><rect x="35.8" y="22.2" width="3.6" height="9.6" rx="1.8"/></g>
  </svg>;
}
