"""Held-out ears set: eval/corpus.json read by two Microsoft neural voices (Madhur, male; Swara, female) that the reader's
rules were never tuned on, as 16 kHz mono WAV named <index><voice>.wav (Kokoro made the tuning set).
Usage: python eval/agents/ears_voices.py <out_dir>
"""
import asyncio, json, pathlib, subprocess, sys, tempfile
import edge_tts

out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
corpus = json.loads(pathlib.Path('eval/corpus.json').read_text(encoding='utf-8'))
VOICES = {'m': 'hi-IN-MadhurNeural', 's': 'hi-IN-SwaraNeural'}

async def main():
    for i, c in enumerate(corpus):
        if c['kind'] == 'split': continue  # a two-part phrase; the bench joins halves only for the Kokoro set
        for tag, voice in VOICES.items():
            wav = out / f'{i:03d}{tag}.wav'
            if wav.exists(): continue
            with tempfile.TemporaryDirectory() as d:
                mp3 = pathlib.Path(d) / 'a.mp3'
                await edge_tts.Communicate(c['text'].replace('...', ', '), voice).save(str(mp3))
                subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', str(mp3), '-ac', '1', '-ar', '16000', str(wav)], check=True)
    print('voices', len(list(out.glob('*.wav'))), 'clips')

asyncio.run(main())
