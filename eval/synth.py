"""Synthesises the corpus with Kokoro-82M (Apache-2.0, local, keyless) as 16 kHz mono WAV.
Optionally mixes shop noise (sewing-machine hum + needle clicks + fan) at a given SNR.
Usage: <kokoro-python> -I eval/synth.py <corpus.json> <out_dir> [snr_db|clean]
"""
import json, sys, pathlib
import numpy as np, soundfile as sf
from kokoro import KPipeline

corpus = json.loads(pathlib.Path(sys.argv[1]).read_text(encoding='utf-8'))
out = pathlib.Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
snr = None if len(sys.argv) < 4 or sys.argv[3] == 'clean' else float(sys.argv[3])
pipe = KPipeline(lang_code='h', repo_id='hexgrad/Kokoro-82M')
rng = np.random.default_rng(11)

def tts(text):
    parts = [np.asarray(a) for _, _, a in pipe(text, voice='hf_alpha', speed=1.0)]
    a = np.concatenate(parts).astype(np.float32) if parts else np.zeros(2400, np.float32)
    # 24 kHz -> 16 kHz
    idx = np.arange(0, len(a), 1.5)
    return np.interp(idx, np.arange(len(a)), a).astype(np.float32)

def shop_noise(n):
    t = np.arange(n) / 16000
    hum = 0.5 * np.sin(2 * np.pi * 100 * t) + 0.25 * np.sin(2 * np.pi * 200 * t) + 0.12 * np.sin(2 * np.pi * 300 * t)
    clicks = np.zeros(n); period = int(16000 / 11)  # needle ~11 strokes/s
    for k in range(0, n, period):
        L = min(160, n - k); clicks[k:k + L] += np.exp(-np.arange(L) / 25) * rng.uniform(.6, 1)
    fan = np.convolve(rng.normal(0, 1, n), np.ones(12) / 12, mode='same')
    return (hum * .5 + clicks * .8 + fan * .6).astype(np.float32)

def mix(speech, snr_db):
    pad = np.zeros(int(16000 * .6), np.float32)
    s = np.concatenate([pad, speech, pad])
    if snr_db is None: return s
    nz = shop_noise(len(s))
    ps, pn = np.mean(speech ** 2), np.mean(nz ** 2)
    return (s + nz * np.sqrt(ps / (pn * 10 ** (snr_db / 10)))).astype(np.float32)

for i, c in enumerate(corpus):
    a = tts(c['text'])
    sf.write(out / f'{i:03d}.wav', np.clip(mix(a, snr), -1, 1), 16000, subtype='PCM_16')
    if 'then' in c:
        b = tts(c['then'])
        sf.write(out / f'{i:03d}b.wav', np.clip(mix(b, snr), -1, 1), 16000, subtype='PCM_16')
print('synthesised', len(corpus), 'cases ->', out, 'snr', snr)
