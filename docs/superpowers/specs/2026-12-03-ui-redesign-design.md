# Veloquid UI redesign — design

Date: 2026-12-03 · Status: agreed in brainstorming, awaiting user review of this document

## Why

The current UI is a compatibility renderer (~340 KB of vanilla JS) generated from a snapshot of the MoneyDashboard *Classic* app. Navigation is five tabs plus a "More" list of ~15 mixed items, and newer features (Insights, Sort uncategorised, rules, Suggested, Statements, Bank connections) are reachable only from links inside other screens. The user gets lost. This redesign gives Veloquid its own modern UI (inspired by the newer Neon direction, not a copy of any app), a clear structure, and AI as a first-class helper.

Veloquid remains a **demo** on every host until the user says otherwise.

## Decisions (all user-approved)

| Topic | Decision |
|---|---|
| Scope | Full redesign of look and structure |
| Devices | Phone and desktop equally — two deliberate layouts sharing screens/components |
| Navigation | Option B: **Home · Accounts · Spending · Bills** + **✦ Ask** |
| Menu | JobM8T-style frosted **pill dock** with "peek" submenus; ☰ **Everything else** sheet |
| Toolkit | Tailwind v4 + shadcn/ui (owned components) + Recharts (shadcn chart wrapper) + Lucide icons |
| Theme | **Midnight neon** (A): dark default + matching light mode |
| AI | Automatic with an "Automatic AI" switch; may include account numbers/sort codes and read PDFs |
| Testing | Allowed against the saved demo data on gizmo; encrypted backup before each run |

## 1. Information architecture

| Home | Contains (from today's screens) |
|---|---|
| **Home** | Dashboard + Quick View. Hero **Balance After Bills** with payday countdown; spending this month; next bills; AI insight cards; Tidy-up card (to sort, rules to confirm) |
| **Accounts** | Account list (pots under parent), account detail, Add account (one screen + Find your bank), Monzo status/Sync, per-account statements, card/loan details |
| **Spending** | Transactions (search/filter), spend report, categories & merchants, **Sort uncategorised**, **budgets** |
| **Bills** | Upcoming & recurring (Planner, Predictions, Suggested + AI-found outgoings), payday & income, debt/repayment planner |
| **✦ Ask** | Context-aware assistant: phone slide-up sheet; desktop persistent right panel |
| **☰ Everything else** | Search, Bank connections & Monzo setup, Statements import, Tags & rules, Merchants, Insights & AI settings, Settings & security (profile, password, sessions, preferences, theme), Help & feedback, Sign out |

**Removed** (copied-app leftovers): Reset sample data, Original profile questions, Feedback dialog preview, Guided Spend Report, Introduction/onboarding, separate Connection status, duplicate Add-account routes.

**Kept:** every function that saves data, enforces security or provides a review gate. Detail links keep UUID selections in the URL with reload/new-tab/Back behaviour. Old hash routes (e.g. `#planner`, `#budgets`, `#quicktag`) redirect to their new homes.

### Menu pill and peeks (phone/tablet)

- Frosted glass pill floating above the bottom edge (8px side gutters), cells with Lucide icon + label, active cell marked by a teal line above it (not a fill). Badge on Spending = uncategorised count.
- **Home** navigates directly. **Accounts / Spending / Bills** open a *peek* panel above the pill:
  - Accounts: main account + pots total; most significant debt with next minimum payment; "All accounts →"
  - Spending: "N uncategorised — Sort →" (with ✦ AI suggestion note); spent this month vs last month; "All spending →"
  - Bills: next money out; next money in + payday countdown; "All bills & budgets →"
- **✦ Ask** is the filled lime action cell at the end of the pill.
- Peeks close with Escape, tapping outside or swipe-down; tapping the same cell again also closes.

### Desktop (≥1280px)

Slim frosted left rail (Home, Accounts, Spending, Bills; ☰ and Settings at the bottom), content in the centre, collapsible ✦ Ask panel on the right. Tablet (768–1279px) keeps the pill with a two-column Home and Ask as a side sheet.

## 2. AI

Gemini via the existing AI Studio connection (`docs/financial-assistant.md`). **User decision 2026-12-03:** AI runs automatically with an "Automatic AI" switch (default on when AI is enabled); account numbers, sort codes and statement PDFs may be sent. The user was told the free AI Studio tier may let Google use data for product improvement. CLAUDE.md is updated in stage 5 to record this, replacing per-request summary consent and "no PDF to AI automatically".

| Feature | Behaviour |
|---|---|
| ✦ Ask | Answers immediately using the current screen's context + money profile |
| Insight cards (Home) | Refresh about daily and after a Monzo sync; 2–4 cards; may include what-if actions |
| Sort helper | Suggestions prepared for new uncategorised items; Accept / Change / Skip / "Always do this" (creates a rule) |
| Outgoings | Local recurring detector first (no AI); AI then finds missed outgoings and helps plan payday/debt/budgets; each suggestion can be added to Bills |
| Statements | Gemini reads uploaded PDFs alongside the local extractor for better accuracy; the result goes through the existing statement review before anything is saved |
| Money profile | Encrypted, owner-scoped notes AI maintains over time (paydays, habits, goals); viewable/editable/deletable in ☰ → Insights & AI |
| What-if | AI chooses the idea; **figures come from Veloquid's own deterministic calculators** (existing simple/promotional repayment estimates, extended), never from the model |

Invariants kept: AI only *suggests* — every saved change goes through existing validated commands/review gates; document passwords are never persisted; one switch turns AI fully off; daily usage limits stay; AI-written items carry a small "✦ AI" label; AI settings show recent requests.

### Account capabilities

Cards/loans gain optional fields: APR, credit limit, promotional rate + end date, minimum payment, balance-transfer allowed. AI may *propose* values from statements/provider info; they are used in comparisons only after the user confirms them (e.g. "Capital One 30% vs Aqua 34% — move £250 → ~£X less interest a year").

**Location:** Monzo's list-transactions response as currently used has no merchant address; "where you spend" starts from merchant names. Real locations are a later addition only if the API allows.

## 3. Visual system

- Tailwind v4 + shadcn/ui components in `components/ui/` (Card, Sheet, Drawer, Dialog, Tabs, Table, Badge, Progress, Skeleton, Command, Sonner). Recharts via shadcn chart (spending ring, category bars, balance line). Lucide icons; real institution logos retained. Fonts self-hosted (no external requests).
- **Midnight neon** tokens as CSS variables: navy background, raised card surface, teal→blue hero gradient, lime ✦ Ask, teal active indicator. Light mode equivalents. Theme follows the system by default; manual choice in Settings.
- One stable bright colour per category, used in charts, dots and budget bars; checked for contrast in both themes.
- Money: tabular numerals, true minus sign; debts shown as −£ in a neutral tone; red only for over budget/overdue.
- Accessibility: WCAG AA text contrast in both themes, visible focus, reduced-motion respected, keyboard and swipe dismissal.

## 4. Architecture and migration

- New React screens under the existing Next.js 16 / React 19 app call the **existing `/api/*` endpoints** unchanged unless a stage says otherwise. Server-side encryption, RLS, optimistic versions, idempotent receipts, review gates, Monzo and banking latches are untouched.
- The new shell (pill/rail, peeks, ☰ sheet, Ask panel) hosts both new React screens and, until each is ported, the legacy renderer for screens not yet rebuilt, so nothing breaks mid-way.
- Balance After Bills = sum of available balances of included current accounts (pots excluded unless included) − planned/recurring outgoings due before the next payday. Payday = next detected income date (recurring detector) or a user-set date.

### Build order (one PR per stage, deployed to gizmo after a backup)

0. **Foundation** — Tailwind, shadcn/ui, theme tokens + fonts, shell (pill + peeks, desktop rail, ☰ sheet, empty Ask panel), legacy host, route redirects.
1. **Home** — Balance After Bills + payday, spending this month, next bills, Tidy-up card.
2. **Accounts** — list/detail/pots, Add account, Monzo status/Sync, card/loan capability fields.
3. **Spending** — transactions, report, categories/merchants, Sort uncategorised, budgets.
4. **Bills** — upcoming/recurring, predictions, payday/income, debt planner with deterministic calculators.
5. **AI** — Ask, automatic insights, sort suggestions, outgoings, Gemini PDF reading, money profile (encrypted storage + endpoints + migration), what-if cards, Automatic AI switch; CLAUDE.md updated for the consent and testing decisions.
6. **Cleanup** — remove the legacy renderer, reference copies of removed screens and dead assets.

### Verification per stage

Type check and build; unit tests for new calculations (Balance After Bills, payday detection, what-if/interest figures); phone (390px) and desktop (1440px) browser checks of each rebuilt screen against the old totals; the existing suite and journeys run against the saved demo data on gizmo after an encrypted backup (user decision 2026-12-03); the user tries each stage on gizmo.

## Out of scope

Aggregator bank feeds (release latch stays false; migrations 011/012 stay unapplied), push/email notifications, merchant locations beyond names, and any production/public release claims.
