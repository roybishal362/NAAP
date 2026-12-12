"""Local, memory-only speech recognition. One model serves consecutive fitting phrases."""
import base64
import io
import json
import os
from pathlib import Path
from functools import lru_cache
import sys
import wave

import numpy as np

from faster_whisper import WhisperModel
from faster_whisper.vad import VadOptions, get_speech_timestamps

project_model = Path(__file__).resolve().parents[1] / ".voice-model"
default_model = str(project_model) if (project_model / "model.bin").exists() else "small"
@lru_cache(maxsize=2)
def load_model(path):
    return WhisperModel(path, device="cpu", compute_type="int8", local_files_only=True,
                        cpu_threads=int(os.environ.get("NAAP_THREADS", min(os.cpu_count() or 2, 4))))

def model_for(lang):
    override = os.environ.get("NAAP_MODEL")
    hindi = project_model / "hindi"
    path = str(hindi) if lang == "hi" and (hindi / "model.bin").is_file() else default_model
    return load_model(override or path)

def speech_audio(audio):
    # First reject non-speech. Keep internal pauses for corrections, trimming only the two outer edges.
    if len(audio) < 160 or not get_speech_timestamps(audio, VadOptions(min_speech_duration_ms=80, min_silence_duration_ms=400)):
        return None
    windows = audio[:len(audio) // 160 * 160].reshape(-1, 160)
    rms = np.sqrt(np.mean(windows ** 2, axis=1))
    voiced = np.flatnonzero(rms > max(.001, rms.max() * .018))
    if not voiced.size:
        return None
    return audio[max(0, voiced[0] * 160 - 1280):min(len(audio), (voiced[-1] + 1) * 160 + 1280)]

def denoise(audio):
    """Spectral noise reduction for a busy home or shop: children, fans, machines, a TV.
    The noise profile is the quiet floor of each frequency band in this segment; speech above it is kept."""
    n, hop = 512, 128
    if len(audio) < n * 4:
        return audio
    win = np.hanning(n).astype(np.float32)
    frames = np.lib.stride_tricks.sliding_window_view(np.pad(audio, (n, n)), n)[::hop] * win
    spec = np.fft.rfft(frames, axis=1)
    mag = np.abs(spec)
    noise = np.percentile(mag, 20, axis=0)
    gain = np.clip(1 - 1.6 * noise / np.maximum(mag, 1e-8), 0.12, 1)
    # Smooth the gain over time so speech does not sound watery.
    gain = np.apply_along_axis(lambda g: np.convolve(g, np.ones(3) / 3, mode="same"), 0, gain)
    clean = np.fft.irfft(spec * gain, n=n, axis=1) * win
    out = np.zeros(len(audio) + 2 * n + n, np.float32)
    norm = np.zeros_like(out)
    for i, f in enumerate(clean):
        out[i * hop:i * hop + n] += f
        norm[i * hop:i * hop + n] += win ** 2
    out = (out / np.maximum(norm, 1e-6))[n:n + len(audio)]
    # Bring quiet, distant speech up to a steady level (at most 8x).
    rms = np.sqrt(np.mean(out ** 2)) + 1e-9
    return (out * min(8.0, 0.08 / rms)).clip(-1, 1).astype(np.float32)

def decode(audio, lang, retry=False):
    segments, _ = model_for(lang).transcribe(audio, language=None if lang == 'auto' else lang, beam_size=3 if retry else 4,
                    length_penalty=.5 if retry else 1, repetition_penalty=1.05, no_repeat_ngram_size=4,
                    vad_filter=False, condition_on_previous_text=False, temperature=0)
    return " ".join(s.text.strip() for s in segments if s.avg_logprob > -1.1 and s.no_speech_prob < .75)

def suspect(text, seconds):
    words = text.split()
    groups = [tuple(words[i:i+4]) for i in range(len(words)-3)]
    # A damaged Unicode token or a decoder loop is not fit to apply to an order.
    return ("\ufffd" in text or len(words) > 8 + 6 * seconds
            or any(groups.count(g) >= 3 for g in set(groups)))

model_for("hi")
print('{"ready":true}', flush=True)
for line in sys.stdin:
    try:
        job = json.loads(line)
        with wave.open(io.BytesIO(base64.b64decode(job["audio"])), "rb") as wav:
            if wav.getnchannels() != 1 or wav.getsampwidth() != 2:
                raise ValueError("Expected mono PCM16")
            rate = wav.getframerate()
            if not 8000 <= rate <= 96000 or wav.getnframes() > rate * 30:
                raise ValueError("Expected a short speech segment")
            audio = np.frombuffer(wav.readframes(wav.getnframes()), dtype="<i2").astype(np.float32) / 32768
        if rate != 16000:
            audio = np.interp(np.arange(0, len(audio), rate / 16000), np.arange(len(audio)), audio).astype(np.float32)
        if os.environ.get("NAAP_DENOISE", "1") != "0":
            audio = denoise(audio)
        audio = speech_audio(audio)
        if audio is None:
            print('{"text":""}', flush=True)
            continue
        seconds = len(audio) / 16000
        text = decode(audio, job["lang"])
        if suspect(text, seconds):
            text = decode(np.pad(audio, (0, 1920)), job["lang"], retry=True)
            if suspect(text, seconds):
                text = ""
        print(json.dumps({"text": text}), flush=True)
    except Exception:
        print('{"error":"Transcription failed"}', flush=True)
