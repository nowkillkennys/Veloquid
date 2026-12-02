# Mixed rates, promotions and institution choices

The user requested removal of the simple-rate-only limitation, missing Capital One/Aqua choices, further AI recommendations, a separate personal Monzo API route, and clearer handling of account types/current accounts/pots/savings. This extends the already approved insights architecture and selected UI; it introduces no new financial storage or autonomous tools.

## Implemented model

Each card may use the existing simple-rate estimate or up to six confirmed split balances. Each split has a category, amount, standard annual interest rate and unique equal-rate payment priority. An optional promotion requires both its rate (explicit0% is valid) and a real inclusive expiry date. Split totals must exactly match the saved amount owed. A mixed profile requires explicit allocation confirmation, a source, ownership/current-version checks, and a signature binding the entire nested profile, session and snapshot. Edits invalidate that signature. Missing rates are never substituted with0%.

Mixed interest uses calendar days with365/366 day denominators, including mid-month reversion, without intra-month compounding; penny rounding and payments occur at month end. Simple cards retain the prior monthly APR/12 convention. The result discloses both. Payment floors are applied first within each card by current rate and checked tie order. Extra avalanche payments follow the highest remaining split across all cards; paying off one split causes the next higher-rate split elsewhere to take priority. Snowball orders cards by remaining total, preserving the within-card allocation rule. The existing600-month horizon remains.

Promotion observations are explicitly balances at the end of the projected expiry month, or the first projected month if already expired. They are not assertions of a payment on the exact expiry day. No future fees, rate changes beyond entered expiries, grace periods, missed-payment penalties, instalment/PayDown exceptions or lender-exact statement reproduction are inferred. UI assumptions require users to check that this model fits their agreement. Results remain read-only/transient.

Gemini selects only checked options. Added options describe remaining promotional balances, standard follow-on rates, extra-payment comparisons and an optional10% spending target. Past promotions are described as already ended. Raw documents, source text, names, account IDs and passwords remain outside the Google payload. Request size, time/token limits, per-request consent, daily quota and safe failure behaviour are unchanged.

## Account choices

Capital One and Aqua (NewDay) are searchable card institutions with locally authored generic icons. Normal Monzo and Monzo direct API have different keys/routes. The latter is honest setup only, not an OAuth connection or importer. Known institutions choose method first; manual card entry defaults to Credit card. Bank manual entry then selects the product, with Monzo current default and pot/savings guidance. Connected discovery must use actual returned metadata. Manual pots are separate savings records, not a newly implemented parent-account hierarchy.

Monzo developer credentials and OAuth registration are not configured. Capital One/NewDay direct Open Banking requirements and aggregator coverage are separate from catalogue presence; no live bank request or release-gate change is authorised by displaying an institution. See docs/institution-choices.md for checked official sources.

## Evidence

The full isolated suite passed245tests before one additional wording regression; the focused AI suite passed5/5 after that correction. Browser journeys cover both views, provider/type flow, Monzo setup gating, mixed0% promotions, reversion, invalidation and reconciliation, plus116 route/view checks. Existing entry/detail/import journeys pass. Independent review findings were reproduced and corrected. The production image builds/typechecks. Detailed operational results are in docs/verification-results.md.
