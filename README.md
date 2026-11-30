# ShramVaani AI

A voice-first work and wage ledger for India's informal workers. A worker records a shift, hears the amounts read back, confirms the entry, and later reconciles a payment against the same shift. Money is calculated in integer paise. The main screen and core workflow require no accounts or API keys.

## Start the app

```sh
git clone https://github.com/Dineshjnld/shramvaani.git
cd shramvaani
docker compose up --build
```

Open **http://localhost:3000**. A later `docker compose up` starts the same app. No `.env` file is needed. The first build downloads packages, then the local English recognizer runs on CPU without an external speech service. Docker's named volume preserves encrypted backups across restarts.

For local Python 3.12 development, create a virtual environment, install `pip install -r requirements.txt` and run `python -m uvicorn server:app --port 3000`.

## Try the core workflow

1. The fictional sample ledger opens with six shifts, ₹4,200 earned, ₹2,400 received and ₹1,800 outstanding. A personal ledger starts empty.
2. Choose **Type a note → Try recorded speech → Work example**. The app plays actual audio and transcribes it on the host. The recognizer hears eight hours for Ravi, ₹700 earned and ₹400 received. Review the figures and choose **Confirm & save**.
3. Choose **Payment example** and confirm the additional ₹200. **Balance example** asks how much Ravi owes. The answer is ₹100.
4. Open **Reports**, select individual shifts, and download the work history as CSV. A WhatsApp share always opens a preview and leaves the recipient choice to the worker.
5. For a personal ledger, use **Sample ledger → Create personal ledger**. Keep the recovery code privately. **Lock ledger** removes the unlocked key from the browser. A private browser window or clearing storage can erase device-only records.

## Voice and language support

Select తెలుగు, हिन्दी, தமிழ், ಕನ್ನಡ or English. All five have localized wage prompts, corrections and confirmation dialogues. The key-free parser recognizes common work, payment and balance phrases; asks for missing fields and accepts zero received. Select an individual shift when one employer has multiple open balances. The optional guided form supports location, due date and overtime.

Use **Speak now** for browser speech recognition. Browser engine support, network needs and available speaking voices vary by device. Microphone capture requires HTTPS or localhost. Wispr Flow and OS dictation can enter a note into the same field. The **Voice & privacy** panel also offers local English microphone recognition on the Docker host. Its constrained grammar covers six common names, whole-rupee amounts up to 9,999 and common shift/payment/balance commands. Replay examples are synthetic voices passed through the same audio endpoint as microphone input. The app does not retain raw audio.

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

`.env.example` contains empty or placeholder configuration. Never add real keys or recovery codes to the repository.

## Verification

```sh
node --test tests/*.test.mjs
python tests/smoke.py http://localhost:3000
```

Run the smoke check on a disposable instance. It creates a synthetic encrypted-envelope test vault, checks real audio decoding, and verifies authentication and duplicate/conflict behavior. The **Judge startup** workflow runs the same checks against a clean Docker Compose build with no secrets.

## Submission

- [Pitch deck (text PDF)](submission/ShramVaani-Idea-Deck.pdf)
- The proposed Andhra Pradesh and Telangana pilot and accuracy targets are plans for evaluation. They are not field results.

## Assets

English demo audio was synthesized with Piper's CMU ARCTIC KSP speaker. Only generated recordings are distributed. [Piper model card](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/arctic/medium/MODEL_CARD). PocketSphinx includes a redistributable English acoustic model in the installed wheel. DM Sans and DM Serif Text use the SIL Open Font License; the Lucide icon font uses the Lucide license. License texts are in `web/assets`. The worker illustration was created for this prototype.
