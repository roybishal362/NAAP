"""Read short overlapping PCM snapshots. Captions are provisional and never populate a slip."""
import base64
import io
import json
from pathlib import Path
import sys
import wave

from vosk import KaldiRecognizer, Model, SetLogLevel

SetLogLevel(-1)
root = Path(__file__).resolve().parents[1] / ".voice-model"
models = {}
print('{"ready":true}', flush=True)
for line in sys.stdin:
    try:
        job = json.loads(line)
        lang = job["lang"]
        if lang not in models:
            models[lang] = Model(str(root / ("captions-" + lang)))
        with wave.open(io.BytesIO(base64.b64decode(job["audio"])), "rb") as audio:
            if audio.getframerate() != 16000 or audio.getnchannels() != 1 or audio.getsampwidth() != 2 or audio.getnframes() > 96000:
                raise ValueError("Expected mono 16 kHz audio")
            recognizer = KaldiRecognizer(models[lang], 16000)
            ended = recognizer.AcceptWaveform(audio.readframes(audio.getnframes()))
            if ended:
                text = json.loads(recognizer.Result()).get("text", "")
            else:
                text = json.loads(recognizer.PartialResult()).get("partial", "")
        print(json.dumps({"text":text}), flush=True)
    except Exception:
        print('{"error":"Caption unavailable"}', flush=True)
