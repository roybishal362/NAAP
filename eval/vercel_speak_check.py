# Serves api/voice/speak.py the way Vercel calls it, then sends real requests (UTF-8 Hindi, bad input).
import importlib.util, json, threading, urllib.request, urllib.error
from http.server import HTTPServer
spec = importlib.util.spec_from_file_location('speak', 'api/voice/speak.py'); mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
server = HTTPServer(('127.0.0.1', 0), mod.handler); port = server.server_address[1]
threading.Thread(target=server.serve_forever, daemon=True).start()
def post(body):
    req = urllib.request.Request(f'http://127.0.0.1:{port}/api/voice/speak', data=json.dumps(body, ensure_ascii=False).encode('utf-8'), headers={'content-type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=40) as r: return r.status, r.headers.get('content-type'), r.read()
    except urllib.error.HTTPError as e: return e.code, e.headers.get('content-type'), e.read()
code, kind, audio = post({'text': 'छाती 34, कमर 28। लिख दूँ?', 'lang': 'hi'})
print('hindi sentence:', code, kind, len(audio), 'bytes', 'MP3 frame' if audio[:2] in (b'\xff\xf3', b'\xff\xfb', b'ID') else audio[:20])
open('eval/vercel-speak.mp3', 'wb').write(audio)
print('empty text:', post({'text': '', 'lang': 'hi'})[0])
print('too long:', post({'text': 'क' * 401, 'lang': 'hi'})[0])
print('unknown voice falls back to default:', post({'text': 'ठीक है', 'lang': 'hi', 'voice': 'evil'})[0])
server.shutdown()
