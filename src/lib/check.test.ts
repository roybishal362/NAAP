import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { findIssue, issuePrompt } from './check.ts';
import { applyParse, emptyDraft } from './draft.ts';
import { parse } from './parse.ts';

const T = new Date(2026, 10, 29);
const prev = { blouse: { chest: 34, waist: 28 } };

function step(text: string, d = emptyDraft()) {
  const out = applyParse(d, parse(text, T));
  return { d: out.draft, changed: out.changed };
}

describe('Naap Check', () => {
  it('flags a big jump from last visit and phrases it naturally', () => {
    const { d, changed } = step('Priya blouse chest 38');
    const i = findIssue(d, changed, prev, new Set());
    assert.ok(i);
    assert.equal(i!.kind, 'delta');
    assert.equal(i!.prev, 34);
    assert.equal(issuePrompt(i!, 'hi', 'Priya'), 'Priya जी की छाती पिछली बार 34 थी, अब 38। सही है?');
  });
  it('masculine words say था', () => {
    const { d, changed } = step('blouse kandha 16');
    const i = findIssue(d, changed, { blouse: { shoulder: 14 } }, new Set());
    assert.equal(issuePrompt(i!, 'hi'), 'कंधा पिछली बार 14 था, अब 16। सही है?');
  });
  it('small changes pass silently', () => {
    const { d, changed } = step('blouse chest saade 34 kamar 28');
    assert.equal(findIssue(d, changed, prev, new Set()), undefined);
  });
  it('impossible values are flagged even for a new customer', () => {
    const { d, changed } = step('blouse chest 340');
    assert.equal(findIssue(d, changed, {}, new Set())?.kind, 'range');
  });
  it('proportion check: waist much bigger than chest', () => {
    const { d, changed } = step('blouse chest 30 kamar 40');
    assert.equal(findIssue(d, changed, {}, new Set())?.kind, 'proportion');
  });
  it('once accepted, the same value is not asked again', () => {
    const { d, changed } = step('blouse chest 38');
    assert.equal(findIssue(d, changed, prev, new Set(['blouse.chest.38'])), undefined);
  });
});
