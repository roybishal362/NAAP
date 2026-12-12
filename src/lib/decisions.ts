import { pocketNote } from './fittingNotes.ts';
import { garmentLabel, type Lang } from './format.ts';
import type { Item } from './parse.ts';
import { requirementLines } from './requirements.ts';
import { decisionLine, type Question } from './history.ts';

export interface GarmentDecision extends Question {
  id: string;
  kind: 'discussion' | 'question';
}

export { isAgreed, agreedAnswer, decisionLine } from './history.ts';
export function garmentSummary(item: Item, lang: Lang): string {
  const details = [item.design, ...requirementLines(item.requirements, lang), item.referenceDetail,
    ...(item.decisions ?? []).filter(n => n.kind === 'question').map(n => decisionLine(n, lang))].filter(Boolean);
  return garmentLabel(item.garment, lang) + ' · ' + (details.join(' · ') || (lang === 'hi' ? 'अभी कोई पसंद दर्ज नहीं है।' : 'No choices recorded yet.'));
}

export function makeNote(text: string, kind: GarmentDecision['kind'] = 'question'): GarmentDecision {
  return { id: crypto.randomUUID(), kind, text: text.trim().slice(0, 300), at: Date.now() };
}

const pocketWords = /\bpockets?\b|पॉकेट|जेब|\b(?:jeb|zeb)\b/i;
const leftWords = /\bleft\b|बाईं|बायीं|बाएँ|baayi/i;
const rightWords = /\bright\b|दाईं|दायीं|दाएँ|daayi/i;

function sideOf(text: string) {
  const left = leftWords.test(text), right = rightWords.test(text);
  if (left === right) return undefined;
  return left ? 'left' : 'right';
}

export function pocketPlacement(notes: GarmentDecision[] = []) {
  const note = notes.filter(n => n.kind === 'question' && pocketWords.test(n.text)).at(-1);
  if (!note) return undefined;
  const agreed = Boolean(note.doneAt !== undefined && note.answer?.trim());
  const answer = agreed ? note.answer!.trim() : '';
  if (/\b(no|neither|skip|omit|without|remove|cancel|don't|do not|both)\b|नहीं|हटा|दोनों|nahi/i.test(answer)) return undefined;
  if (leftWords.test(answer) && rightWords.test(answer)) return undefined;
  const side = sideOf(answer) ?? sideOf(note.text);
  return side ? { side, note, agreed } : undefined;
}

/** Move an explicitly sided pocket request onto the garment's decision list. Preserve other notes on the same item. */
export function recordPocket(item: Item, words: string): Item {
  if (!item.garment || !sideOf(words) || !pocketWords.test(words)) return item;
  const text = pocketNote(words);
  if (!text || !sideOf(text)) return item;
  const lines = item.requirements?.instructions?.split('\n') ?? [];
  if (!lines.includes(text)) return item;
  const instructions = lines.filter(line => line !== text).join('\n') || undefined;
  const notes = item.decisions ?? [];
  return { ...item, requirements: { ...item.requirements, instructions },
    decisions: notes.some(n => n.text === text.slice(0,300)) ? notes : [...notes, makeNote(text)] };
}
