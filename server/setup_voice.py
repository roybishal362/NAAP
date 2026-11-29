"""Install the final and live-caption models on the app host."""
import argparse
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory
from urllib.request import urlopen
from zipfile import ZipFile

from huggingface_hub import snapshot_download

root = Path(__file__).resolve().parents[1] / ".voice-model"
root.mkdir(exist_ok=True)
args = argparse.ArgumentParser()
args.add_argument("--captions-only", action="store_true")
if not args.parse_args().captions_only:
    snapshot_download("mobiuslabsgmbh/faster-whisper-large-v3-turbo", local_dir=root,
                      allow_patterns=["*.json", "model.bin"])
    snapshot_download("collabora/faster-whisper-small-hindi", local_dir=root / "hindi",
                      allow_patterns=["*.json", "model.bin", "README.md"])

for lang, name in [("hi", "vosk-model-small-hi-0.22"), ("en", "vosk-model-small-en-in-0.4")]:
    dest = root / ("captions-" + lang)
    if (dest / "am" / "final.mdl").is_file():
        continue
    with TemporaryDirectory(dir=root) as scratch:
        folder = Path(scratch)
        with urlopen("https://alphacephei.com/vosk/models/" + name + ".zip", timeout=90) as response:
            archive = folder / "model.zip"
            with archive.open("wb") as output:
                shutil.copyfileobj(response, output)
        with ZipFile(archive) as model:
            for member in model.infolist():
                target = (folder / member.filename).resolve()
                if not target.is_relative_to(folder.resolve()):
                    raise ValueError("Unexpected archive entry")
            model.extractall(folder)
        shutil.copytree(folder / name, dest, dirs_exist_ok=True)
