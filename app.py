import os
import sys
from urllib.parse import quote

# Prevent Python and Flask's debug reloader from generating __pycache__ bytecode files
sys.dont_write_bytecode = True
os.environ.setdefault("PYTHONDONTWRITEBYTECODE", "1")

from flask import Flask, jsonify, render_template, request
import requests

app = Flask(__name__)

MYMEMORY_API_URL = "https://api.mymemory.translated.net/get"
MAX_CHARS = 500
REQUEST_TIMEOUT_SECONDS = 15

SUPPORTED_LANGUAGES = {
    "en": "English",
    "hi": "Hindi",
    "gu": "Gujarati",
    "mr": "Marathi",
    "fr": "French",
    "de": "German",
    "es": "Spanish",
    "ja": "Japanese",
}


@app.route("/")
def index():
    """Render the main Language Translation Tool page."""
    return render_template("index.html")


@app.post("/api/translate")
def translate():
    """Proxy translation requests to the MyMemory Translation API with validation."""
    payload = request.get_json(silent=True) or {}
    text = str(payload.get("text") or "").strip()
    source = str(payload.get("source") or "").strip()
    target = str(payload.get("target") or "").strip()

    if not text:
        return jsonify({"error": "Please enter some text to translate."}), 400

    if len(text) > MAX_CHARS:
        return (
            jsonify({"error": f"Please enter text within {MAX_CHARS} characters."}),
            400,
        )

    if source not in SUPPORTED_LANGUAGES or target not in SUPPORTED_LANGUAGES:
        return jsonify({"error": "Please select valid languages."}), 400

    if source == target:
        return jsonify({"error": "Please select two different languages."}), 400

    # Keep the pipe literal in langpair as expected by MyMemory API
    api_url = (
        f"{MYMEMORY_API_URL}?q={quote(text, safe='')}"
        f"&langpair={quote(source, safe='')}|{quote(target, safe='')}&mt=1"
    )

    try:
        response = requests.get(api_url, timeout=REQUEST_TIMEOUT_SECONDS)
    except requests.Timeout:
        return (
            jsonify(
                {"error": "The translation service timed out. Please try again."}
            ),
            504,
        )
    except requests.RequestException:
        return (
            jsonify(
                {
                    "error": (
                        "Network error. Could not reach the translation service. "
                        "Please check your internet connection."
                    )
                }
            ),
            502,
        )

    if not response.ok:
        return (
            jsonify(
                {
                    "error": (
                        f"Translation server error ({response.status_code}). "
                        "Please try again."
                    )
                }
            ),
            502,
        )

    try:
        data = response.json()
    except ValueError:
        return (
            jsonify(
                {
                    "error": (
                        "Received an invalid response from the translation service."
                    )
                }
            ),
            502,
        )

    if data.get("quotaFinished"):
        return (
            jsonify(
                {
                    "error": (
                        "Daily free translation quota reached. "
                        "Please try again later."
                    )
                }
            ),
            429,
        )

    try:
        api_status = int(data.get("responseStatus", 0))
    except (TypeError, ValueError):
        api_status = 0

    if api_status != 200:
        detail = data.get("responseDetails") or "Translation could not be completed."
        return jsonify({"error": detail}), 502

    return jsonify(data), 200


@app.errorhandler(404)
def not_found(_error):
    """Return JSON on API 404s and redirect page routes gracefully."""
    if request.path.startswith("/api/"):
        return jsonify({"error": "Requested API endpoint was not found."}), 404
    return render_template("index.html"), 404


@app.errorhandler(500)
def internal_error(_error):
    """Handle unexpected server errors cleanly."""
    if request.path.startswith("/api/"):
        return jsonify({"error": "An internal server error occurred."}), 500
    return "Internal Server Error", 500


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=True)
