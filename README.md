# VocalNote — Real-Time Speech to Text

A Flask web application for multilingual speech transcription, transcription history, and CRUD operations. Built as a starter implementation for the Procucev AI Tech Hiring Assignment.

## Features

- Browser microphone recording
- Short audio segments are sent to the backend while recording
- Open-source Faster-Whisper speech recognition with automatic language detection
- SQLite relational database
- Create, read, update, delete, and search saved transcriptions
- Responsive dashboard

## Tech stack

- Python + Flask
- Faster-Whisper (open-source Whisper implementation)
- SQLite
- HTML, CSS, JavaScript
- MediaRecorder browser API

## Requirements

- Python 3.10 or newer
- FFmpeg installed and available on PATH
- A modern browser (Chrome or Edge recommended)
- Internet connection on first run to download the selected Whisper model

### Install FFmpeg

Windows:

1. Install FFmpeg using a trusted Windows package manager or the official FFmpeg build instructions.
2. Add the folder containing `ffmpeg.exe` to your Windows PATH.
3. Open a new terminal and run `ffmpeg -version` to verify.

macOS: `brew install ffmpeg`

Ubuntu/Debian: `sudo apt update && sudo apt install ffmpeg`

## Run locally (Windows PowerShell)

```powershell
cd path\to\procucev_speech_to_text
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python app.py
```

Open http://127.0.0.1:5000

If PowerShell blocks activation, run:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\.venv\Scripts\Activate.ps1
```

## Run locally (macOS/Linux)

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python app.py
```

## Model configuration

The default model is `small` and runs on CPU using int8 quantization. The first transcription can take longer because the model is downloaded and loaded.

PowerShell:

```powershell
$env:WHISPER_MODEL="base"
python app.py
```

Linux/macOS:

```bash
WHISPER_MODEL=base python app.py
```

Available model sizes include `tiny`, `base`, `small`, `medium`, and `large-v3`. Larger models generally improve accuracy but need more RAM and processing time. Try `small` first, then evaluate Hindi-English mixed speech with real samples.

## How the live transcription works

The browser records audio in short segments (currently five seconds) and sends each segment to `/api/transcribe`. The backend transcribes each segment with Faster-Whisper and sends recognized text back to the page. This is near-real-time chunked transcription, not word-by-word streaming. A short delay is expected while each segment is uploaded and processed.

The model detects a language for each segment. Code-switching between Hindi and English within one short segment may not always be recognized perfectly. Test with different speakers and audio conditions.

## API routes

| Method | Route                      | Purpose                           |
| ------ | -------------------------- | --------------------------------- |
| GET    | `/`                        | Dashboard                         |
| GET    | `/api/health`              | Health check                      |
| POST   | `/api/transcribe`          | Transcribe uploaded audio segment |
| GET    | `/api/transcriptions`      | List saved records                |
| POST   | `/api/transcriptions`      | Create a saved record             |
| PUT    | `/api/transcriptions/<id>` | Update a saved record             |
| DELETE | `/api/transcriptions/<id>` | Delete a saved record             |

## Database

SQLite is a relational database. The app automatically creates `transcriptions.db` and the `transcriptions` table on first run. The database file is ignored by Git so personal recordings are not accidentally published.

## Before deployment

- Use a cloud host with enough memory/CPU for the selected Whisper model.
- Install FFmpeg in the deployment environment.
- Set `WHISPER_MODEL` according to available resources.
- Set `DATABASE_PATH` to a persistent disk path; otherwise records may be lost when an ephemeral instance restarts.
- Use HTTPS because browsers generally require a secure context for microphone access.
- For production, turn off Flask debug mode and configure logging, rate limits, authentication, and privacy/retention policies.
- SQLite is suitable for a small assignment/demo. PostgreSQL is a better choice for a multi-user production deployment.

## Important limitations

This is a working starter project, not a production-ready service. The browser uploads separate five-second recordings. This gives periodic transcript updates, but it is not continuous low-latency streaming. Recognition quality depends on the Whisper model, microphone, accent, noise, and language switching. Validate the assignment's Hindi-English requirement with test recordings before submission.

## Live Deployment

**Live Application:** https://ai-speech-to-text-l0vd.onrender.com

**GitHub Repository:** https://github.com/Akashr18075/ai-speech-to-text

### Cloud Deployment Details

- Hosting Platform: Render
- Framework: Flask
- Python Version: 3.11.9
- Speech Recognition: Faster-Whisper
- Cloud Model: Tiny
- Compute: Free instance (0.1 CPU, 512 MB RAM)
- Database: SQLite

### Deployment Testing

The deployed application was tested successfully for:

- English speech transcription
- Hindi-English mixed speech transcription
- Automatic language detection
- Transcription history
- Creating new transcriptions
- Editing existing transcriptions
- Deleting transcriptions

**Deployment Note:** The Render Free instance uses temporary filesystem storage. SQLite records may be lost when the service restarts or redeploys.
