# Private AI Studio connection test

This is a one-shot developer connection check, not the completed in-app assistant. It uses the AI SDK Google provider and a fixed fictional subscription example. It cannot access the database, PDFs, saved transactions, banking credentials or normal Compose configuration.

## Save the key locally

In your own Terminal, run:

```sh
cd /Users/daniel/veloquid
node scripts/gemini-connection.mjs setup
```

Paste the AI Studio key at the hidden prompt and press Enter. The script creates `.local/gemini.key` with mode0600 in a private directory. It never prints the key, accepts keys in command arguments or overwrites an existing key. `.local` is ignored by Git. Do not paste the key in chat, screenshots or browser developer tools. Configuration alone does not make any API request.

Keys are treated as opaque credentials: dotted authorization-key formats are accepted, including keys longer than legacy API keys. Local checks reject whitespace, control characters and values over4096 ASCII bytes; Google determines whether the credential is valid.

## Run the authorised synthetic test

```sh
node scripts/gemini-connection.mjs check --consent-synthetic
```

An existing private key file can be selected with `--key-file /absolute/private/path`. The script internally reads it; it does not print its contents. The file must belong to the current user, have no group/other permissions and be a regular file without links.

Exactly one bounded SDK request is made to Google's Gemini API using `gemini-3.5-flash-lite`. The request contains only a fixed fictional £12 monthly subscription. It has no tools, no automatic retries, a15-second abort signal and a256 output-token cap. Google may apply its own quota/billing/retention rules; the token cap is not a billing guarantee. This does not activate billing, alter provider settings or enable AI in the running app.

The model selects an allowlisted review action and evidence ID. Local code validates both and supplies the £144 annual arithmetic and wording. An invalid or unsupported answer fails closed. Successful connection is not evidence that arbitrary financial recommendations are correct.

Provider errors are summarised without raw request bodies, headers or diagnostics. If the model is not available to the project, the test fails; it does not automatically switch models or retry. Missing-key, permissions and quota errors do not lead to another provider call.

## Verification

`node --test tests/gemini-connection.test.mjs` uses temporary fake keys and injected provider responses. It never reads the user's real key or contacts Google. The normal application/extractor deployment retains its existing network isolation. In-app scenarios, consent UI, durable daily limits and financial evidence integration remain implementation tasks in the financial-assistant plan.

`python3 tests/helpers/gemini-prompt-pty.py` runs a host Terminal regression with a long dotted synthetic key. It verifies that an immediate paste is hidden and saved exactly; all files are temporary. The prompt appears only after raw input and its handler are ready.

Official references: [AI SDK Google provider](https://ai-sdk.dev/providers/ai-sdk-providers/google), [Gemini key management](https://aistudio.google.com/docs/api-key), [Gemini terms](https://aistudio.google.com/docs/terms).
