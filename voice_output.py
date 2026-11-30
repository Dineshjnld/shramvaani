"""Speak the actual reviewed values on the app host. No transcripts are retained."""
import ctypes
import io
import os
from functools import lru_cache
from importlib.util import find_spec
from pathlib import Path
import re
import shutil
import subprocess
import sys
from threading import Lock
import unicodedata
import wave

from regional_asr import _download, _valid_file, model_directory

VOICE_REV = "03b8afc6a42ab34599a268d00c874e0024f4345c"
VOICE_BASE = "https://huggingface.co/rhasspy/piper-voices/resolve/" + VOICE_REV + "/te/te_IN/padmavathi/medium"
VOICE_NAME = "te_IN-padmavathi-medium.onnx"
VOICE_FILES = {
    VOICE_NAME: (63516050, "414aa5960d91ceb6e45bbdf8c27fdc71af09f205130d7be4e99470f3c2cfa57d"),
    VOICE_NAME+".json": (4974, "6c86e4ee99d379815f78a75f23cdad62ccf50370062dd915c233d6e22de7109f"),
}
RUPEES = {"te":"రూపాయలు", "hi":"रुपये", "ta":"ரூபாய்", "kn":"ರೂಪಾಯಿ", "en":"rupees"}
PAISE = {"te":"పైసలు", "hi":"पैसे", "ta":"பைசா", "kn":"ಪೈಸೆ", "en":"paise"}
voice_lock = Lock()


def prepare_telugu():
    for name, asset in VOICE_FILES.items():
        _download(model_directory() / "voice", name, asset, base_url=VOICE_BASE)


def has_neural_telugu():
    root = model_directory() / "voice"
    return find_spec("piper") is not None and all(
        (root/n).is_file() and (root/n).stat().st_size == spec[0] for n, spec in VOICE_FILES.items()
    )


def basic_voice_available():
    return bool(shutil.which("espeak-ng") or (os.name == "nt" and find_spec("piper")))


def spoken_text(text: str, lang: str) -> str:
    text = "".join(str(unicodedata.digit(c)) if c.isdecimal() else c for c in text)
    def currency(match):
        whole, _, fraction = match[1].replace(",", "").partition(".")
        paise = int(fraction.ljust(2, "0")[:2])
        amount = whole + " " + RUPEES[lang]
        return amount + (" " + str(paise) + " " + PAISE[lang] if paise else "")
    return re.sub(r"₹\s*(\d[\d,]*(?:\.\d{1,2})?)", currency, text)


@lru_cache(maxsize=1)
def _neural_voice():
    from piper import PiperVoice
    folder = model_directory() / "voice"
    if not all(_valid_file(folder / name, asset) for name, asset in VOICE_FILES.items()):
        raise RuntimeError("The Telugu voice needs to be prepared again")
    return PiperVoice.load(folder / VOICE_NAME, use_cuda=False)


def speech_wav(text: str, lang: str) -> bytes:
    if lang not in RUPEES or not text.strip() or len(text) > 650:
        raise ValueError("Choose a supported language and a short reply")
    message = spoken_text(text, lang)
    if lang == "te" and has_neural_telugu():
        with voice_lock:
            out = io.BytesIO()
            with wave.open(out, "wb") as audio:
                _neural_voice().synthesize_wav(message, audio)
            return out.getvalue()
    if shutil.which("espeak-ng"):
        cmd = ["espeak-ng", "-b", "1", "-v", lang, "-s", "150", "--stdout", "--stdin"]
    elif os.name == "nt" and find_spec("piper"):
        cmd = [sys.executable, str(Path(__file__).resolve()), "system-voice", lang]
    else:
        raise RuntimeError("A local voice is unavailable")
    return subprocess.run(cmd, input=message.encode(), stdout=subprocess.PIPE,
                          stderr=subprocess.DEVNULL, timeout=15, check=True).stdout


def _windows_voice(lang):
    """Use the wheel's bundled eSpeak on Windows, isolated from Piper phonemization."""
    import piper
    folder = Path(piper.__file__).parent
    dll = ctypes.CDLL(str(folder / "espeakbridge.pyd"))
    dll.espeak_Initialize.argtypes = (ctypes.c_int,ctypes.c_int,ctypes.c_char_p,ctypes.c_int)
    rate = dll.espeak_Initialize(2, 0, os.fsencode(folder), 0)
    if rate <= 0 or dll.espeak_SetVoiceByName(lang.encode()) != 0:
        raise RuntimeError("Voice unavailable")
    chunks = []
    callback_type = ctypes.CFUNCTYPE(ctypes.c_int, ctypes.POINTER(ctypes.c_short), ctypes.c_int, ctypes.c_void_p)
    @callback_type
    def collect(samples, count, _events):
        if samples and count:
            chunks.append(ctypes.string_at(samples, count * 2))
        return 0
    dll.espeak_SetSynthCallback(collect)
    dll.espeak_SetParameter(1, 150, 0)
    dll.espeak_Synth.argtypes = (ctypes.c_char_p,ctypes.c_size_t,ctypes.c_uint,ctypes.c_int,
                                 ctypes.c_uint,ctypes.c_uint,ctypes.c_void_p,ctypes.c_void_p)
    raw = sys.stdin.buffer.read(4000)
    if dll.espeak_Synth(raw, len(raw)+1, 0, 1, 0, 1, None, None) != 0 or not chunks:
        raise RuntimeError("Speech synthesis failed")
    out = io.BytesIO()
    with wave.open(out,"wb") as audio:
        audio.setparams((1,2,rate,0,"NONE","NONE"))
        audio.writeframes(b"".join(chunks))
    dll.espeak_Terminate()
    sys.stdout.buffer.write(out.getvalue())


if __name__ == "__main__":
    if sys.argv[1:] == ["prepare"]:
        prepare_telugu()
    elif len(sys.argv) == 3 and sys.argv[1] == "system-voice" and sys.argv[2] in RUPEES:
        _windows_voice(sys.argv[2])
