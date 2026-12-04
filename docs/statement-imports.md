# Local statement imports

Open **Transactions → Import statement**. Existing accounts must be created before saving reviewed figures or transaction history.

- For a protected PDF, enter its password before choosing the file. The field clears when uploading; an incorrect or missing password produces a retry message.
- Image-only pages are read with local English OCR. If a page has selectable headings but scanned figures, select **Use OCR for all pages** and choose the file again.
- Compare the extracted text and suggested figures with the original. OCR-derived suggestions show their source page and **Needs review**; they do not fill balance/date fields automatically. Enter corrected figures and confirm the separate OCR verification checkbox before saving.
- Saving a reviewed statement records history by default. Rebasing the current balance is a separate explicit option. OCR does not post transactions or calculate payments.
- Transaction tables still require reviewed CSV rows. PDF text or OCR output is not automatically converted into saved transactions.

Limits: 5 MiB per PDF, 50 pages for text extraction, at most 10 OCR pages, English OCR, 2 MiB extracted text, 60-second worker deadline. Very poor scans may remain unreadable. Split larger scanned documents or enter the figures manually.

The isolated worker uses qpdf to unlock a temporary copy and Poppler/Tesseract to read it. Passwords travel in the upload body and a subprocess stdin pipe, never command arguments or environment variables. Source PDFs, unlocked copies and rendered pages use private temporary storage and are removed after success or failure. Passwords, PDFs and extracted text are not saved to the financial database; only explicitly reviewed records are saved. No document is sent to a bank.

## AI statement reading (stage 5b)

When automatic AI is allowed (`requireAi` rules from `docs/financial-assistant.md`: server connection enabled and the Settings off switch not off), `POST /api/statements/extract` also asks Gemini to read the statement after the local extractor has finished, and returns the result as `ai` beside the unchanged local result. The extractor container is not given AI, network access, keys or the database; the app server makes the call (`lib/server/ai/statement.ts`).

- **Unprotected PDF:** the PDF bytes (up to 5 MiB) are sent inline as `application/pdf`; the local text is not repeated.
- **Password-protected or encrypted PDF** (a password was supplied, or the file has an `/Encr…` entry, including `#`-escaped names): the PDF and the password are never sent; only the text the local extractor produced (capped at 100,000 bytes) is sent.
- Limits: one request, 25 s (extractor 70 s + AI stays under the ~100 s origin limit), no retries or tools, output validated against a strict schema, shares the 10-per-day AI allowance. Bytes live in memory for the request only; nothing AI-produced is stored, and the recent-requests list records only the time, `statement` and ok/failed.
- **Review gates:** the suggestions (closing date/balance/limit/minimum payment/due date, up to 200 transaction rows, rates and fees) are labelled "AI suggestion — check against your statement". "Use these figures" only fills the existing reviewed-balance form; "Put these rows in the CSV draft" only fills the existing textarea (you still preview, select and confirm; duplicate blocking is unchanged); the purchase APR is offered to Money insights through the existing unconfirmed hook; "Apply to account rates" opens the rates sheet pre-filled and saves only if you press Save rates. The confirmation tick boxes and the OCR confirmation are unchanged. If AI is off (the `ai` field is then omitted and the response is unchanged), unavailable or fails (including the gate lookup), the statement flow is exactly the local one.

Implementation references: [qpdf password input](https://qpdf.readthedocs.io/en/stable/cli.html#option-password-file), [Tesseract command-line usage](https://tesseract-ocr.github.io/tessdoc/Command-Line-Usage.html).
