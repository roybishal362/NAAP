import type { Lang } from '../lib/format.ts';

/** A built-in design's picture. These were drawn with an AI image tool (Gemini) from the design brief, and the
 *  caption says so: a customer must never take them for a photo of the shop's own work. */
export function DesignImage({ src, alt, lang, className }: { src: string; alt: string; lang: Lang; className?: string }) {
  return <figure className={'design-image' + (className ? ' ' + className : '')}>
    <img decoding="async" width="1200" height="900" src={src} alt={alt} />
    <figcaption>{lang === 'hi' ? 'AI से बना चित्र · Gemini · सामने और पीछे' : 'AI-made image · Gemini · front and back'}</figcaption>
  </figure>;
}
