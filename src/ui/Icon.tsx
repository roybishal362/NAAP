// One icon set (Direction A, drawn for Naap): 24 px grid, round stroke, colour from the text around it.
// Every icon sits next to a word; an icon alone is never the only label.
import sprite from './icons.svg?raw';

export type IconName =
  | 'mic' | 'speaker' | 'today' | 'orders' | 'person' | 'more' | 'tape' | 'scissors' | 'needle' | 'hanger' | 'ready' | 'delivered'
  | 'new' | 'rupee' | 'cash' | 'qr' | 'wa' | 'phone' | 'print' | 'edit' | 'undo' | 'clock' | 'calendar' | 'alert' | 'check-q'
  | 'chev-r' | 'chev-l' | 'chev-d' | 'close' | 'search' | 'keyboard' | 'filter' | 'board' | 'table' | 'team' | 'store' | 'box'
  | 'truck' | 'plus' | 'minus' | 'check' | 'arrow-r' | 'sun' | 'sliders' | 'grid' | 'wallet' | 'play' | 'history' | 'link' | 'lock'
  | 'eye' | 'info' | 'note' | 'camera' | 'sort' | 'sound-on' | 'split' | 'building';

/** Rendered once at the root so every <I> can reference a symbol without a network request. */
export function IconSprite() {
  return <div hidden dangerouslySetInnerHTML={{ __html: sprite }} />;
}

export function I({ n, s = 24, className = '' }: { n: IconName; s?: 16 | 18 | 20 | 24 | 28 | 32; className?: string }) {
  return <svg className={`i s${s} ${className}`} aria-hidden="true" focusable="false"><use href={'#' + n} /></svg>;
}
