"""Builds the voice-eval corpus: realistic tailor phrases with the measurement they must produce.
Run with any Python: python eval/make_corpus.py  -> eval/corpus.json
"""
import json, random, pathlib

random.seed(7)
HI_NUM = {
    1: 'एक', 2: 'दो', 3: 'तीन', 4: 'चार', 5: 'पाँच', 6: 'छह', 7: 'सात', 8: 'आठ', 9: 'नौ', 10: 'दस', 11: 'ग्यारह', 12: 'बारह', 13: 'तेरह', 14: 'चौदह', 15: 'पंद्रह', 16: 'सोलह', 17: 'सत्रह',
    18: 'अठारह', 19: 'उन्नीस', 20: 'बीस', 21: 'इक्कीस', 22: 'बाईस', 23: 'तेईस', 24: 'चौबीस', 25: 'पच्चीस', 26: 'छब्बीस',
    27: 'सत्ताईस', 28: 'अट्ठाईस', 29: 'उनतीस', 30: 'तीस', 31: 'इकतीस', 32: 'बत्तीस', 33: 'तैंतीस', 34: 'चौंतीस',
    35: 'पैंतीस', 36: 'छत्तीस', 37: 'सैंतीस', 38: 'अड़तीस', 39: 'उनतालीस', 40: 'चालीस', 41: 'इकतालीस', 42: 'बयालीस',
    43: 'तैंतालीस', 44: 'चवालीस', 45: 'पैंतालीस', 46: 'छियालीस', 47: 'सैंतालीस', 48: 'अड़तालीस',
}
# field key -> spoken forms (Hindi and the English words tailors use), plausible range
FIELDS = {
    'chest': (['छाती', 'चेस्ट', 'सीना'], 28, 46),
    'waist': (['कमर', 'वेस्ट'], 22, 42),
    'hip': (['हिप', 'सीट'], 30, 46),
    'shoulder': (['कंधा', 'शोल्डर', 'तीरा'], 12, 17),
    'length': (['लंबाई', 'लेंथ'], 13, 44),
    'sleeve_length': (['बाजू', 'स्लीव', 'आस्तीन'], 8, 24),
    'armhole': (['मुड्ढा', 'आर्महोल'], 14, 20),
    'neck_front': (['आगे गला', 'फ्रंट नेक'], 5, 10),
    'neck_back': (['पीछे गला', 'बैक नेक'], 6, 11),
    'bottom': (['मोहरी', 'बॉटम'], 10, 18),
    'thigh': (['जांघ', 'थाई'], 18, 30),
}
FRAC = {0.5: 'साढ़े', 0.25: 'सवा', 0.75: 'पौने'}

def say_num(v):
    whole, frac = int(v), round(v - int(v), 2)
    if frac == 0: return HI_NUM[whole]
    if frac == 0.75: return f"{FRAC[0.75]} {HI_NUM[whole + 1]}"
    return f"{FRAC[frac]} {HI_NUM[whole]}"

def value(lo, hi):
    v = random.randint(lo, hi - 1) + random.choice([0, 0, 0.5, 0.5, 0.25, 0.75])
    return v

templates = ['{f} {n}', '{f} {n}', '{f} {n} इंच', '{f} का नाप {n}', '{n} {f}']
cases = []
for key, (forms, lo, hi) in FIELDS.items():
    for i in range(4):
        v = value(lo, hi)
        f = random.choice(forms)
        t = random.choice(templates)
        if t.startswith('{n}'): t = '{f} {n}'  # keep value-after-field for the main set
        cases.append({'kind': 'single', 'text': t.format(f=f, n=say_num(v)), 'truth': {key: v}})

# corrections inside one phrase and across phrases
for key in ['chest', 'waist', 'shoulder', 'length']:
    forms, lo, hi = FIELDS[key]
    a, b = value(lo, hi), value(lo, hi)
    while b == a: b = value(lo, hi)
    cases.append({'kind': 'correction', 'text': f"{forms[0]} {say_num(a)}... नहीं, {say_num(b)}", 'truth': {key: b}})

# fillers and chatter that must not change the order
for t in ['दीदी चाय लोगी?', 'अरे बेटा दरवाज़ा बंद कर दो', 'हाँ हाँ अभी आती हूँ', 'मशीन का धागा टूट गया']:
    cases.append({'kind': 'chatter', 'text': t, 'truth': {}})

# split across a pause: field now, value in the next phrase
for key in ['chest', 'armhole', 'neck_front']:
    forms, lo, hi = FIELDS[key]
    v = value(lo, hi)
    cases.append({'kind': 'split', 'text': forms[0], 'then': say_num(v), 'truth': {key: v}})

out = pathlib.Path(__file__).with_name('corpus.json')
out.write_text(json.dumps(cases, ensure_ascii=False, indent=1), encoding='utf-8')
print(len(cases), 'cases ->', out)
