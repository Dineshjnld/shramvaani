"""CPU transcription for Telugu, Hindi, Tamil and Kannada wage notes.

AI4Bharat IndicConformer (MIT) supplies the acoustic model. Parismita Global
Solutions publishes the quantized NeMo CTC ONNX conversion and shared tokens:
https://huggingface.co/parismitaglobalsolutions/indicconformer-sherpa-onnx
The conversion is downloaded by exact revision and verified before use.
Inference accepts arbitrary short audio and does not send it to any service.
"""

import argparse
from array import array
import hashlib
import http.client
import importlib.util
import os
from functools import lru_cache
from pathlib import Path
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request

from speech_local import SAMPLE_RATE, _read_pcm


REVISION = "9721eb71eea141fae0982cfcdb9dd2e3d4953c4a"
BASE_URL = "https://huggingface.co/parismitaglobalsolutions/indicconformer-sherpa-onnx/resolve/" + REVISION
TOKENS = (67_605, "ee60967630213f31951817ac8b402b92ec18cce80718a24a49b388e56672dfb2")
MODELS = {
    "te": (197_595_693, "710f176e33080f1be84b4f38bb5f33be3f522dcf4f191bf4d5cc89f7a85924f3"),
    "hi": (197_595_593, "915c71e04dd7e5378a4057fdebb252b3a587188e4e99db6d7ce0909ad5ad05fa"),
    "ta": (197_595_513, "abb7b59d706b8d27ba3fb5e5e3db7671c9e1a09bf7bc6122de507c60030e65fb"),
    "kn": (197_595_728, "b226ce7e4ea35b0dd66991964bd00e011b6b14b0fcdf4f7d1cccd777781c94dc"),
}
_inference_lock = threading.Lock()


def model_directory() -> Path:
    configured = os.getenv("SHRAMVAANI_MODEL_DIR")
    if configured:
        return Path(configured).expanduser()
    if os.name == "nt":
        return Path(os.getenv("LOCALAPPDATA", Path.home())) / "ShramVaani" / "regional-models"
    return Path(os.getenv("XDG_CACHE_HOME", Path.home() / ".cache")) / "shramvaani" / "regional-models"


def _language(value: str) -> str:
    lang = value.lower().replace("_", "-").split("-")[0]
    if lang not in MODELS:
        raise ValueError("Choose Telugu (te), Hindi (hi), Tamil (ta), or Kannada (kn).")
    return lang


def _correct_size(path: Path, expected: int) -> bool:
    try:
        return path.is_file() and path.stat().st_size == expected
    except OSError:
        return False


def _valid_file(path: Path, asset: tuple[int, str]) -> bool:
    if not _correct_size(path, asset[0]):
        return False
    with path.open("rb") as content:
        return hashlib.file_digest(content, "sha256").hexdigest() == asset[1]


def available_languages() -> list[str]:
    """Return installed local languages without loading any models or downloading."""
    if importlib.util.find_spec("sherpa_onnx") is None:
        return []
    root = model_directory()
    if not _correct_size(root / "tokens.txt", TOKENS[0]):
        return []
    return [lang for lang, (size, _) in MODELS.items()
            if _correct_size(root / lang / "model.int8.onnx", size)]


def _download(root: Path, name: str, asset: tuple[int, str], base_url: str = BASE_URL) -> None:
    """Install a pinned public ONNX asset with bounded reads and resumable retries."""
    dest = root / name
    if _valid_file(dest, asset):
        return
    dest.parent.mkdir(exist_ok=True, parents=True)
    with tempfile.NamedTemporaryFile(dir=dest.parent, prefix=".model-", delete=False) as tmp:
        partial = Path(tmp.name)
    try:
        for attempt in range(3):
            start = partial.stat().st_size
            headers = {"User-Agent": "ShramVaani-model-setup/1", "Accept-Encoding": "identity"}
            if start:
                headers["Range"] = "bytes=" + str(start) + "-"
            url = base_url.rstrip("/") + "/" + name
            request = urllib.request.Request(url, headers=headers)
            try:
                with urllib.request.urlopen(request, timeout=60) as response:
                    append = start and response.status == 206
                    if append and not response.headers.get("Content-Range", "").startswith("bytes " + str(start) + "-"):
                        raise ValueError("The model host returned an unexpected byte range.")
                    with partial.open("ab" if append else "wb") as output:
                        while chunk := response.read(256 * 1024):
                            if output.tell() + len(chunk) > asset[0]:
                                raise ValueError("Received an oversized model asset: " + name)
                            output.write(chunk)
                if partial.stat().st_size != asset[0]:
                    raise OSError("The model download was interrupted.")
                break
            except (http.client.IncompleteRead, urllib.error.URLError, TimeoutError, OSError) as error:
                if attempt == 2:
                    raise RuntimeError("Could not download " + name + " from the pinned public model source.") from error
                time.sleep(2 ** attempt)
        if not _valid_file(partial, asset):
            raise ValueError("Checksum verification failed for " + name)
        # A Docker build can install as root and serve as its unprivileged user.
        partial.chmod(0o644)
        os.replace(partial, dest)
    finally:
        partial.unlink(missing_ok=True)


def prepare(languages: list[str]) -> None:
    """Download the specified public models once. No account or API token is used."""
    root = model_directory()
    langs = list(dict.fromkeys(_language(value) for value in languages))
    _download(root, "tokens.txt", TOKENS)
    for lang in langs:
        print("Preparing " + lang + " speech model…", flush=True)
        _download(root, lang + "/model.int8.onnx", MODELS[lang])


@lru_cache(maxsize=1)
def _recognizer(root: Path, lang: str):
    import sherpa_onnx

    model, tokens = root / lang / "model.int8.onnx", root / "tokens.txt"
    if not _valid_file(model, MODELS[lang]) or not _valid_file(tokens, TOKENS):
        raise RuntimeError("The local " + lang + " speech model is missing or incomplete.")
    return sherpa_onnx.OfflineRecognizer.from_nemo_ctc(
        model=str(model), tokens=str(tokens), num_threads=2, decoding_method="greedy_search",
    )


def transcribe_wav(data: bytes, lang: str) -> str:
    """Transcribe mono 16 kHz PCM WAV in memory. Silence yields an empty string."""
    lang = _language(lang)
    pcm = _read_pcm(data)
    pcm_samples = array("h")
    pcm_samples.frombytes(pcm)
    if sys.byteorder != "little":
        pcm_samples.byteswap()
    if len(pcm_samples) < SAMPLE_RATE // 5 or max(map(abs, pcm_samples)) < 33:
        return ""
    samples = [value / 32768 for value in pcm_samples]
    # Serialize CPU work and keep one language warm to bound server RAM on
    # shared/demo hardware. Each recording gets a fresh decoder stream.
    with _inference_lock:
        recognizer = _recognizer(model_directory(), lang)
        stream = recognizer.create_stream()
        stream.accept_waveform(SAMPLE_RATE, samples)
        recognizer.decode_stream(stream)
        return stream.result.text.strip()


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    cli = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    subcommands = cli.add_subparsers(dest="command", required=True)
    setup = subcommands.add_parser("prepare", help="download and verify model files")
    setup.add_argument("languages", nargs="+", choices=MODELS)
    decode = subcommands.add_parser("transcribe", help="transcribe a local 16 kHz mono PCM WAV")
    decode.add_argument("language", choices=MODELS)
    decode.add_argument("file", type=Path)
    args = cli.parse_args()
    if args.command == "prepare":
        prepare(args.languages)
    else:
        print(transcribe_wav(args.file.read_bytes(), args.language))
