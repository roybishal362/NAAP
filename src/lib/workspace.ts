// Which book this tab shows. The real book is the default. The demo (?demo) and the sample shop (?sample) get their
// own database and settings, so sample customers can never enter a real shop's records, and a demo can never change
// the real shop's name or language.

const params = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);

/** The sample shop, with or without the scripted fitting. */
export const sampleShop = params.has('demo') || params.has('sample');
/** The scripted demo fitting (needs a tap first, so the browser lets Naap speak). */
export const scriptedDemo = sampleShop && params.has('demo');
/** Undefined for the real book. */
export const sandbox = sampleShop ? 'demo' : undefined;

export const dbName = sandbox ? 'naap.' + sandbox : 'naap';
/** localStorage key; the real book keeps its original keys so nothing existing is lost. */
export const storageKey = (realKey: string, name: string) => sandbox ? `naap.${sandbox}.${name}` : realKey;
