"""Incremental, provisional shop-floor captions. The final recognizer owns order data."""
import base64
import io
import json
from pathlib import Path
from threading import Lock, Timer
import sys
import wave

from vosk import KaldiRecognizer, Model, SetLogLevel

SetLogLevel(-1)
root = Path(__file__).resolve().parents[1] / ".voice-model"
models = {}
streams = {}
lock = Lock()


def expire(key, state):
    with lock:
        if streams.get(key) is state:
            streams.pop(key)


def caption(job):
    lang = job["lang"]
    if lang not in ("hi", "en"):
        raise ValueError("Unsupported language")
    with wave.open(io.BytesIO(base64.b64decode(job["audio"])), "rb") as audio:
        if (audio.getframerate(), audio.getnchannels(), audio.getsampwidth()) != (16000, 1, 2) or audio.getnframes() > 96000:
            raise ValueError("Expected mono 16 kHz audio")
        pcm = audio.readframes(audio.getnframes())
    if lang not in models:
        models[lang] = Model(str(root / ("captions-" + lang)))
    key = job.get("stream")
    seq = job.get("seq", 0)
    with lock:
        state = streams.get(key)
        if state is None:
            if seq != 0 or (key and len(streams) >= 32):
                raise ValueError("Start a new caption turn")
            state = {"recognizer": KaldiRecognizer(models[lang], 16000), "seq": 0, "prefix": "", "lang": lang}
        if state["seq"] != seq or state["lang"] != lang:
            raise ValueError("Out of sequence")
        state = dict(state)
        recognizer = state["recognizer"]
        if recognizer.AcceptWaveform(pcm):
            state["prefix"] += json.loads(recognizer.Result()).get("text", "") + " "
            text = state["prefix"]
        else:
            text = state["prefix"] + json.loads(recognizer.PartialResult()).get("partial", "")
        if key:
            if "timer" in state:
                state["timer"].cancel()
            state["seq"] += 1
            streams[key] = state
            timer = Timer(8, expire, args=(key, state))
            timer.daemon = True
            state["timer"] = timer
            timer.start()
        return text.strip()


print('{"ready":true}', flush=True)
for line in sys.stdin:
    try:
        print(json.dumps({"text": caption(json.loads(line))}), flush=True)
    except Exception:
        print('{"error":"Caption unavailable"}', flush=True)
