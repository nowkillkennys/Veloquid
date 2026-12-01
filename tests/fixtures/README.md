# Synthetic PDF fixtures

All fixtures contain invented test text and figures, generated locally. None is a bank/customer document.

- `encrypted-statement.pdf`: original encrypted rejection fixture; no test needs its password.
- `readable-statement.pdf`: a short text page.
- `scanned-statement.pdf`: image-only text and invented statement figures.
- `mixed-statement.pdf`: a text page followed by the scanned page.
- `protected-text.pdf`, `protected-scan.pdf`: AES-256 encrypted synthetic files. Their test-only password is `Synthetic-PDF-Unlock-2026!`.
- `ocr-ten-pages.pdf`, `ocr-eleven-pages.pdf`: OCR page-limit boundary fixtures.

Regenerate the newer fixtures using `tests/helpers/generate-ocr-fixtures.py` with Pillow, reportlab and pypdf. The generator uses macOS Helvetica or Linux DejaVu Sans. These are fixture-generation dependencies, not production application dependencies.

Other PDF boundary fixtures (blank image, malformed, upload/text-page limits) are generated in memory by `tests/pdf-boundaries.test.mjs`.
