"""Run a fictional, hands-free fitting through Chrome, the configured speech service and the cutter sheet.

From naap: python eval/browser_fitting.py --url http://127.0.0.1:4175
Requires Playwright for Python and Chrome. Windows can synthesize the seven English fixtures locally.
On another OS, provide --audio-dir containing fitting-turn-0.wav through fitting-turn-6.wav in the order below.
Use --worksheet to rehearse a quoted bill, interrupt its read-back and decline a later change.
"""
import argparse
import base64
import json
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright


PHRASES = [
    "Chest thirty six, waist thirty two.", "No, waist thirty one.", "Now blazer.",
    "Chest forty.", "Done.", "Meera.", "Yes, save it.",
]
WORKSHEET_PHRASES = ["Stitching five hundred. Shipping seventy five. No advance.", "Yes.",
                     "Shipping ninety five.", "No."]

# Audio enters the same capture worklet and silence detector as the microphone. API requests are real.
CAPTURE = """
localStorage.setItem('naap.settings.v1', JSON.stringify({
  lang: 'en', speechLang: 'en-IN', voiceEngine: 'groq', shopName: 'Voice rehearsal', onboarded: true
}));
window.timings = [];
window.markTurn = (event, value) => timings.push({event, value, ms: Math.round(performance.now() - window.voicedEnd)});
navigator.mediaDevices.getUserMedia = async () => {
  const audio = window.fixtureAudio = new AudioContext();
  const destination = window.fixtureInput = audio.createMediaStreamDestination();
  destination.stream.getAudioTracks()[0].getSettings = () => ({echoCancellation: true});
  await audio.resume();
  return destination.stream;
};
const play = HTMLMediaElement.prototype.play;
HTMLMediaElement.prototype.play = function(...args) {
  this.addEventListener('playing', () => markTurn('speech starts', 'server voice'), {once: true});
  return play.apply(this,args);
};
if (window.speechSynthesis) {
  const speak = speechSynthesis.speak.bind(speechSynthesis);
  speechSynthesis.speak = line => {
    line.addEventListener('start', () => markTurn('speech starts', line.text), {once: true});
    speak(line);
  };
}
window.replay = async encoded => {
  const bytes = Uint8Array.from(atob(encoded), ch => ch.charCodeAt(0));
  const buffer = await fixtureAudio.decodeAudioData(bytes.buffer);
  const samples = buffer.getChannelData(0);
  let last = samples.length - 1;
  while (last > 0 && Math.abs(samples[last]) < 0.012) last--;
  window.voicedEnd = performance.now() + last / buffer.sampleRate * 1000;
  window.timings = [];
  const source = fixtureAudio.createBufferSource();
  if (window.fasterNoisyFixture) {
    // A repeatable background hum at 15 dB signal-to-noise ratio, relative to this particular clip.
    const rms=Math.sqrt(samples.reduce((n,x)=>n+x*x,0)/samples.length);
    const gain=Math.SQRT2*rms/Math.pow(10,15/20);
    for(let i=0;i<samples.length;i++) samples[i]+=gain*Math.sin(2*Math.PI*130*i/buffer.sampleRate);
    source.playbackRate.value=1.15;
    window.voicedEnd=performance.now()+last/buffer.sampleRate*1000/1.15;
  }
  source.buffer = buffer;
  source.connect(fixtureInput);
  source.start();
};
window.observeBoxes = () => {
  const previous = new Map();
  new MutationObserver(() => {
    for (const box of document.querySelectorAll('.measure-cell[data-state=captured]')) {
      const field = box.dataset.field, value = box.querySelector('strong').textContent;
      if (previous.get(field) === value) continue;
      previous.set(field, value);
      markTurn('box', field + ' ' + value);
    }
  }).observe(document.body, {subtree:true, attributes:true, characterData:true, childList:true});
};
"""


def synthesize(directory, phrases=None):
    script = """
Add-Type -AssemblyName System.Speech
$lines = [Console]::In.ReadToEnd() | ConvertFrom-Json
$voice = [System.Speech.Synthesis.SpeechSynthesizer]::new()
try {
  $voice.SelectVoiceByHints([System.Speech.Synthesis.VoiceGender]::Female,
    [System.Speech.Synthesis.VoiceAge]::Adult, 0, [cultureinfo]'en-US')
  $voice.Rate = 2
  for ($i=0; $i -lt $lines.Count; $i++) {
    $voice.SetOutputToWaveFile((Join-Path $PWD ("fitting-turn-{0}.wav" -f $i)))
    $voice.Speak($lines[$i])
  }
} finally { $voice.Dispose() }
"""
    subprocess.run(["powershell.exe", "-NoProfile", "-Command", script], cwd=directory,
                   input=json.dumps(PHRASES if phrases is None else phrases), text=True, check=True)


def rehearse(url, directory):
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome", args=["--autoplay-policy=no-user-gesture-required"])
        page = browser.new_page(service_workers="block")
        page.add_init_script(CAPTURE)
        page.goto(url.rstrip("/") + "/app")
        page.get_by_role("button", name="Kurti", exact=True).click()
        page.evaluate("observeBoxes()")
        page.get_by_role("button", name="Speak", exact=True).click()
        page.wait_for_function('window.fixtureAudio && fixtureAudio.state === "running"')
        page.wait_for_timeout(1600)
        for i, words in enumerate(PHRASES):
            audio = (directory / f"fitting-turn-{i}.wav").read_bytes()
            page.evaluate("s => replay(s)", base64.b64encode(audio).decode())
            if i == len(PHRASES) - 1:
                page.locator(".printme").wait_for(state="attached", timeout=12000)
            else:
                page.wait_for_function("performance.now() > window.voicedEnd + 3900")
            print(words, json.dumps(page.evaluate("timings.filter(row => row.ms >= 0)"), ensure_ascii=True), flush=True)
        sheet = page.locator(".printme")
        sheet.wait_for(state="attached", timeout=10000)
        items = sheet.locator(".chd").evaluate_all("""headers => headers.map(h => ({
          garment: h.textContent, sizes: Object.fromEntries(Array.from(
            h.parentElement.querySelectorAll('.cgrid > div'),
            row => [row.querySelector('span').textContent, row.querySelector('b').textContent]))
        }))""")
        assert len(items) == 2, items
        assert "Kurti" in items[0]["garment"] and items[0]["sizes"] == {"Chest": "36", "Waist": "31"}, items
        assert "Coat" in items[1]["garment"] and items[1]["sizes"] == {"Chest": "40"}, items
        print("PASS", items)
        browser.close()


def rehearse_worksheet(url, directory):
    from playwright.sync_api import expect

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome", args=["--autoplay-policy=no-user-gesture-required"])
        page = browser.new_page(service_workers="block")
        page.add_init_script(CAPTURE)
        page.goto(url.rstrip("/") + "/app/catalogue?sample&lang=en")
        page.get_by_role("button").filter(has_text="BL-01").first.click()
        page.get_by_role("button", name="Use this design").click()
        sheet = page.get_by_role("dialog")
        sheet.get_by_role("button", name="Listen", exact=True).click()
        page.wait_for_function('window.fixtureAudio && fixtureAudio.state === "running"')
        page.wait_for_timeout(1400)

        def say(i):
            data = (directory / f"fitting-turn-{i}.wav").read_bytes()
            page.evaluate("s => replay(s)", base64.b64encode(data).decode())

        def elapsed():
            return page.evaluate("Math.round(performance.now()-voicedEnd)")

        proposal = sheet.locator(".work-voice-review")
        for i, expected, answer in ((0, "Shipping ₹75", 1), (2, "Shipping ₹95", 3)):
            say(i)
            expect(proposal).to_contain_text(expected, timeout=12000)
            print("Proposal visible (ms)", elapsed(), flush=True)
            page.wait_for_function("timings.some(t => t.event === 'speech starts' && t.ms > 0)", timeout=15000)
            expect(sheet.get_by_text("Reading back the details…")).to_be_visible()
            print("First spoken detail", page.evaluate("timings"), flush=True)
            say(answer)
            expect(proposal).to_have_count(0, timeout=12000)
            print("Spoken response processed (ms)", elapsed(), flush=True)
            expect(sheet.get_by_label("Shipping (₹)")).to_have_value("75")
            expect(sheet.get_by_label("Stitching charge (₹)")).to_have_value("500")
            expect(sheet.get_by_label("Advance (₹)")).to_have_value("0")
        expect(sheet.get_by_text("Discarded. Say the correction.")).to_be_visible()
        sheet.get_by_role("button", name="Stop listening").click()
        for _ in range(2):
            sheet.get_by_role("button", name="New design with this fit").click()
        for index in (0, 2, 1):
            sheet.get_by_role("group", name="Choose garment group").get_by_role("button").nth(index).click()
            expect(sheet.get_by_role("textbox", name="Type or dictate instructions")).to_have_count(1)
        print("PASS: spoken yes and no handled the bill, and each garment group has one fitting conversation.")
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:4175")
    parser.add_argument("--audio-dir", type=Path)
    parser.add_argument("--worksheet", action="store_true")
    args = parser.parse_args()
    run = rehearse_worksheet if args.worksheet else rehearse
    if args.audio_dir:
        run(args.url, args.audio_dir)
    else:
        with tempfile.TemporaryDirectory(prefix="naap-fictional-fitting-") as temporary:
            directory = Path(temporary)
            synthesize(directory, WORKSHEET_PHRASES if args.worksheet else PHRASES)
            run(args.url, directory)
