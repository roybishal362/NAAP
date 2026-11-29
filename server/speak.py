"""Naap's free natural voice: Microsoft Edge neural voices through edge-tts (no key, no account).
JSON lines in ({"id", "text", "voice", "rate"}) and out ({"id", "audio": base64 mp3} or {"id", "error"}).
Several sentences are synthesized at once, so an early fetch never holds up the line Naap needs now."""
import asyncio
import base64
import json
import sys
import threading

import edge_tts

# Windows starts Python with a legacy code page; Naap's sentences are Hindi and Bengali, so insist on UTF-8.
sys.stdin.reconfigure(encoding="utf-8")
sys.stdout.reconfigure(encoding="utf-8")


async def synthesize(text, voice, rate):
    audio = bytearray()
    async for chunk in edge_tts.Communicate(text, voice, rate=rate).stream():
        if chunk["type"] == "audio":
            audio += chunk["data"]
    return bytes(audio)


def reply(message):
    sys.stdout.write(json.dumps(message) + "\n")
    sys.stdout.flush()


async def job(line):
    try:
        request = json.loads(line)
    except ValueError:
        return
    try:
        audio = await asyncio.wait_for(synthesize(request["text"], request["voice"], request.get("rate", "+0%")), 20)
        reply({"id": request["id"], "audio": base64.b64encode(audio).decode()} if audio else {"id": request["id"], "error": "No audio"})
    except Exception as error:  # the kind only (never the text) is reported, for diagnosis
        reply({"id": request.get("id"), "error": "Voice unavailable", "kind": type(error).__name__})


def main():
    loop = asyncio.new_event_loop()
    done = asyncio.Event()

    def read():
        for line in sys.stdin:
            loop.call_soon_threadsafe(lambda l=line: loop.create_task(job(l)))
        loop.call_soon_threadsafe(done.set)

    reply({"ready": True})
    threading.Thread(target=read, daemon=True).start()
    loop.run_until_complete(done.wait())


main()
