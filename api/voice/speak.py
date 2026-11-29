"""Vercel: Naap's free natural voice (Microsoft Edge neural voices via edge-tts). Mirrors server/voice.mjs.
POST {"text", "lang", "voice"?, "rate"?} -> audio/mpeg. No key, no account; text is never stored."""
import asyncio
import json
from http.server import BaseHTTPRequestHandler

import edge_tts

VOICES = {
    "en-US-EmmaMultilingualNeural", "en-US-AvaMultilingualNeural", "hi-IN-SwaraNeural", "hi-IN-MadhurNeural",
    "en-US-AndrewMultilingualNeural", "en-US-BrianMultilingualNeural", "bn-IN-TanishaaNeural", "bn-IN-BashkarNeural",
    "en-IN-NeerjaNeural", "en-IN-PrabhatNeural",
}
DEFAULT = {"hi": "en-US-EmmaMultilingualNeural", "en": "en-IN-NeerjaNeural", "bn": "bn-IN-TanishaaNeural"}
RATES = {"-10%", "+0%", "+5%", "+10%", "+15%"}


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
        self.send_header("Cache-Control", "private, max-age=86400")
        self.end_headers()
        self.wfile.write(audio)
