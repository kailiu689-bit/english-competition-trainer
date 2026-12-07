"""Create static MP3s from the original question scripts with Piper Cori en_GB."""
import json
import subprocess
import sys
import tempfile
import wave
from pathlib import Path
from piper import PiperVoice
from piper.config import SynthesisConfig

voice = PiperVoice.load(sys.argv[1])
rows = json.loads(subprocess.check_output(["node", "scripts/listening.mjs"], text=True))
with tempfile.TemporaryDirectory() as tmp:
    path = str(Path(tmp) / "speech.wav")
    for key, script in rows:
        with wave.open(path, "wb") as wav:
            voice.synthesize_wav(script, wav, syn_config=SynthesisConfig(length_scale=1.10))
        subprocess.run([
            "ffmpeg", "-loglevel", "error", "-y", "-i", path, "-af",
            "adelay=180,apad=pad_dur=0.30", "-codec:a", "libmp3lame", "-b:a",
            "64k", str(Path("public/media") / (key + ".mp3")),
        ], check=True)
print(f"Rendered {len(rows)} MP3 files")
