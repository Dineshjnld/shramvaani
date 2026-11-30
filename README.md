# ShramVaani AI

A voice-first work and wage ledger for India's informal workers. A worker records a shift, hears the amounts read back, confirms the entry, and later reconciles a payment against the same shift. Money is calculated in integer paise. The main screen and core workflow require no accounts or API keys.

## Start the app

```sh
git clone https://github.com/Dineshjnld/shramvaani.git
cd shramvaani
docker compose up --build
```

Open **http://localhost:3000**. Running `docker compose up` from a fresh checkout builds the image automatically. No `.env` file is needed. The first build downloads packages, a checksum-verified **198 MB Telugu recognizer** and a **64 MB Telugu voice**. Both then run on CPU without an external speech service. Docker's named volume preserves encrypted backups across restarts.

For local Python 3.12 development, create a virtual environment, run `pip install -r requirements.txt`, `python regional_asr.py prepare te` and `python voice_output.py prepare`, then `python -m uvicorn server:app --port 3000`. The main screen works before the optional model downloads finish.

## Hear the Telugu workflow

Choose **▶ తెలుగు demo** on the dashboard. The example worker says “నేను ఈ రోజు రవి దగ్గర ఎనిమిది గంటలు పని చేశాను. కూలీ ఏడు వందల రూపాయలు. నాలుగు వందల రూపాయలు అందాయి.” The actual WAV goes to the same local recognition endpoint as microphone input. AI4Bharat IndicConformer returns native Telugu text. The ledger extracts Ravi, eight hours, ₹700 agreed and ₹400 received. A native Piper voice reads the computed confirmation aloud before anything is saved.

Choose **నిర్ధారించి సేవ్ చేయండి** to save. In the notebook’s recorded speech section, play the payment sample and confirm the additional ₹200. The balance question returns **₹100**. The original transcript remains visible during review. Every spoken reply is generated from the current ledger or draft.

## Try the core workflow

1. The fictional sample ledger opens with six shifts, ₹4,200 earned, ₹2,400 received and ₹1,800 outstanding. A personal ledger starts empty.
2. Choose **Type a note → Try recorded speech → Work example**. The app plays actual audio and transcribes it on the host. The recognizer hears eight hours for Ravi, ₹700 earned and ₹400 received. Review the figures and choose **Confirm & save**.
3. Choose **Payment example** and confirm the additional ₹200. **Balance example** asks how much Ravi owes. The answer is ₹100.
4. Open **Reports**, select individual shifts, and download the work history as CSV. A WhatsApp share always opens a preview and leaves the recipient choice to the worker.
5. For a personal ledger, use **Sample ledger → Create personal ledger**. Keep the recovery code privately. **Lock ledger** removes the unlocked key from the browser. A private browser window or clearing storage can erase device-only records.

## Voice and language support

Select తెలుగు, हिन्दी, தமிழ், ಕನ್ನಡ or English. All five have localized wage prompts, corrections and confirmation dialogues. The key-free parser recognizes common work, payment and balance phrases; asks for missing fields and accepts zero received. Select an individual shift when one employer has multiple open balances. The optional guided form supports location, due date and overtime.

**Speak now** uses a locally installed IndicConformer for an enabled regional language and otherwise offers the browser recognizer. The default Docker language pack is Telugu. To also run Hindi, Tamil and Kannada fully on the host, set `REGIONAL_LANGUAGES="te hi ta kn"` in `.env` and rebuild. Each extra model is about 198 MB. Browser or OS dictation is available without those downloads. Recognition availability varies by device. Microphone capture requires HTTPS or localhost. A device without a microphone can play the actual Telugu and English sample recordings.

Telugu readback uses the **Padmavathi** neural voice. The Docker image also includes eSpeak NG for other regional replies. Personal ledgers require a separate opt-in before sending review text to the app host for readback. Wispr Flow dictation works in the note field. Local English recognition uses PocketSphinx with six common employer names, whole-rupee amounts up to 9,999 and common ledger commands.

The prototype keeps each utterance under 20 seconds. Its speaker examples are synthetic. Live recognition across worksite noise, dialects and individual speakers remains a field-test question. The worker can correct the proposed amounts before saving.

An optional OpenAI-compatible service can interpret more complex notes. Enable it on the server, then opt in per browser session under **Voice & privacy**. With no provider or during an outage, the built-in parser, review screen and ledger remain usable.

## Offline use, privacy and corrections

The installable PWA caches the application after its first visit. Confirmed personal records and draft fields are stored with AES-256-GCM in IndexedDB. The browser derives separate encryption and backup-authentication keys from a randomly generated recovery code. With explicit backup consent, the app relays encrypted events to the same-origin FastAPI service and catches up on reconnection. SQLite stores ciphertext and hashed bearer verifiers. The recovery code is needed on another device. Protect the code as you would a password. Someone with access to an unlocked browser profile can open its ledger.

No audio or transcript is stored by the server for speech processing. Optional AI interpretation sends only the submitted note, language and date to the configured provider. Browser speech or dictation services have their own processing terms. Use HTTPS for any non-local deployment. Device-only mode and the sample ledger do not upload ledger records.

Corrections preserve an audit trail. Later receipts are independent events. Duplicate IDs are idempotent. Conflicting offline corrections and amounts exceeding the agreed wage are flagged for review. Reminders are shown in the app; only an explicitly entered, elapsed due date makes a shift overdue. All work records are worker-reported.

## Configuration

| Variable | Default | Use |
| --- | --- | --- |
| OPENAI_API_KEY | empty | Optional online interpretation |
| OPENAI_MODEL | gpt-4o-mini | Compatible chat-completions model |
| OPENAI_BASE_URL | https://api.openai.com/v1 | Optional server-side provider |
| SHRAMVAANI_DATA_DIR | /data in Docker | Directory holding the encrypted SQLite relay |
| REGIONAL_LANGUAGES | te | Build-time list of local IndicConformer languages from te, hi, ta and kn |
| SHRAMVAANI_MODEL_DIR | /opt/shramvaani/models in Docker | Cached ASR and readback models |

`.env.example` contains empty or placeholder configuration. Never add real keys or recovery codes to the repository.

## Verification

```sh
node --test tests/*.test.mjs
python tests/smoke.py http://localhost:3000
python tests/regional.py http://localhost:3000
```

Run the smoke check on a disposable instance. It creates a synthetic encrypted-envelope test vault, checks actual English and Telugu audio, and verifies authentication and duplicate/conflict behavior. The **Judge startup** workflow also checks the employer matches across the two Telugu recordings and generates a new Telugu rupee-and-paise readback. The **Record Telugu walkthrough** workflow records a separate real browser session.

## Submission

- [Download the product walkthrough (MP4, under three minutes)](submission/shramvaani-demo.mp4)
- [Pitch deck (text PDF)](submission/ShramVaani-Idea-Deck.pdf)
- The proposed Andhra Pradesh and Telangana pilot and accuracy targets are plans for evaluation. They are not field results.

## Assets

The CPU speech recognizer uses AI4Bharat's MIT-licensed IndicConformer via a pinned sherpa-onnx-compatible CTC conversion. Model downloads are verified by SHA-256. [AI4Bharat model](https://huggingface.co/ai4bharat/indicconformer_stt_te_hybrid_ctc_rnnt_large) · [Quantized conversion](https://huggingface.co/parismitaglobalsolutions/indicconformer-sherpa-onnx).

Telugu example audio was generated with PravalX's Padmavathi voice, trained using AI4Bharat IndicVoices-R under CC BY 4.0. The prototype uses Piper to synthesize new confirmations. English audio uses the CMU ARCTIC KSP voice. Only generated recordings are stored in Git. [Padmavathi voice card](https://huggingface.co/rhasspy/piper-voices/blob/03b8afc6a42ab34599a268d00c874e0024f4345c/te/te_IN/padmavathi/medium/MODEL_CARD) · [English voice card](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/arctic/medium/MODEL_CARD).

PocketSphinx includes its English acoustic model in its runtime wheel. DM Sans and DM Serif Text use the SIL Open Font License. The Lucide icon font uses the Lucide license. License texts are in `web/assets`. The worker illustration was created for this prototype.
