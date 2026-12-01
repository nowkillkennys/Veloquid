# Synthetic PDF fixtures

`encrypted-statement.pdf` was generated locally from invented statement text with bundled PDF tooling, then password-encrypted. It contains no bank/customer data and exists solely to verify that both the application and isolated PDF worker reject encrypted files without saving financial changes.

Other PDF boundary fixtures (image-only, text, malformed, page/size limits) are generated in memory by `tests/pdf-boundaries.test.mjs`.
