// The slip being written is kept on the phone until it is saved, so a stray ✕, the back gesture,
// a reload or an incoming call never loses a half-taken fitting.
import { hasContent, type Draft } from './draft.ts';
import { storageKey } from './workspace.ts';

const KEY = storageKey('naap.unsavedDraft', 'unsavedDraft');
const MAX_AGE = 7 * 864e5;
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const store = (): Store | undefined => { try { return globalThis.localStorage; } catch { return undefined; } };

export function keepUnsaved(d: Draft, now = Date.now(), s = store()) {
  if (!s) return false;
  try { if (hasContent(d)) s.setItem(KEY, JSON.stringify({ at: now, draft: d })); else s.removeItem(KEY); return true; } catch { return false; }
}
export function readUnsaved(now = Date.now(), s = store()): Draft | undefined {
  try {
    const raw = s?.getItem(KEY);
    if (!raw) return;
    const { at, draft } = JSON.parse(raw) as { at: number; draft: Draft };
    if (now - at > MAX_AGE || !draft || !Array.isArray(draft.items) || !hasContent(draft)) { s?.removeItem(KEY); return; }
    return draft;
  } catch { return; }
}
export function dropUnsaved(s = store()) { try { s?.removeItem(KEY); } catch { /* ignore */ } }
