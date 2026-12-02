# Money insights

Open **More → Money insights** in the selected Veloquid UI. The same flow supports desktop and phone. It loads only the signed-in owner's recorded accounts and activity. No account or transaction is changed by a scenario or AI suggestion.

## Repayment and savings scenarios

One card compares a fixed monthly payment with another£25 or£50. Compare cards uses a fixed total budget and entered payment floors, then compares highest-rate-first and smallest-balance-first. It releases unused payments as debts finish. Check those floors against lender requirements; the app does not know contractual minimum-payment formulas.

Choose credit cards/catalogue debts with an amount owed. A card in credit is not a debt. Loan/mortgage/overdraft repayment models are not included in this slice. Confirm either a single purchase rate or a reconciled split of purchases, cash, transfers and other balances for each selected debt. A mixed profile includes each standard annual interest rate, any promotional rate and last promotional day, and a checked equal-rate payment priority. Use your statement rates rather than an advertised representative APR. Explicit0% works; missing APR never becomes0%. Statement-derived APRs are editable suggestions, including source page/date when available. The user chooses the account and confirms the exact value before use. A changed account/rate/source invalidates confirmation. Confirmations last at most30minutes, are tied to the login session and current saved snapshot, and are not persisted as verified account terms.

The simple model uses APR/12 as a monthly estimate. The mixed/promotional model prorates annual interest by actual calendar days using365/366 days per year, including mid-month promotion expiry. It accrues without intra-month compounding and rounds per split at month end, before the payment. A promotion applies through its entered expiry date, then the confirmed standard rate applies. Standard rates otherwise stay unchanged. Within a card, payments go to the highest current rate, with user-confirmed order for equal rates. After each card’s entered floor, the portfolio avalanche allocates extra across the remaining highest-rate splits, reconsidering priority as each split clears. Instalment/PayDown exceptions, future fees, missed-payment penalties and grace periods remain outside the model; confirm the allocation assumption only when it fits your account. These are estimates, not statement reproductions, lender quotes or affordability assessments. A multi-debt plan may initially grow before an expensive balance finishes, so it is simulated through the supported horizon rather than rejected solely for first-month growth. Results stop after600months. Promotion results show the remaining projected balance at the end of the expiry month (or first projected month for an already expired offer), not a claim about a payment on the exact expiry day. Savings targets use the saved savings balance and contributions only: no interest/AER, withdrawals, fees or tax.

Recorded outgoing excludes transfers and report-excluded entries. Money in is labelled separately and may include refunds; it is not assumed to be salary. Planned outgoings are review candidates across all saved future dates, not proof that a subscription is unused or cancellable. Missing product APRs, rewards, fees or eligibility remain unknown. No model-memory product recommendations are included.

## Optional Gemini

The connection uses the AI SDK Google provider and `gemini-3.5-flash-lite`. Review the displayed summary and explicitly consent to that request. Only aggregate facts and checked scenario options go to Google: no account names/IDs, transaction descriptions, raw PDFs, account numbers, passwords or API keys. The model selects/ranks allowlisted options; final text, financial amounts and evidence references come from local checked templates. Arbitrary model prose and unsupported references are rejected. Suggestions now include promotion-expiry balances, extra-payment comparisons and a concrete10% spending-target scenario. A spending target is optional and does not assume essential costs can be cut. Gemini selects from up to8 checked options and returns at most5. This remains a suggestion selector, not an unrestricted financial chatbot.

Requests have no tools or automatic retries, a15-second abort signal,1000output tokens,8000UTF8 input bytes, at most5 suggestions,10 attempts per owner per UTCday, and one in-flight request per owner. Durable RLS-protected counters count failed requests too. A crashed request's lease expires after35seconds. Quotas do not guarantee a monetary budget. Google project access, billing and provider logging/retention remain separate settings. The app does not log prompts, responses or financial payloads; it cannot promise Google's zero retention.

No AI response or scenario body is kept in browser storage or database history. Results/confirmations are transient and clear on owner change/reload. On a provider failure, local calculations remain available. There is no automatic payment, account edit, transfer or cancellation.

## Local deployment

The base Compose deployment keeps AI disabled and has no external app network. Key setup and the synthetic check are documented in [gemini-connection.md](gemini-connection.md). Once explicitly authorised, enable the tested app image with:

```sh
cd /Users/daniel/veloquid
node scripts/ai-deployment.mjs enable
```

The operational script internally invokes the normal encrypted-backup process, applies only `migrations/013-ai-usage.sql`, then opts the app into `compose.ai.yml`. It does not read/print the key or normal private environment file, apply banking migrations011/012, change bank release gates or activate billing. Docker/backup processes internally read their required configuration. The app runs as the host key owner's UID/GID so the key retains mode0600 when mounted read-only; DB/extractor receive neither that mount nor AI egress. No ordinary user needs a Docker/admin credential in the browser.

Use `node scripts/ai-deployment.mjs disable` to remove the opt-in mount/network/configuration while retaining the private key and local financial features. Later deployments must include the opt-in override to keep AI enabled; a base-only deployment deliberately disables it. Encrypted backup recovery still requires existing data/backup key custody.

## Verification

New tests cover calculation arithmetic, source/session-bound APR confirmation, immutable snapshots, owner/origin checks, safe model output, request limits and RLS. Run `node scripts/verify.mjs` against generated disposable infrastructure; never test writes against the normal workspace. Browser journeys exercise desktop/phone confirmation, edits, scenarios, reload and unchanged account balances. All provider tests use fake responses unless a separately authorised synthetic live check is explicitly run.

## Recurring payment suggestions

Planner → Suggested now lists repeating payments detected locally in saved transactions (`ui/recurring.js`): same merchant and direction, at least two monthly (26–35-day gaps) or three weekly occurrences, amounts within ±25% of the median. Transfers, pot movements, report-excluded rows, bank references and merchants already in the planner are skipped. Review opens the normal prediction dialog prefilled with the expected next date and frequency; nothing is saved until confirmed. Nothing is sent to AI.

Regular incoming payments detected here that are not tagged Income show **Tag as Income**, which saves a merchant → Income rule and tags matching uncategorised entries. The dashboard shows a small read-only **Tidy up** card when there are uncategorised entries to sort or repeating payments to plan, linking to Sort uncategorised and Planner → Suggested.

Fortnightly patterns (13–15-day gaps) are detected too and prefilled as a weekly series with interval 2. An outgoing payment on the same day, account and amount as a pot withdrawal is shown as “Paid from your <pot> pot” on its transaction detail, and the pot's activity shows “Paid <payee>” for that withdrawal. These links are display-only and change no saved data.
