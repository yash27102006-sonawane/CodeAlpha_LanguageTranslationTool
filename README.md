# Language Translation Tool (CodeAlpha AI Internship - Task 1)

A real-time multi-language translation web application built with **Python Flask**, **HTML**, **CSS**, and **JavaScript**, powered by the **MyMemory Translation API**.

## Features

- **8 Supported Languages**: English (`en`), Hindi (`hi`), Gujarati (`gu`), Marathi (`mr`), French (`fr`), German (`de`), Spanish (`es`), and Japanese (`ja`)
- **Protected Names & Terms**: Preserves personal names (such as `Yash`, `Rahul`, `Patil`, and unlisted names) and custom proper nouns using unique temporary placeholders so the API cannot alter them
- **Smart Match Selection**: Filters out empty, placeholder, untranslated, or corrupted translation-memory matches and prioritizes machine-translation (`MT!`) and exact-segment matches
- **Full Controls**: Translate (`Ctrl` + `Enter` / `Cmd` + `Enter`), Swap languages & text, Copy translated output, Clear all text, live 500-character counter, loading indicator, and error handling
- **Responsive Design**: Clean blue-and-white card UI adapted for desktop and mobile viewports

## Project Structure

```text
CodeAlpha_LanguageTranslationTool/
├── app.py
├── requirements.txt
├── README.md
├── .gitignore
├── templates/
│   └── index.html
└── static/
    ├── style.css
    └── app.js
```

## Run in Antigravity Terminal

1. Open a terminal in Antigravity (`Ctrl + ~` or **Terminal → New Terminal**).
2. Install dependencies:
   ```powershell
   py -m pip install -r requirements.txt
   ```
3. Start the Flask application:
   ```powershell
   py app.py
   ```
4. Open the app in your browser:
   http://127.0.0.1:5000
