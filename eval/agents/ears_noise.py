"""Mixes shop noise (sewing-machine hum + needle clicks + fan, the same model as eval/synth.py) into every clean WAV.
Usage: python -I eval/agents/ears_noise.py <clean_dir> <out_dir> <snr_db>
The clips are synthetic speech (Kokoro TTS of eval/corpus.json), never the private recordings in eval/real/.
"""
import sys, wave, pathlib
import numpy as np

src, out, snr = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), float(sys.argv[3])
out.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(11)

def shop_noise(n):
    t = np.arange(n) / 16000
    hum = 0.5 * np.sin(2 * np.pi * 100 * t) + 0.25 * np.sin(2 * np.pi * 200 * t) + 0.12 * np.sin(2 * np.pi * 300 * t)
    clicks = np.zeros(n); period = int(16000 / 11)
    for k in range(0, n, period):
        L = min(160, n - k); clicks[k:k + L] += np.exp(-np.arange(L) / 25) * rng.uniform(.6, 1)
    fan = np.convolve(rng.normal(0, 1, n), np.ones(12) / 12, mode='same')
    return hum * .5 + clicks * .8 + fan * .6

for p in sorted(src.glob('*.wav')):
    with wave.open(str(p), 'rb') as w:
        a = np.frombuffer(w.readframes(w.getnframes()), dtype='<i2').astype(np.float64) / 32768
    nz = shop_noise(len(a))
    ps, pn = np.mean(a ** 2), np.mean(nz ** 2)
    mix = a + nz * np.sqrt(ps / (pn * 10 ** (snr / 10)))
    mix = np.clip(mix / max(1.0, np.abs(mix).max()), -1, 1)
    with wave.open(str(out / p.name), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(16000)
        w.writeframes((mix * 32767).astype('<i2').tobytes())
print('mixed', len(list(out.glob('*.wav'))), 'clips at', snr, 'dB SNR')
