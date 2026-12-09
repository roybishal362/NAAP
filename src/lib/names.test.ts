import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { nm } from './names.ts';

describe('names follow the screen language', () => {
  it('Hindi names read in English', () => {
    for (const [hi, en] of [['प्रिया शर्मा', 'Priya Sharma'], ['बबीता देवी', 'Babita Devi'], ['मौसुमी दास', 'Mousumi Das'], ['रिंकी गुप्ता', 'Rinki Gupta'],
      ['तारा टेलर्स', 'Tara Tailors'], ['पूजा सिंह', 'Pooja Singh'], ['निशा कुमारी', 'Nisha Kumari'], ['रमेश वर्मा', 'Ramesh Verma'], ['तनुश्री बनर्जी', 'Tanushree Banerjee']])
      assert.equal(nm(hi, 'en'), en);
  });
  it('English names read in Hindi', () => {
    for (const [en, hi] of [['Priya Sharma', 'प्रिया शर्मा'], ['Babita Devi', 'बबीता देवी'], ['Tara Tailors', 'तारा टेलर्स'], ['Rinki Gupta', 'रिंकी गुप्ता']])
      assert.equal(nm(en, 'hi'), hi);
  });
  it('names the dictionary does not know still come out readable, never blank or garbled', () => {
    assert.equal(nm('Priyanka Rawat', 'hi'), 'प्रियंका रावत'.replace('रावत', nm('Rawat', 'hi')));
    assert.match(nm('Priyanka', 'hi'), /^[ऀ-ॿ]+$/);
    assert.match(nm('लक्ष्मीकांत', 'en'), /^[A-Za-z]+$/);
  });
  it('leaves the right script, digits and punctuation alone', () => {
    assert.equal(nm('Priya Sharma', 'en'), 'Priya Sharma');
    assert.equal(nm('प्रिया शर्मा', 'hi'), 'प्रिया शर्मा');
    assert.equal(nm('वार्ड 12, पानी टंकी', 'hi'), 'वार्ड 12, पानी टंकी');
    assert.equal(nm('', 'en'), ''); assert.equal(nm(undefined, 'en'), '');
  });
});
