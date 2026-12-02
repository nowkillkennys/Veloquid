# Merchant rules and Monzo pot labels

Open Tags → Automatic tagging rules, or use Always tag this merchant from a normal transaction detail. Preview the matching uncategorised count, choose an existing tag or enter a new tag name, then save. Select the existing-entry checkbox to backfill eligible saved records. Rules can be edited or removed; removing a rule retains previously assigned tags.

Rules are local and deterministic: case/Unicode/spacing/punctuation are normalised, with complete-word merchant phrase matching. A more specific phrase takes precedence. Regex/code is never accepted. Rules and custom tags are owner-encrypted in the existing tag_sets record with optimistic versions and idempotent receipts. The limit is50rules and25custom tags. Editing tags preserves rules; deleting a target tag removes its rule.

Future Monzo, statement and aggregator imports apply rules only to new uncategorised rows. Manual transaction creation is a manual decision and is not auto-retagged. Manually chosen tags, explicit manual Uncategorised, transfers and source-backed pot movements are protected. Backfills preserve descriptions, notes, amounts, dates, balances and report exclusions. Rule changes never send data to AI.

The user explicitly selected National Lottery → Gambling on2026-12-02. `node scripts/apply-national-lottery-rule.mjs --confirmed` is a separate operator action for that exact request, after an encrypted backup. It requires a single active local workspace, reuses an existing Gambling tag/rule, changes only eligible uncategorised matches, and outputs counts only. It is not a verification/test command and must never be run as part of the disposable suite.

## Pot display

Monzo documents GET /pots with current_account_id and returns each associated pot's ID, name and balance. A transaction description equal to a known pot ID, within that pot's correct provider current account, is displayed as To pot / From pot plus the pot name. Prefixes or partial name matches alone are insufficient; unknown IDs and wrong-parent references are left unchanged. The public API reference does not formally specify description-based transfer classification; this is a conservative exact-match interpretation of the observed payload, checked against independently discovered parent/pot data. No deposit/withdrawal endpoint is called.

Previously saved source-backed raw-ID transactions receive read-only display labels. Technical user_/acc_ account descriptions receive friendly Monzo account labels; custom names stay unchanged. The visible Pot transfer label is separate from the saved category used by budgets. New known pot movements default to report exclusion in combined review; existing explicit report decisions, notes and custom tags remain unchanged. Raw provider provenance stays encrypted for reconciliation/deduplication.

Reference: [Monzo Pots](https://docs.monzo.com/#pots).

## Existing pot movements and dashboard tags

Pot movements saved before report exclusion became the default stay included in spending reports until the user explicitly changes them. `node scripts/exclude-existing-pot-movements.mjs` prints the eligible count only; after an encrypted backup, `--confirmed` sets report exclusion on exactly those rows (exact pot-ID + parent-account match, not transfers, not balance-posting, currently included). Names, amounts, dates, tags, notes and balances are unchanged, and it outputs counts only. It is an operator action for the saved workspace and must never be run as part of the disposable suite.

Tags created after Dashboard Options were saved are now added to the dashboard selection automatically when the tag is created. Tags the user later unticks stay unticked. Tags created before this change (for example Gambling) need ticking once in Dashboard Options.
