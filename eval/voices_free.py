"""Free voice audition (no key, no account): Microsoft Edge neural voices via edge-tts.
Usage: python -P eval/voices_free.py   → open eval/voices/index.html
"""
import asyncio, pathlib, html
import edge_tts

OUT = pathlib.Path(__file__).with_name('voices')
OUT.mkdir(exist_ok=True)
HI = 'छाती 34, कमर 28। लिख दूँ? ... प्रिया जी की छाती पिछली बार साढ़े 34 थी, अब 38। सही है? ... पीछे गला कितना? ... सेव हो गया।'
BN = 'বুক চৌত্রিশ, কোমর আঠাশ। লিখে দেব? ... পিছনের গলা কত? ... সেভ হয়ে গেছে।'
VOICES = [
    ('hi-IN-SwaraNeural', '+0%', HI, 'Swara · Hindi female'),
    ('hi-IN-SwaraNeural', '+10%', HI, 'Swara · Hindi female, a little faster'),
    ('hi-IN-MadhurNeural', '+0%', HI, 'Madhur · Hindi male'),
    ('en-US-AvaMultilingualNeural', '+0%', HI, 'Ava · multilingual female (conversational)'),
    ('en-US-EmmaMultilingualNeural', '+0%', HI, 'Emma · multilingual female (cheerful)'),
    ('en-US-AndrewMultilingualNeural', '+0%', HI, 'Andrew · multilingual male (warm)'),
    ('bn-IN-TanishaaNeural', '+0%', BN, 'Tanishaa · Bengali female'),
    ('bn-IN-BashkarNeural', '+0%', BN, 'Bashkar · Bengali male'),
]

async def main():
    rows = []
    for voice, rate, text, label in VOICES:
        name = f"{voice}{'' if rate == '+0%' else '_' + rate.strip('+%')}.mp3"
        try:
            await edge_tts.Communicate(text, voice, rate=rate).save(str(OUT / name))
            rows.append(f'<li><b>{html.escape(label)}</b> <code>{voice} {rate}</code><br><audio controls preload="none" src="{name}"></audio></li>')
            print('ok', name)
        except Exception as e:  # one failing voice should not stop the page
            print('failed', voice, type(e).__name__)
    (OUT / 'index.html').write_text(f'''<!doctype html><meta charset="utf-8"><title>Naap voice audition (free)</title>
<style>body{{font:18px system-ui;margin:32px;max-width:760px}}li{{margin:18px 0}}audio{{width:100%;margin-top:6px}}code{{color:#666;font-size:14px}}</style>
<h1>Naap voice audition</h1><p>All voices are free (no key, no account). Hindi samples say:</p>
<p>{html.escape(HI)}</p><p>Bengali samples say: {html.escape(BN)}</p><ul>{"".join(rows)}</ul>''', encoding='utf-8')

asyncio.run(main())
