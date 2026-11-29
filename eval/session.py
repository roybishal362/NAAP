"""Synthesises realistic multi-minute fitting sessions (16 kHz mono) with ground truth.
Speakers vary (two female Kokoro voices for the tailor, a male voice for the customer), pauses vary,
and the noisy variant adds a sewing machine, a fan and a TV talking in the background.
Usage: <kokoro-python> -I eval/session.py <out_dir>
"""
import json, sys, pathlib
import numpy as np, soundfile as sf, torch
torch.set_num_threads(2)
from kokoro import KPipeline

out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
pipe = KPipeline(lang_code='h', repo_id='hexgrad/Kokoro-82M')
rng = np.random.default_rng(5)

def tts(text, voice, speed=1.0):
    parts = [np.asarray(a) for _, _, a in pipe(text, voice=voice, speed=speed)]
    a = np.concatenate(parts).astype(np.float32)
    return np.interp(np.arange(0, len(a), 1.5), np.arange(len(a)), a).astype(np.float32)

T, C = 'hf_alpha', 'hm_omega'   # tailor, customer
# (speaker, text, pause_after_seconds). Truth is the final slip after every correction.
SESSIONS = {
 'blouse': ({'chest': 34, 'waist': 30, 'shoulder': 14.5, 'length': 15, 'sleeve_length': 11.5, 'armhole': 16, 'neck_front': 7, 'neck_back': 9}, [
  (T, 'ब्लाउज़ का नाप लेते हैं', 1.2), (T, 'दीदी, हाथ थोड़ा ऊपर करो', 2.5), (T, 'छाती चौंतीस', 3.0),
  (T, 'हाँ', 1.0), (T, 'कमर अट्ठाईस', 1.4), (T, 'कंधा साढ़े चौदह', 2.2), (C, 'दीदी, बाजू थोड़ी ढीली रखना', 1.5),
  (T, 'हाँ हाँ, रख दूँगी', 1.8), (T, 'लंबाई पंद्रह', 2.6), (T, 'बाजू ग्यारह... नहीं, साढ़े ग्यारह', 2.0),
  (T, 'मुड्ढा सोलह', 1.3), (T, 'आगे गला सात', 2.0), (T, 'पीछे गला', 1.6), (T, 'नौ', 2.4),
  (T, 'बेटा, दो मिनट रुको', 2.0), (T, 'नहीं, कमर तीस', 3.0), (C, 'चाय ठंडी हो जाएगी', 1.5), (T, 'हो गया', 2.0)]),
 'kurti': ({'chest': 36, 'waist': 32.5, 'hip': 40, 'shoulder': 15, 'length': 38, 'sleeve_length': 17.25, 'armhole': 17, 'neck_front': 6.5}, [
  (T, 'कुर्ती बनानी है', 1.5), (T, 'छाती छत्तीस', 2.0), (T, 'कमर साढ़े बत्तीस', 1.2), (T, 'हिप चालीस', 2.8),
  (C, 'लंबाई घुटने तक चाहिए', 1.4), (T, 'ठीक है, लंबाई अड़तीस', 2.0), (T, 'कंधा पंद्रह', 1.0),
  (T, 'बाजू सवा सत्रह', 2.5), (T, 'मुड्ढा सत्रह', 1.5), (T, 'आगे गला साढ़े छह', 3.0), (T, 'हो गया', 2.0)]),
}
TV = ['आज मौसम साफ रहेगा और तापमान बत्तीस डिग्री तक जाएगा', 'शहर में नई सड़क का काम शुरू हो गया है',
      'खेल समाचार में भारत ने मैच तीन विकेट से जीत लिया', 'बाज़ार में सब्ज़ियों के दाम बढ़ गए हैं']

def shop_noise(n):
    t = np.arange(n) / 16000
    hum = .5 * np.sin(2 * np.pi * 100 * t) + .25 * np.sin(2 * np.pi * 200 * t) + .12 * np.sin(2 * np.pi * 300 * t)
    on = (np.sin(2 * np.pi * t / 23) > -.2).astype(np.float32)   # the machine runs in bursts
    clicks = np.zeros(n); period = int(16000 / 11)
    for k in range(0, n, period):
        L = min(160, n - k); clicks[k:k + L] += np.exp(-np.arange(L) / 25) * rng.uniform(.6, 1)
    fan = np.convolve(rng.normal(0, 1, n), np.ones(12) / 12, mode='same')
    return ((hum * .5 + clicks * .8) * on + fan * .6).astype(np.float32)

for name, (truth, lines) in SESSIONS.items():
    clips, marks, pos = [], [], int(16000 * .8)
    clips.append(np.zeros(pos, np.float32))
    for spk, text, pause in lines:
        a = tts(text, spk) * (0.55 if spk == C else 1.0)   # the customer stands further from the phone
        marks.append({'start': round(pos / 16000, 2), 'end': round((pos + len(a)) / 16000, 2), 'speaker': spk, 'text': text})
        gap = np.zeros(int(16000 * pause), np.float32)
        clips += [a, gap]; pos += len(a) + len(gap)
    clean = np.concatenate(clips)
    sf.write(out / f'{name}-clean.wav', np.clip(clean, -1, 1), 16000, subtype='PCM_16')
    speech_power = np.mean(np.concatenate([c for c in clips if np.any(c)]) ** 2)
    nz = shop_noise(len(clean))
    nz *= np.sqrt(speech_power / (np.mean(nz ** 2) * 10 ** (12 / 10)))   # 12 dB SNR
    tv = np.concatenate([tts(s, 'hf_beta', 1.1) for s in TV * 6])[:len(clean)]
    tv = np.pad(tv, (0, len(clean) - len(tv)))
    tv *= np.sqrt(speech_power / (np.mean(tv ** 2) * 10 ** (18 / 10)))   # TV 18 dB below the tailor
    sf.write(out / f'{name}-noisy.wav', np.clip(clean + nz + tv, -1, 1), 16000, subtype='PCM_16')
    (out / f'{name}.json').write_text(json.dumps({'truth': truth, 'lines': marks}, ensure_ascii=False, indent=1), encoding='utf-8')
    print(name, round(len(clean) / 16000, 1), 's')
