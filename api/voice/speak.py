"""Vercel: Naap's free natural voice (Microsoft Edge neural voices via edge-tts). Mirrors server/voice.mjs.
POST {"text", "lang", "voice"?, "rate"?} -> audio/mpeg. No key, no account; text is never stored."""
import asyncio
import json
import os
import time
from http.server import BaseHTTPRequestHandler
from urllib.parse import urlsplit

import edge_tts

VOICES = {
    "en-US-EmmaMultilingualNeural", "en-US-AvaMultilingualNeural", "hi-IN-SwaraNeural", "hi-IN-MadhurNeural",
    "en-US-AndrewMultilingualNeural", "en-US-BrianMultilingualNeural", "bn-IN-TanishaaNeural", "bn-IN-BashkarNeural",
    "en-IN-NeerjaNeural", "en-IN-PrabhatNeural",
}
# One speaker for Hindi and English: Swara (chosen by the shop owner, 12 Dec 2026), a native Hindi neural voice that
# also reads English with an Indian accent, so Naap sounds like the same woman in both languages.
ONE_VOICE = "hi-IN-SwaraNeural"
DEFAULT = {"hi": ONE_VOICE, "en": ONE_VOICE, "bn": "bn-IN-TanishaaNeural"}
RATES = {"-10%", "+0%", "+5%", "+10%", "+15%"}
PER_MINUTE = 40  # a fitting speaks a short sentence every few seconds at most
HITS = {}


def allowed_origin(headers):
    """Only Naap's own pages may use the voice. Same rule as _guard.js: a fixed list (NAAP_PUBLIC_ORIGIN,
    NAAP_ALLOWED_ORIGINS), plus this deployment's own Host on Vercel, which routes by Host."""
    origin = headers.get("origin") or ""
    host = urlsplit(origin).netloc
    if not host:
        return False
    listed = [os.environ.get("NAAP_PUBLIC_ORIGIN", "")] + os.environ.get("NAAP_ALLOWED_ORIGINS", "").split(",")
    if host in [urlsplit(o.strip()).netloc for o in listed if o.strip()]:
        return True
    return bool(os.environ.get("VERCEL")) and host == headers.get("host")


def rate_limited(headers, now=None):
    now = time.time() if now is None else now
    ip = (headers.get("x-forwarded-for") or "").split(",")[0].strip() or headers.get("x-real-ip") or "unknown"
    recent = [t for t in HITS.get(ip, []) if now - t < 60]
    limited = len(recent) >= PER_MINUTE  # refused requests are not counted
    if not limited:
        recent.append(now)
    HITS[ip] = recent
    if len(HITS) > 5000:
        for k in [k for k, v in HITS.items() if not v or now - v[-1] >= 60]:
            del HITS[k]
    return limited


async def synthesize(text, voice, rate):
    audio = bytearray()
    async for chunk in edge_tts.Communicate(text, voice, rate=rate).stream():
        if chunk["type"] == "audio":
            audio += chunk["data"]
    return bytes(audio)


class handler(BaseHTTPRequestHandler):
    def _status(self, code, message):
        body = json.dumps({"error": message}).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if not allowed_origin(self.headers):
            return self._status(403, "Forbidden")
        if rate_limited(self.headers):
            return self._status(429, "Too many requests")
        try:
            length = int(self.headers.get("content-length") or 0)
            if not 0 < length <= 8192:
                return self._status(400, "Bad request")
            request = json.loads(self.rfile.read(length).decode("utf-8"))
            text = " ".join(str(request.get("text") or "").split())
            if not text or len(text) > 400:
                return self._status(400, "Bad request")
            lang = request.get("lang") if request.get("lang") in DEFAULT else "hi"
            voice = request.get("voice") if request.get("voice") in VOICES else DEFAULT[lang]
            rate = request.get("rate") if request.get("rate") in RATES else "+0%"
        except (ValueError, TypeError, AttributeError):
            return self._status(400, "Bad request")
        try:
            audio = asyncio.run(asyncio.wait_for(synthesize(text, voice, rate), 20))
        except Exception:
            return self._status(503, "Natural voice unavailable")
        if not audio:
            return self._status(503, "Natural voice unavailable")
        self.send_response(200)
        self.send_header("Content-Type", "audio/mpeg")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(audio)
