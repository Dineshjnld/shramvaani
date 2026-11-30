"""Run against a running disposable judge instance. Uses fictional data and random credentials."""
import base64
import json
import os
import secrets
import sys
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from uuid import uuid4

URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3000"
ROOT = Path(__file__).resolve().parents[1]


def request(path, body=None, headers=None, status=200):
    req = Request(URL + path, data=body, headers=headers or {})
    try:
        with urlopen(req, timeout=50) as res:
            assert res.status == status, (path, res.status, status)
            return res.read()
    except HTTPError as e:
        assert e.code == status, (path, e.code, status)
        return e.read()


def main():
    screen = request("/").decode()
    assert "ShramVaani AI" in screen and 'src="app.mjs"' in screen
    health = json.loads(request("/api/health"))
    assert health["app"] == "shramvaani" and health["localSpeech"]
    for audio, expected in [("work","seven hundred"),("payment","two hundred"),("query","owe me")]:
        wav = (ROOT / "web" / "assets" / (audio+"-example.wav")).read_bytes()
        assert expected in json.loads(request("/api/transcribe", wav, {"Content-Type":"audio/wav"}))["text"]
    request("/api/transcribe", b"bad", {"Content-Type":"audio/wav"}, 422)
    request("/api/interpret", b'{"text":"test","language":"en","today":"2026-11-30","consent":false}', {"Content-Type":"application/json"},403)
    vault = secrets.token_hex(16)
    auth = secrets.token_urlsafe(32)
    path = "/api/vaults/" + vault + "/sync"
    def sync(data, key=auth, status=200):
        return json.loads(request(path, json.dumps(data).encode(), {"Content-Type":"application/json","Authorization":"Bearer "+key},status))
    event = {"id":str(uuid4()),"box":base64.urlsafe_b64encode(os.urandom(64)).rstrip(b"=").decode()}
    sync({}, status=404)
    page = sync({"create":True,"events":[event]})
    assert page["events"] == [event]
    assert sync({"after":page["after"],"events":[event]})["events"] == []
    sync({},secrets.token_urlsafe(32),403)
    sync({"events":[{**event,"box":event["box"]+"A"}]},status=409)
    assert sync({})["events"] == [event]
    print("PASS — main screen, three real audio transcriptions, malformed audio, consent, vault access, retry and conflict.")


if __name__ == "__main__":
    main()
