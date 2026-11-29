"""ASR benchmark: transcribes every WAV in a folder under one configuration and writes JSON.
Usage: python -I eval/asr_bench.py <audio_dir> <out.json> <model: hindi|turbo> <device: cpu|cuda> <prompt: none|prompt|hot>
Speed and text are both recorded so accuracy and latency can be compared.
"""
import json, sys, time, pathlib, wave, os
import numpy as np
from faster_whisper import WhisperModel

root = pathlib.Path(__file__).resolve().parents[1] / '.voice-model'
audio_dir, out, which, device, mode = sys.argv[1:6]
path = str(root / 'hindi') if which == 'hindi' else str(root)
compute = 'int8' if device == 'cpu' else 'int8_float16'
t0 = time.time()
model = WhisperModel(path, device=device, compute_type=compute, local_files_only=True, cpu_threads=2)
load = time.time() - t0
PROMPT = 'दर्ज़ी का नाप: छाती बत्तीस, कमर अट्ठाईस, कंधा साढ़े चौदह, बाजू सवा सत्रह, लंबाई चौंतीस, मुड्ढा सोलह, आगे गला सात, पीछे गला नौ।'
HOT = 'छाती कमर कंधा बाजू लंबाई मुड्ढा गला मोहरी हिप जांघ साढ़े सवा पौने इंच'

def read(p):
    with wave.open(str(p), 'rb') as w:
        return np.frombuffer(w.readframes(w.getnframes()), dtype='<i2').astype(np.float32) / 32768

rows = {}
for p in sorted(pathlib.Path(audio_dir).glob('*.wav')):
    a = read(p)
    t = time.time()
    kw = dict(language='hi', beam_size=int(os.environ.get('BEAM', 4)), repetition_penalty=1.05, no_repeat_ngram_size=4,
              vad_filter=False, condition_on_previous_text=False, temperature=0)
    if mode == 'prompt': kw['initial_prompt'] = PROMPT
    if mode == 'hot': kw['hotwords'] = HOT
    segs, _ = model.transcribe(a, **kw)
    text = ' '.join(s.text.strip() for s in segs if s.avg_logprob > -1.1 and s.no_speech_prob < .75)
    rows[p.stem] = {'text': text, 'sec': round(time.time() - t, 3), 'dur': round(len(a) / 16000, 2)}
pathlib.Path(out).write_text(json.dumps({'config': [which, device, mode], 'load': round(load, 1), 'rows': rows}, ensure_ascii=False, indent=1), encoding='utf-8')
rt = sum(r['sec'] for r in rows.values()) / max(1, sum(r['dur'] for r in rows.values()))
print(which, device, mode, 'load', round(load, 1), 's  real-time factor', round(rt, 3))
