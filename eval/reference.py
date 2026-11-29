"""Best-effort reference transcript of a real recording (slow, offline): large multilingual model + Silero VAD."""
import sys, json, pathlib, wave, numpy as np
from faster_whisper import WhisperModel
root = pathlib.Path(__file__).resolve().parents[1] / '.voice-model'
which, lang = sys.argv[2], (sys.argv[3] if len(sys.argv) > 3 and sys.argv[3] != 'auto' else None)
m = WhisperModel(str(root if which == 'turbo' else root / 'hindi'), device='cpu', compute_type='int8', cpu_threads=3, local_files_only=True)
w = wave.open(sys.argv[1]); audio = np.frombuffer(w.readframes(w.getnframes()), '<i2').astype(np.float32) / 32768
segs, info = m.transcribe(audio, language=lang, vad_filter=True, vad_parameters={'min_silence_duration_ms': 300},
                          beam_size=4, condition_on_previous_text=False, word_timestamps=False)
print('detected', info.language, round(info.language_probability, 2))
for s in segs: print(f'{s.start:6.1f}-{s.end:5.1f}  {s.text.strip()}')
