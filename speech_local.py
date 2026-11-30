"""Offline English speech-to-text for short wage-ledger phrases.

The PocketSphinx wheel supplies the acoustic model. The grammar supports a
small employer vocabulary, whole-rupee amounts and common ledger questions.
A returned transcript is a draft for the worker to review.
"""

import io
import math
import wave


SAMPLE_RATE = 16_000
MAX_SECONDS = 20
MAX_WAV_BYTES = SAMPLE_RATE * 2 * MAX_SECONDS + 4096

_GRAMMAR = """
#JSGF V1.0;
grammar wage_ledger;
<employer> = ravi | ramesh | suresh | lakshmi | sita | priya;
<unit> = one | two | three | four | five | six | seven | eight | nine;
<teen> = ten | eleven | twelve | thirteen | fourteen | fifteen | sixteen | seventeen | eighteen | nineteen;
<ten> = twenty | thirty | forty | fifty | sixty | seventy | eighty | ninety;
<small> = <unit> | <teen> | <ten> [<unit>];
<hundreds> = <unit> hundred [[and] <small>];
<amount> = zero | <small> | <hundreds> | <unit> thousand [[and] (<small> | <hundreds>)];
<hours> = (<unit> | ten | eleven | twelve) (hour | hours);
<site> = (at | for) <employer> [site];
<when> = today | yesterday;
<earned> = [my] [daily] wage [was | is] | [i] earned;
<received> = [i] (received | got [paid]);
<shift> = [<when>] [i] worked (<hours> <site> | <site> [for] <hours>) [<when>] <earned> <amount> [rupees] [and] <received> <amount> [rupees];
<payment> = <employer> paid [me] [another] <amount> [rupees] [<when>];
<query> = how much does <employer> [still] owe [me] | how much (is [still] pending | am i [still] owed | did i earn | did i receive) [this month] | how many days did i work [this week | last week];
<action> = yes save it | repeat | cancel;
public <command> = <shift> | <payment> | <query> | <action>;
"""

_EXTRA_PRONUNCIATIONS = {
    "lakshmi": "L AH K SH M IY",
    "priya": "P R IY AH",
    "sita": "S IY T AH",
    "ramesh(2)": "R AH M EY SH",
}

_NUMBER_WORDS = frozenset("""
    zero one two three four five six seven eight nine ten eleven twelve thirteen
    fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty
    fifty sixty seventy eighty ninety hundred thousand
""".split())


def _recognize(decoder, pcm):
    decoder.start_utt()
    decoder.process_raw(pcm, False, True)
    decoder.end_utt()
    return decoder.hyp()


def _read_pcm(data: bytes) -> bytes:
    if not data or len(data) > MAX_WAV_BYTES:
        raise ValueError("Send a WAV recording of up to 20 seconds.")
    try:
        with wave.open(io.BytesIO(data)) as audio:
            if (
                audio.getnchannels() != 1
                or audio.getsampwidth() != 2
                or audio.getframerate() != SAMPLE_RATE
                or audio.getcomptype() != "NONE"
            ):
                raise ValueError("Use a mono 16 kHz, 16-bit PCM WAV recording.")
            frames = audio.getnframes()
            if not 1 <= frames <= SAMPLE_RATE * MAX_SECONDS:
                raise ValueError("Send a WAV recording of up to 20 seconds.")
            pcm = audio.readframes(frames)
    except (wave.Error, EOFError) as exc:
        raise ValueError("The recording is not a readable PCM WAV file.") from exc
    if len(pcm) != frames * 2:
        raise ValueError("The WAV recording is incomplete.")
    return pcm


def transcribe_wav(data: bytes) -> str:
    """Decode in memory. Return an empty string on unclear speech or silence.

    Unsupported or malformed audio raises ValueError. A fresh decoder keeps
    simultaneous requests and their acoustic adaptation isolated.
    """
    pcm = _read_pcm(data)
    if len(pcm) < SAMPLE_RATE // 2:
        return ""

    from pocketsphinx import Decoder

    decoder = Decoder(samprate=SAMPLE_RATE, loglevel="FATAL")
    dictation_search = decoder.current_search()
    for word, phones in _EXTRA_PRONUNCIATIONS.items():
        if not decoder.lookup_word(word):
            decoder.add_word(word, phones, False)
    decoder.add_jsgf_string("ledger", _GRAMMAR)
    decoder.activate_search("ledger")
    hypothesis = _recognize(decoder, pcm)
    if hypothesis is None or not hypothesis.hypstr:
        return ""
    words = [seg for seg in decoder.seg() if not seg.word.startswith(("<", "["))]
    if not words:
        return ""

    # A closed grammar can force unrelated sounds into a valid phrase. Compare
    # acoustic cost per second of speech, excluding leading/trailing silence,
    # and reject a phrase containing a particularly uncertain word.
    spoken_seconds = sum(w.end_frame - w.start_frame + 1 for w in words) / 100
    cost = -math.log(max(hypothesis.best_score, 1e-100)) / spoken_seconds
    if cost > 0.50 or min(w.prob for w in words) < 0.45:
        return ""
    transcript = hypothesis.hypstr
    numbers = [word for word in transcript.split() if word in _NUMBER_WORDS]
    if numbers or transcript == "yes save it":
        # A second pass uses the general English model, which can choose words
        # outside the grammar. Reject unsupported financial numbers and
        # spurious confirmations instead of suggesting an invented amount.
        decoder.activate_search(dictation_search)
        free = _recognize(decoder, pcm)
        if not free or (transcript == "yes save it" and free.hypstr != transcript):
            return ""
        heard = iter(free.hypstr.split())
        if not all(any(word == expected for word in heard) for expected in numbers):
            return ""
    return transcript
