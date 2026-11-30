"""Verify clean-install Telugu speech input and generation of a new financial readback."""
import io
import json
from pathlib import Path
import subprocess
import sys
from urllib.request import Request, urlopen
import wave

root = Path(__file__).resolve().parents[1]
url = sys.argv[1] if len(sys.argv)>1 else "http://localhost:3000"
health = json.load(urlopen(url+"/api/health", timeout=10))
assert "te" in health["regionalSpeech"] and health["teluguVoice"], health
for kind, expected in [("work", {"employer":"రవి","hours":8,"wage":700,"received":400}),
                       ("payment",{"employer":"రవి","amount":200})]:
    audio = (root / "web" / "assets" / ("te-"+kind+".wav")).read_bytes()
    req = Request(url+"/api/transcribe?language=te", data=audio, headers={"Content-Type":"audio/wav"})
    note = json.load(urlopen(req,timeout=100))["text"]
    print(kind, "recognized:", note, flush=True)
    parser = "import {interpret} from './web/speech.mjs';process.stdout.write(JSON.stringify(interpret(process.argv[1],'te')))"
    parsed = json.loads(subprocess.check_output(["node","--input-type=module","-e",parser,note],cwd=root))
    print("Structured result:",json.dumps(parsed,ensure_ascii=False),flush=True)
    assert parsed["intent"] == kind, parsed
    for key,value in expected.items():
        assert parsed["fields"].get(key) == value, parsed

req = Request(url+"/api/speak", data=json.dumps({"language":"te","text":"మీకు రావాల్సిన మొత్తం ₹125.50."}).encode(),
              headers={"Content-Type":"application/json"})
with wave.open(io.BytesIO(urlopen(req,timeout=100).read())) as wav:
    assert wav.getnchannels() == 1 and wav.getnframes() > 16000
print("PASS — real Telugu work and payment audio, ledger fields, dynamic regional readback.")
