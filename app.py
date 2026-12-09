import os
import sqlite3
import tempfile
from datetime import datetime, timezone

from flask import Flask, jsonify, render_template, request
from faster_whisper import WhisperModel

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 25 * 1024 * 1024

DATABASE = os.environ.get("DATABASE_PATH", "transcriptions.db")
MODEL_SIZE = os.environ.get("WHISPER_MODEL", "small")
COMPUTE_TYPE = os.environ.get("WHISPER_COMPUTE_TYPE", "int8")

_whisper_model = None


def get_model():
    """Load the model only when the first audio chunk arrives."""
    global _whisper_model
    if _whisper_model is None:
        _whisper_model = WhisperModel(
            MODEL_SIZE,
            device="cpu",
            compute_type=COMPUTE_TYPE
        )
    return _whisper_model


def get_db():
    conn = sqlite3.connect(DATABASE)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    with get_db() as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS transcriptions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL DEFAULT 'Untitled transcription',
                content TEXT NOT NULL,
                language TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        """)


@app.route("/")
def index():
    return render_template("index.html")


@app.get("/api/health")
def health():
    return jsonify({"status": "ok", "speech_model": MODEL_SIZE})


@app.post("/api/transcribe")
def transcribe_chunk():
    """Transcribe one short audio segment. The browser sends segments sequentially."""
    if "audio" not in request.files:
        return jsonify({"error": "No audio file was provided."}), 400

    audio = request.files["audio"]
    if not audio.filename:
        return jsonify({"error": "The audio file is empty."}), 400

    suffix = os.path.splitext(audio.filename)[1] or ".webm"
    temp_path = None

    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as temp:
            audio.save(temp)
            temp_path = temp.name

        model = get_model()
        segments, info = model.transcribe(
            temp_path,
            beam_size=1,
            vad_filter=True,
            language=None
        )
        text = " ".join(segment.text.strip() for segment in segments).strip()

        return jsonify({
            "text": text,
            "language": info.language,
            "language_probability": round(float(info.language_probability), 3)
        })
    except Exception as exc:
        app.logger.exception("Transcription failed")
        return jsonify({
            "error": "Could not transcribe this audio segment. Check that FFmpeg is installed and try again.",
            "detail": str(exc)
        }), 500
    finally:
        if temp_path and os.path.exists(temp_path):
            os.remove(temp_path)


@app.get("/api/transcriptions")
def list_transcriptions():
    with get_db() as conn:
        rows = conn.execute(
            "SELECT * FROM transcriptions ORDER BY id DESC"
        ).fetchall()
    return jsonify([dict(row) for row in rows])


@app.post("/api/transcriptions")
def create_transcription():
    data = request.get_json(silent=True) or {}
    content = (data.get("content") or "").strip()
    title = (data.get("title") or "Untitled transcription").strip()
    language = (data.get("language") or "auto").strip()

    if not content:
        return jsonify({"error": "Transcription text cannot be empty."}), 400

    now = datetime.now(timezone.utc).isoformat()
    with get_db() as conn:
        cursor = conn.execute(
            """INSERT INTO transcriptions
               (title, content, language, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?)""",
            (title or "Untitled transcription", content, language, now, now)
        )
        row = conn.execute(
            "SELECT * FROM transcriptions WHERE id = ?", (cursor.lastrowid,)
        ).fetchone()
    return jsonify(dict(row)), 201


@app.put("/api/transcriptions/<int:transcription_id>")
def update_transcription(transcription_id):
    data = request.get_json(silent=True) or {}
    title = (data.get("title") or "Untitled transcription").strip()
    content = (data.get("content") or "").strip()

    if not content:
        return jsonify({"error": "Transcription text cannot be empty."}), 400

    now = datetime.now(timezone.utc).isoformat()
    with get_db() as conn:
        cursor = conn.execute(
            """UPDATE transcriptions
               SET title = ?, content = ?, updated_at = ?
               WHERE id = ?""",
            (title or "Untitled transcription", content, now, transcription_id)
        )
        if cursor.rowcount == 0:
            return jsonify({"error": "Transcription not found."}), 404
        row = conn.execute(
            "SELECT * FROM transcriptions WHERE id = ?", (transcription_id,)
        ).fetchone()
    return jsonify(dict(row))


@app.delete("/api/transcriptions/<int:transcription_id>")
def delete_transcription(transcription_id):
    with get_db() as conn:
        cursor = conn.execute(
            "DELETE FROM transcriptions WHERE id = ?", (transcription_id,)
        )
        if cursor.rowcount == 0:
            return jsonify({"error": "Transcription not found."}), 404
    return jsonify({"message": "Transcription deleted."})


@app.errorhandler(413)
def file_too_large(_error):
    return jsonify({"error": "Audio upload is too large. Keep recordings short."}), 413


init_db()

if __name__ == "__main__":
    app.run(debug=True, host="127.0.0.1", port=5000)
