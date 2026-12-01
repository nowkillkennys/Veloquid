# Local statement imports

Open **Transactions → Import statement**. Existing accounts must be created before saving reviewed figures or transaction history.

- For a protected PDF, enter its password before choosing the file. The field clears when uploading; an incorrect or missing password produces a retry message.
- Image-only pages are read with local English OCR. If a page has selectable headings but scanned figures, select **Use OCR for all pages** and choose the file again.
- Compare the extracted text and suggested figures with the original. OCR-derived suggestions show their source page and **Needs review**; they do not fill balance/date fields automatically. Enter corrected figures and confirm the separate OCR verification checkbox before saving.
- Saving a reviewed statement records history by default. Rebasing the current balance is a separate explicit option. OCR does not post transactions or calculate payments.
- Transaction tables still require reviewed CSV rows. PDF text or OCR output is not automatically converted into saved transactions.

Limits: 5 MiB per PDF, 50 pages for text extraction, at most 10 OCR pages, English OCR, 2 MiB extracted text, 60-second worker deadline. Very poor scans may remain unreadable. Split larger scanned documents or enter the figures manually.

The isolated worker uses qpdf to unlock a temporary copy and Poppler/Tesseract to read it. Passwords travel in the upload body and a subprocess stdin pipe, never command arguments or environment variables. Source PDFs, unlocked copies and rendered pages use private temporary storage and are removed after success or failure. Passwords, PDFs and extracted text are not saved to the financial database; only explicitly reviewed records are saved. No document is sent to a bank or AI service.

AI correction suggestions remain unconfigured. The review/provenance interface can display suggestions later, but enabling an external model still requires a suitable provider setup and explicit permission. No API key, paid service or external document transfer was added.

Implementation references: [qpdf password input](https://qpdf.readthedocs.io/en/stable/cli.html#option-password-file), [Tesseract command-line usage](https://tesseract-ocr.github.io/tessdoc/Command-Line-Usage.html).
