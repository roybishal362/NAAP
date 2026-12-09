import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Conversation } from './conversation.ts';
import { emptyDraft } from './draft.ts';
import { checkedReading, readingFromAudio } from './fittingVerification.ts';
import { sentences } from './speech.ts';

function fitting() {
  const c = new Conversation('en');
  let draft = { ...emptyDraft(), customerName: 'Meera' };
  draft.items[0].garment = 'kurti';
  const hear = (text: string) => {
    const step = c.hear(text, draft, 'listening');
    draft = { ...step.draft, customerName: 'Meera' };
    return step;
  };
  return { c, hear, draft: () => draft, prompt: () => c.prompt(draft) };
}

test('a corrupted chest/hip split holds its number and accepts the spoken field on the correct garment', () => {
  const s = fitting();
  s.hear('छात्री हिप'); s.hear('साढ़े बयालीस');
  assert.deepEqual(s.draft().items[0].measurements, {});
  assert.equal(s.c.heldValue, 42.5);
  assert.match(s.hear('done').say!, /Kurti.*which measurement/i);
  s.hear('छाती');
  assert.deepEqual(s.draft().items[0].measurements, { chest: 42.5 });
  assert.equal(s.c.heldValue, undefined);
  assert.match(s.prompt()!, /Kurti.*Chest.*42 and a half/);
  s.hear('yes');
  assert.equal(s.hear('done').action, 'review');
  assert.equal(s.c.hear('yes save it', s.draft(), 'review').action, 'save');
});

test('switching garments keeps unresolved numbers on their original item and preserves a second held number', () => {
  const s = fitting();
  s.hear('42'); s.hear('31'); s.hear('ab blazer ka naap');
  assert.equal(s.draft().items[s.draft().active].garment, 'coat');
  assert.equal(s.c.heldFor(s.draft().active), undefined);
  assert.match(s.prompt()!, /^Kurti/);
  s.hear('chest');
  assert.deepEqual(s.draft().items[0].measurements, {chest:42});
  assert.deepEqual(s.draft().items[1].measurements, {});
  assert.match(s.prompt()!, /31/);
  s.hear('rehne do');
  assert.equal(s.c.heldValue, undefined);
});

test('weak audio and verifier guesses must be read back before a spoken yes can accept them', () => {
  const s = fitting();
  const uncertain = s.c.hearUncertain('waist 30',s.draft());
  assert.deepEqual(uncertain.changed, []);
  assert.ok(uncertain.proposal);
  s.hear('yes');
  assert.deepEqual(s.draft().items[0].measurements, {});
  assert.match(s.prompt()!, /Waist 30.*Apply/);
  s.hear('yes');
  assert.equal(s.draft().items[0].measurements.waist,30);

  s.hear('42');
  s.prompt();
  s.c.suggest(s.draft(),'hip',42,'hip 42');
  s.prompt(); s.hear('no');
  assert.equal(s.c.proposal, undefined);
  assert.equal(s.c.heldValue,42);
  assert.match(s.prompt()!, /Which measurement/);
  s.hear('chest');
  assert.equal(s.draft().items[0].measurements.chest,42);
  assert.equal(s.draft().items[0].measurements.hip,undefined);
});

test('spoken corrections survive moving on and a second unusual measurement still gets checked', () => {
  const s = fitting();
  s.hear('waist 30'); s.prompt(); s.hear('no, 32'); s.prompt(); s.hear('length 40');
  assert.equal(s.c.isApproved(s.draft(),0,'waist'),false);
  assert.match(s.prompt()!, /Waist 32/);
  s.hear('yes');
  assert.ok(s.c.isApproved(s.draft(),0,'waist'));
  s.c.prev = {kurti:{chest:36,shoulder:14}};
  s.hear('chest 40 shoulder 17');
  assert.equal(s.c.issue?.key,'chest');
  s.prompt(); s.hear('yes');
  assert.equal(s.c.issue?.key,'shoulder');
  assert.match(s.hear('done').say!, /Shoulder/);
});

test('reusable garment opening and playback echo preserve an interrupting correction', () => {
  const s = fitting();
  s.c.lastSaid = 'Kurti · Chest 32. Shall I write that?';
  assert.deepEqual(sentences(s.c.lastSaid), ['Kurti','Chest 32. Shall I write that?']);
  assert.equal(s.c.playbackEcho('shall I write that'),true);
  assert.equal(s.c.playbackEcho('no chest 33'),false);
  assert.equal(s.c.playbackEcho('chest 32 and a half'),false);
  s.c.lastSaid = 'Chest 36 waist 30. Is that right?';
  assert.equal(s.c.playbackEcho('chest 30 waist 36'),false);
});

test('a second reading needs a complete absolute value and evidence in the audio or transcript', () => {
  const candidate = { field:'armhole', fieldWords:'arm hole',valueWords:'seventeen and a half'};
  assert.deepEqual(checkedReading('left arm hole seventeen and a half',candidate),{key:'armhole',value:17.5});
  assert.equal(checkedReading('left arm hole seventeen and a half',{...candidate,valueWords:'seventeen'}),undefined);
  assert.equal(checkedReading('length 40 rupees',{field:'length',fieldWords:'length',valueWords:'40'}),undefined);
  assert.equal(checkedReading('chest 42',{field:'hip',fieldWords:'chest',valueWords:'42'}),undefined);
  assert.equal(checkedReading('arm hole missing',candidate),undefined);
  assert.equal(readingFromAudio('chest 42.5',42),undefined);
  assert.deepEqual(readingFromAudio('chest 42.5',42.5),{key:'chest',value:42.5});
  assert.equal(readingFromAudio('chest 42 waist 30'),undefined);
});

test('repairs two recorded field-name errors only in measurement context', () => {
  const s = fitting();
  s.hear('आस तीन बारह'); s.hear('आर महोल का सत्रह');
  assert.deepEqual(s.draft().items[0].measurements,{sleeve_length:12,armhole:17});
});

test('a possibly clipped half inch gets a spoken check and cannot vanish at finish', () => {
  const s=fitting();
  const step=s.hear('लेंथ सार है 31 इंट');
  assert.equal(step.proposal?.result.items[0].measurements.length,31.5);
  assert.equal(s.draft().items[0].measurements.length,undefined);
  assert.match(s.hear('done').say!,/Length 31 and a half/);
  s.hear('yes');
  assert.equal(s.draft().items[0].measurements.length,31.5);
});

test('another clean number gets its own read-back while a previous field is unresolved', () => {
  const s=fitting(); s.hear('42'); s.prompt(); s.hear('length 40');
  assert.match(s.prompt()!,/Length 40/);
  s.hear('yes'); assert.ok(s.c.isApproved(s.draft(),0,'length'));
  assert.match(s.hear('done').say!,/Which measurement/);
  s.hear('chest'); assert.equal(s.draft().items[0].measurements.chest,42);
});

test('a doubled unlabelled decimal asks for a fresh reading without occupying a measurement box', () => {
  const s=fitting(); s.hear('13.13');
  assert.equal(s.c.heldValue,undefined);
  assert.match(s.prompt()!,/full value/);
  s.hear('shoulder 13.5'); assert.equal(s.draft().items[0].measurements.shoulder,13.5);
});

test('real audio transcribed as waste or Blazor keeps a corrected waist on the kurti and the next chest on the coat', () => {
  const s=fitting(); s.hear('Chest 36, waist 32.'); s.prompt();
  s.hear('No, waste 31.'); s.hear('Now Blazor.'); s.hear('Chest 40.');
  assert.deepEqual(s.draft().items.map(it => [it.garment,it.measurements]),[['kurti',{chest:36,waist:31}],['coat',{chest:40}]]);
});

test('a missed change of garment stops later numbers from overwriting the previous garment', () => {
  const s=fitting(); s.hear('chest 36');
  assert.match(s.hear('switch to blayzah').say!,/Which garment/);
  assert.match(s.hear('chest 40').say!,/Which garment/);
  assert.match(s.hear('done').say!,/Which garment/);
  assert.equal(s.draft().items[0].measurements.chest,36);
  s.hear('blazer'); s.hear('chest 40');
  assert.equal(s.draft().items[1].measurements.chest,40);
});

test('taking other measurements first defers a doubtful reading until review and keeps it on the original garment', () => {
  const s=fitting(); s.c.hearUncertain('waist 31',s.draft());
  s.hear('chest 36'); s.hear('now blazer'); s.hear('chest 40');
  assert.match(s.hear('done').say!,/Kurti.*Waist 31/);
  s.hear('yes');
  assert.deepEqual(s.draft().items.map(it=>it.measurements),[{chest:36,waist:31},{chest:40}]);
  assert.equal(s.draft().active,1);
  assert.equal(s.hear('done').action,'review');
});
test('a later explicit measurement supersedes a doubtful reading for that field', () => {
  const s=fitting(); s.c.hearUncertain('waist 31',s.draft());
  s.hear('chest 36'); s.hear('waist 32');
  assert.equal(s.hear('done').action,'review');
  assert.equal(s.draft().items[0].measurements.waist,32);
});

test('a damaged spoken neckline cannot display 92 inches as a captured measurement', () => {
  const s=fitting();
  const step=s.c.hear('परंत नेक बान्ने',s.draft(),'listening',true,true);
  assert.equal(step.draft.items[0].measurements.neck,undefined);
  assert.match(s.c.prompt(step.draft)!,/Neck.*92/);
  s.c.hear('no',step.draft,'listening');
  assert.equal(s.c.proposal,undefined);
});
test('other valid measurements in a rapid phrase land while the unusual one waits for explicit acceptance', () => {
  const s=fitting();
  const step=s.c.hear('waist 32 neck 92',s.draft(),'listening',true,true);
  assert.deepEqual(step.draft.items[0].measurements,{waist:32});
  assert.match(s.c.prompt(step.draft)!,/Neck.*92/);
  const yes=s.c.hear('yes',step.draft,'listening');
  assert.deepEqual(yes.draft.items[0].measurements,{waist:32,neck:92});
  assert.equal(s.c.issue,null);
});

test('the seat round on trousers uses hip limits during live capture', () => {
  const c = new Conversation('hi');
  const draft = emptyDraft(); draft.items[0].garment = 'pant';
  const step = c.hear('गोला अड़तीस',draft,'listening',true,true);
  assert.equal(step.draft.items[0].measurements.hip,38);
  assert.equal(c.proposal,undefined);
});
