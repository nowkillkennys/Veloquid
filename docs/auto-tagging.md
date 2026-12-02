# Merchant rules and Monzo pot labels

Open Tags → Automatic tagging rules, or use Always tag this merchant from a normal transaction detail. Preview the matching uncategorised count, choose an existing tag or enter a new tag name, then save. Select the existing-entry checkbox to backfill eligible saved records. Rules can be edited or removed; removing a rule retains previously assigned tags.

Rules are local and deterministic: case/Unicode/spacing/punctuation are normalised, with complete-word merchant phrase matching. A more specific phrase takes precedence. Regex/code is never accepted. Rules and custom tags are owner-encrypted in the existing tag_sets record with optimistic versions and idempotent receipts. The limit is 150 rules and 25 custom tags. Editing tags preserves rules; deleting a target tag removes its rule.

Future Monzo, statement and aggregator imports apply rules only to new uncategorised rows. Manual transaction creation is a manual decision and is not auto-retagged. Manually chosen tags, explicit manual Uncategorised, transfers and source-backed pot movements are protected. Backfills preserve descriptions, notes, amounts, dates, balances and report exclusions. Rule changes never send data to AI.

The user explicitly selected National Lottery → Gambling on2026-12-02. `node scripts/apply-national-lottery-rule.mjs --confirmed` is a separate operator action for that exact request, after an encrypted backup. It requires a single active local workspace, reuses an existing Gambling tag/rule, changes only eligible uncategorised matches, and outputs counts only. It is not a verification/test command and must never be run as part of the disposable suite.

## Pot display

Monzo documents GET /pots with current_account_id and returns each associated pot's ID, name and balance. A transaction description equal to a known pot ID, within that pot's correct provider current account, is displayed as To pot / From pot plus the pot name. Prefixes or partial name matches alone are insufficient; unknown IDs and wrong-parent references are left unchanged. The public API reference does not formally specify description-based transfer classification; this is a conservative exact-match interpretation of the observed payload, checked against independently discovered parent/pot data. No deposit/withdrawal endpoint is called.

Previously saved source-backed raw-ID transactions receive read-only display labels. Technical user_/acc_ account descriptions receive friendly Monzo account labels; custom names stay unchanged. The visible Pot transfer label is separate from the saved category used by budgets. New known pot movements default to report exclusion in combined review; existing explicit report decisions, notes and custom tags remain unchanged. Raw provider provenance stays encrypted for reconciliation/deduplication.

Reference: [Monzo Pots](https://docs.monzo.com/#pots).

## Existing pot movements and dashboard tags

Pot movements saved before report exclusion became the default stay included in spending reports until the user explicitly changes them. `node scripts/exclude-existing-pot-movements.mjs` prints the eligible count only; after an encrypted backup, `--confirmed` sets report exclusion on exactly those rows (exact pot-ID + parent-account match, not transfers, not balance-posting, currently included). Names, amounts, dates, tags, notes and balances are unchanged, and it outputs counts only. It is an operator action for the saved workspace and must never be run as part of the disposable suite.

Tags created after Dashboard Options were saved are now added to the dashboard selection automatically when the tag is created. Tags the user later unticks stay unticked. Tags created before this change (for example Gambling) need ticking once in Dashboard Options.

## Monzo categories

Monzo returns its own category for each transaction. On every Monzo import or refresh, new rows that are still Uncategorised after merchant rules receive a tag from that category (`lib/domain/monzo-categories.ts`): groceries, eating_out, transport, bills, shopping and positive income map to the built-in tags; entertainment, holidays, personal_care, family, charity, gifts, finances, cash and expenses use an existing custom tag with the same name, or create it while custom-tag capacity remains (new tags are added to the dashboard selection). general, transfers, savings and custom Monzo categories stay Uncategorised. The category is not stored or used for reconciliation, so refreshes do not raise conflicts.

Existing saved rows change only on explicit request: Monzo → **Categorise existing entries from Monzo** (a manual refresh with `categoriseExisting:true`), or the checkbox on the combined review. Only rows within the linked history window that are still Uncategorised and are not manual/rule-tagged, transfers, pot movements or report-excluded change. Automatic refresh never categorises existing rows. Nothing is sent to AI.

## Starter UK merchant rules

Tags → Automatic tagging rules shows a collapsible list of common UK merchants (`lib/domain/starter-rules.ts`) mapped to built-in tags, plus Netflix/Spotify/Disney Plus → Entertainment (created if missing). One button adds every starter merchant that has no rule yet; existing rules are never replaced. The optional checkbox also tags existing matching uncategorised entries, with the usual protections. Rules apply before Monzo categories. Tags created from rule screens are now added to the dashboard selection.

## Sort uncategorised

Transactions and Tags show a “Sort N uncategorised” link to `#quicktag`. It groups eligible uncategorised entries (not manual Uncategorised, transfers, pot movements or report-excluded) by merchant, with trailing country codes and reference numbers removed. Each group takes one tag. With “Always” (default) a merchant rule is saved and applied to existing matches; any grouped rows the phrase did not cover are tagged directly. Without it, only the grouped rows are tagged (as manual choices).

## Rule suggestions

After a manual tag change moves an entry out of Uncategorised (edit dialog or Tag selected), a banner offers “Always tag <merchant> as <tag>”. Accepting saves a merchant rule and tags the other eligible uncategorised matches; “No thanks” hides it for that merchant this session. Bank-reference descriptions and merchants just handled on Sort uncategorised are not suggested.

## Rename rules (payee names)

A rule may carry an optional **Show as** name (`displayName`). Matching entries are renamed on new imports and, with “Also apply to existing matching entries”, on saved eligible entries (not transfers or pot movements). Renaming is safe for Monzo/aggregator deduplication, which uses provider IDs rather than descriptions. Tags still only fill Uncategorised, non-manual entries; a rule whose tag is Uncategorised only renames. On Sort uncategorised, bank-reference groups (8+ characters with 5+ digits) offer “Who is this?”, which saves a rename + tag rule for that reference.

## Not-spending rules

A rule can also mark matches as **Not spending** (`excludeFromReports`), for savings or investment transfers such as Monzo ISA purchases via Seccl. It sets report exclusion on new matching imports and, when applied to existing entries, on eligible saved matches. It never clears an exclusion. Amounts, balances and tags are unaffected apart from the rule's own tag.
