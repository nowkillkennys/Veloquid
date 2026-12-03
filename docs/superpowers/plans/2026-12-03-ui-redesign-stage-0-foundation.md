# UI Redesign Stage 0 — Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Tailwind v4 + shadcn/ui foundations, the Midnight-neon theme (system/dark/light) and the new navigation shell (phone pill with peeks, desktop rail, ☰ Everything else sheet, placeholder ✦ Ask panel) around the existing legacy UI, so every current screen keeps working inside the new navigation.

**Architecture:** The signed-in page (`app/accounts/page.tsx`) renders `CompleteUi` (legacy renderer driven by `location.hash`). We wrap it in a new client `AppShell` that owns navigation and drives the legacy renderer by setting `location.hash`. Navigation data lives in a pure TS module (`lib/ui/nav-model.ts`) with unit tests. The legacy CSS moves into a CSS cascade layer so Tailwind utilities on new elements always win while legacy screens render unchanged.

**Stage 0 scope note:** peeks contain section links only. The live highlights the spec describes (balances, "N to sort", next bill/payday) are added when each tab is rebuilt in stages 1–4. Fonts use the system stack (no external requests), meeting the spec's "no external font requests".

**Tech Stack:** Next.js 16.4.6, React 19.3.1, TypeScript 5.9.3, Tailwind CSS v4 (`tailwindcss`, `@tailwindcss/postcss`), shadcn/ui conventions (`clsx`, `tailwind-merge`, `class-variance-authority`, `radix-ui`, `tw-animate-css`), `lucide-react`. Tests: `node:test` + `tests/helpers/load-ts.mjs`.

**Spec:** `docs/superpowers/specs/2026-12-03-ui-redesign-design.md`

## Global Constraints

- Work in the worktree `/Users/daniel/veloquid/.claude/worktrees/cloudflare-access-handover` on branch `feat/ui-redesign`. Never edit `/Users/daniel/veloquid` directly.
- Package manager: `npx -y pnpm@10.28.2` (pnpm is not globally installed). Pin exact versions (`-E`); the repo pins every dependency exactly.
- Docker build runs `pnpm build` with `--network=none`: nothing may be fetched at build time (no `next/font/google`, no CDN). Fonts: system stack only in this stage.
- CSP (`proxy.ts`): `script-src 'self' 'nonce-…'`, `style-src 'self' 'unsafe-inline'`, `font-src 'self'`, `img-src 'self' data:`. No inline `<script>`, no external URLs.
- Never inspect/print `.local/*` secrets. Don't change `/api/*` behaviour, encryption, review gates, Monzo or banking code in this stage.
- Keep every legacy screen reachable; legacy routes are hashes (`#dashboard`, `#accounts`, …). Detail links keep UUIDs in the URL with reload/new-tab/Back behaviour.
- Theme: Midnight neon. Dark tokens: background `#0b0f1a`, card `#141a2a`, border `rgba(255,255,255,.08)`, foreground `#e8ecf6`, muted `#8a93ad`, hero gradient `#00e0b8 → #2f7bff`, Ask `#b6ff3b` on `#0b0f1a`, active indicator `#00e0b8`. Theme follows the system by default; manual choice System/Dark/Light.
- Breakpoints: phone < 768px (pill), tablet 768–1279px (pill), desktop ≥ 1280px (left rail + right Ask panel). Tailwind `xl` = 1280px.
- Commit after each task with the trailer:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01HZ227BnjEjsrzkzdFMuaic`.
- The user asked for low ceremony: tests may run against saved demo data; take `node scripts/backup.mjs` on the VM before deploying.

## File Structure

| File | Responsibility |
|---|---|
| `package.json`, `pnpm-lock.yaml` | New dependencies |
| `postcss.config.mjs` (new) | Tailwind v4 PostCSS plugin |
| `components.json` (new) | shadcn CLI config for later stages |
| `app/legacy.css` (renamed from `app/globals.css`) | Legacy styles, unchanged content |
| `app/globals.css` (new content) | Layer order, Tailwind imports, theme + legacy overrides imports |
| `app/theme.css` (new) | Midnight-neon tokens (light/dark/system) and Tailwind `@theme inline` mapping |
| `app/shell-legacy.css` (new) | Legacy-host overrides (hide old nav, fill frame) in layer `legacy-overrides` |
| `lib/utils.ts` (new) | `cn()` helper |
| `lib/ui/nav-model.ts` (new) | Tabs, hash→tab mapping, peeks, Everything-else items, legacy redirects |
| `lib/ui/theme.ts` (new) | Theme preference parsing and `<html>` class |
| `components/ui/button.tsx`, `components/ui/sheet.tsx` (new) | shadcn primitives |
| `components/shell/use-hash-route.ts` (new) | Current hash + navigate helper |
| `components/shell/pill-dock.tsx` (new) | Phone/tablet pill with peeks |
| `components/shell/desktop-rail.tsx` (new) | Desktop left rail |
| `components/shell/everything-else.tsx` (new) | ☰ sheet incl. theme choice and sign out |
| `components/shell/ask-panel.tsx` (new) | Placeholder ✦ Ask (desktop panel + phone sheet) |
| `components/shell/app-shell.tsx` (new) | Composes the shell around children |
| `app/layout.tsx` | Applies theme class to `<html>` |
| `app/accounts/page.tsx` | Wraps `CompleteUi` in `AppShell` |
| `tests/ui-nav-model.test.mjs`, `tests/ui-theme.test.mjs` (new) | Unit tests |

---

### Task 1: Tailwind v4 + shadcn tooling, theme tokens and layered legacy CSS

**Files:**
- Modify: `package.json`, `pnpm-lock.yaml`
- Create: `postcss.config.mjs`, `components.json`, `lib/utils.ts`, `app/theme.css`, `app/shell-legacy.css`
- Rename: `app/globals.css` → `app/legacy.css` (content unchanged)
- Create: `app/globals.css` (new content)
- Test: `tests/ui-utils.test.mjs`

**Interfaces:**
- Produces: `cn(...inputs: ClassValue[]): string` from `@/lib/utils`; Tailwind colour utilities `bg-background text-foreground bg-card text-muted-foreground border-border bg-ask text-ask-foreground bg-primary text-primary-foreground` and `bg-hero` (gradient utility); CSS class `.vq-content` used by Task 5 for the legacy host.

- [ ] **Step 1: Install dependencies**

```bash
cd /Users/daniel/veloquid/.claude/worktrees/cloudflare-access-handover
npx -y pnpm@10.28.2 install --frozen-lockfile
npx -y pnpm@10.28.2 add -E tailwindcss @tailwindcss/postcss clsx tailwind-merge class-variance-authority radix-ui lucide-react tw-animate-css
```
Expected: lockfile updated, packages added to `dependencies` with exact versions.

- [ ] **Step 2: Write the failing test** `tests/ui-utils.test.mjs`

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {cn}=loadTs('lib/utils.ts');
test('cn merges and de-duplicates Tailwind classes',()=>{
  assert.equal(cn('px-2 py-1','px-4'),'py-1 px-4');
  assert.equal(cn('text-sm',false&&'hidden',undefined,'font-semibold'),'text-sm font-semibold');
});
```

- [ ] **Step 3: Run it to verify it fails**

Run: `node --test tests/ui-utils.test.mjs`
Expected: FAIL (cannot find `lib/utils.ts`).

- [ ] **Step 4: Create `lib/utils.ts`**

```ts
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
```

- [ ] **Step 5: Run the test**

Run: `node --test tests/ui-utils.test.mjs` — Expected: PASS.

- [ ] **Step 6: Create `postcss.config.mjs`**

```js
export default { plugins: { "@tailwindcss/postcss": {} } };
```

- [ ] **Step 7: Create `components.json`**

```json
{
  "$schema": "https://ui.shadcn.com/schema.json",
  "style": "new-york",
  "rsc": true,
  "tsx": true,
  "tailwind": { "config": "", "css": "app/globals.css", "baseColor": "neutral", "cssVariables": true, "prefix": "" },
  "iconLibrary": "lucide",
  "aliases": { "components": "@/components", "utils": "@/lib/utils", "ui": "@/components/ui", "lib": "@/lib", "hooks": "@/hooks" }
}
```

- [ ] **Step 8: Move legacy CSS into its own file**

```bash
git mv app/globals.css app/legacy.css
```

- [ ] **Step 9: Create `app/theme.css`**

```css
/* Midnight neon tokens. Light by default in CSS; .dark forces dark; with no
   class the system preference decides. Keep both dark blocks identical. */
:root {
  --background: #f4f6fb; --foreground: #0b0f1a;
  --card: #ffffff; --card-foreground: #0b0f1a;
  --muted: #e7ebf4; --muted-foreground: #5b6480;
  --border: rgba(11, 15, 26, .1);
  --primary: #00b894; --primary-foreground: #ffffff;
  --ask: #b6ff3b; --ask-foreground: #0b0f1a;
  --indicator: #00a88a;
  --hero-from: #00e0b8; --hero-to: #2f7bff; --hero-foreground: #04121f;
  --glass: rgba(255, 255, 255, .78);
  --overlay: rgba(11, 15, 26, .35);
  color-scheme: light;
}
.dark {
  --background: #0b0f1a; --foreground: #e8ecf6;
  --card: #141a2a; --card-foreground: #e8ecf6;
  --muted: #1b2236; --muted-foreground: #8a93ad;
  --border: rgba(255, 255, 255, .08);
  --primary: #00e0b8; --primary-foreground: #04121f;
  --ask: #b6ff3b; --ask-foreground: #0b0f1a;
  --indicator: #00e0b8;
  --hero-from: #00e0b8; --hero-to: #2f7bff; --hero-foreground: #04121f;
  --glass: rgba(20, 26, 42, .78);
  --overlay: rgba(3, 6, 12, .6);
  color-scheme: dark;
}
@media (prefers-color-scheme: dark) {
  :root:not(.light) {
    --background: #0b0f1a; --foreground: #e8ecf6;
    --card: #141a2a; --card-foreground: #e8ecf6;
    --muted: #1b2236; --muted-foreground: #8a93ad;
    --border: rgba(255, 255, 255, .08);
    --primary: #00e0b8; --primary-foreground: #04121f;
    --ask: #b6ff3b; --ask-foreground: #0b0f1a;
    --indicator: #00e0b8;
    --hero-from: #00e0b8; --hero-to: #2f7bff; --hero-foreground: #04121f;
    --glass: rgba(20, 26, 42, .78);
    --overlay: rgba(3, 6, 12, .6);
    color-scheme: dark;
  }
}
@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-card-foreground: var(--card-foreground);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-border: var(--border);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-ask: var(--ask);
  --color-ask-foreground: var(--ask-foreground);
  --color-indicator: var(--indicator);
  --color-glass: var(--glass);
  --color-overlay: var(--overlay);
  --color-hero-foreground: var(--hero-foreground);
  --font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
}
@utility bg-hero { background-image: linear-gradient(135deg, var(--hero-from), var(--hero-to)); }
@utility tabular { font-variant-numeric: tabular-nums; }
```

- [ ] **Step 10: Create `app/shell-legacy.css`**

```css
/* The legacy renderer lives inside .vq-content. Its own bottom nav and the
   reference view switch are replaced by the new shell; the handset frame
   fills the available space. Values are starting points: verify in Task 6. */
@layer legacy-overrides {
  .vq-content #nav, .vq-content .reference-note { display: none !important; }
  .vq-content .app-frame { width: 100%; max-width: none; height: 100%; margin: 0; border-radius: 0; box-shadow: none; }
  .vq-content main#main { height: calc(100% - 56px); }
}
```

- [ ] **Step 11: Create the new `app/globals.css`**

```css
@layer legacy, legacy-overrides, theme, base, components, utilities;
@import "./legacy.css" layer(legacy);
@import "tailwindcss/theme.css" layer(theme);
@import "tailwindcss/utilities.css" layer(utilities);
@import "tw-animate-css";
@import "./theme.css";
@import "./shell-legacy.css";
```
(No Tailwind preflight in this stage: it would restyle legacy screens. Preflight returns in stage 6.)

- [ ] **Step 12: Verify typecheck and build**

Run: `npx -y pnpm@10.28.2 typecheck && npx -y pnpm@10.28.2 build`
Expected: both succeed. If the build reports an unknown at-rule, confirm `@tailwindcss/postcss` is in `postcss.config.mjs`.

- [ ] **Step 13: Commit**

```bash
git add package.json pnpm-lock.yaml postcss.config.mjs components.json lib/utils.ts app/legacy.css app/globals.css app/theme.css app/shell-legacy.css tests/ui-utils.test.mjs
git commit -m "feat(ui): Tailwind v4 + shadcn tooling, Midnight neon tokens, layered legacy CSS"
```

---

### Task 2: Navigation model

**Files:**
- Create: `lib/ui/nav-model.ts`
- Test: `tests/ui-nav-model.test.mjs`

**Interfaces:**
- Produces (exact exports of `@/lib/ui/nav-model`):
  - `type TabKey = "home" | "accounts" | "spending" | "bills"`
  - `type IconKey = "home" | "accounts" | "spending" | "bills" | "ask" | "menu" | "search" | "connections" | "statements" | "tags" | "merchants" | "insights" | "settings" | "help" | "signout"`
  - `interface NavLink { label: string; hash: string; icon?: IconKey }`
  - `interface Tab { key: TabKey; label: string; icon: IconKey; hash: string; peek: NavLink[] }` (`peek` empty for Home = navigates directly)
  - `const TABS: readonly Tab[]`
  - `const EVERYTHING_ELSE: readonly NavLink[]`
  - `function normaliseHash(hash: string): string` → `"#name"` lowercase, without query/UUID suffix; `""`/`"#"` → `"#dashboard"`
  - `function tabForHash(hash: string): TabKey | null`
  - `function redirectFor(hash: string): { hash: string; openMenu: boolean } | null`

- [ ] **Step 1: Write the failing test** `tests/ui-nav-model.test.mjs`

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {TABS,EVERYTHING_ELSE,normaliseHash,tabForHash,redirectFor}=loadTs('lib/ui/nav-model.ts');

test('four tabs in order, Home has no peek',()=>{
  assert.deepEqual(TABS.map(t=>t.key),['home','accounts','spending','bills']);
  assert.equal(TABS[0].peek.length,0);
  for(const t of TABS.slice(1))assert.ok(t.peek.length>=2,t.key);
});
test('normaliseHash strips detail suffixes and defaults to dashboard',()=>{
  assert.equal(normaliseHash(''),'#dashboard');
  assert.equal(normaliseHash('#'),'#dashboard');
  assert.equal(normaliseHash('#Transactions'),'#transactions');
  assert.equal(normaliseHash('#accountdetail/11111111-1111-4111-8111-111111111111'),'#accountdetail');
  assert.equal(normaliseHash('#planner?x=1'),'#planner');
});
test('every legacy screen maps to exactly one tab',()=>{
  const expect={dashboard:'home',quickview:'home',accounts:'accounts',accountdetail:'accounts',bankstart:'accounts',addaccount:'accounts',bankmanual:'accounts',connectionmethod:'accounts',bankhandoff:'accounts',monzodirect:'accounts',statementplaceholder:'accounts',transactions:'spending',quicktag:'spending',budgets:'spending',reports:'spending',merchants:'spending',tags:'spending',tagrules:'spending',planner:'bills',predictions:'bills',predictionoptions:'bills',plannersettings:'bills',suggestions:'bills',insights:'bills'};
  for(const [h,tab] of Object.entries(expect))assert.equal(tabForHash('#'+h),tab,h);
  assert.equal(tabForHash('#profile'),null);
});
test('peek and menu links all point at hashes',()=>{
  for(const l of [...TABS.flatMap(t=>t.peek),...EVERYTHING_ELSE])if(l.hash)assert.match(l.hash,/^#[a-z]+$/,l.label);
  assert.ok(EVERYTHING_ELSE.some(l=>l.icon==='signout'));
});
test('More and leftover routes redirect',()=>{
  assert.deepEqual(redirectFor('#more'),{hash:'#dashboard',openMenu:true});
  assert.deepEqual(redirectFor('#onboarding'),{hash:'#dashboard',openMenu:false});
  assert.equal(redirectFor('#transactions'),null);
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `node --test tests/ui-nav-model.test.mjs` — Expected: FAIL (module missing).

- [ ] **Step 3: Implement `lib/ui/nav-model.ts`**

```ts
// Single source of truth for the redesign's navigation (spec §1).
// Stage 0 drives the legacy renderer, whose screens are location.hash routes.
export type TabKey = "home" | "accounts" | "spending" | "bills";
export type IconKey =
  | "home" | "accounts" | "spending" | "bills" | "ask" | "menu" | "search"
  | "connections" | "statements" | "tags" | "merchants" | "insights"
  | "settings" | "help" | "signout";
export interface NavLink { label: string; hash: string; icon?: IconKey }
export interface Tab { key: TabKey; label: string; icon: IconKey; hash: string; peek: NavLink[] }

export const TABS: readonly Tab[] = [
  { key: "home", label: "Home", icon: "home", hash: "#dashboard", peek: [] },
  { key: "accounts", label: "Accounts", icon: "accounts", hash: "#accounts", peek: [
    { label: "All accounts", hash: "#accounts" },
    { label: "Add an account", hash: "#bankstart" },
    { label: "Monzo", hash: "#monzodirect" },
  ] },
  { key: "spending", label: "Spending", icon: "spending", hash: "#transactions", peek: [
    { label: "All transactions", hash: "#transactions" },
    { label: "Sort uncategorised", hash: "#quicktag" },
    { label: "Budgets", hash: "#budgets" },
    { label: "Spend report", hash: "#reports" },
  ] },
  { key: "bills", label: "Bills", icon: "bills", hash: "#planner", peek: [
    { label: "Upcoming & recurring", hash: "#planner" },
    { label: "Suggested repeating payments", hash: "#suggestions" },
    { label: "Predictions", hash: "#predictions" },
    { label: "Money insights & debt planner", hash: "#insights" },
  ] },
];

export const EVERYTHING_ELSE: readonly NavLink[] = [
  { label: "Search", hash: "#search", icon: "search" },
  { label: "Bank connections & Monzo", hash: "#bankconnections", icon: "connections" },
  { label: "Statements", hash: "#statementplaceholder", icon: "statements" },
  { label: "Tags & rules", hash: "#tags", icon: "tags" },
  { label: "Merchants", hash: "#merchants", icon: "merchants" },
  { label: "Insights & AI", hash: "#insights", icon: "insights" },
  { label: "Settings & security", hash: "#settings", icon: "settings" },
  { label: "Help & feedback", hash: "#help", icon: "help" },
  { label: "Sign out", hash: "", icon: "signout" },
];

const TAB_OF: Record<string, TabKey> = {
  dashboard: "home", quickview: "home",
  accounts: "accounts", accountdetail: "accounts", bankstart: "accounts", addaccount: "accounts",
  bankmanual: "accounts", connectionmethod: "accounts", bankhandoff: "accounts", bankpreview: "accounts",
  bankreview: "accounts", bankcomplete: "accounts", catalogentry: "accounts", monzodirect: "accounts",
  statementplaceholder: "accounts",
  transactions: "spending", quicktag: "spending", budgets: "spending", reports: "spending",
  merchants: "spending", tags: "spending", tagrules: "spending",
  planner: "bills", predictions: "bills", predictionoptions: "bills", plannersettings: "bills",
  suggestions: "bills", insights: "bills",
};

const REDIRECTS: Record<string, { hash: string; openMenu: boolean }> = {
  more: { hash: "#dashboard", openMenu: true },
  onboarding: { hash: "#dashboard", openMenu: false },
  profilewizard: { hash: "#dashboard", openMenu: false },
  feedbackpreview: { hash: "#dashboard", openMenu: false },
  reportwelcome: { hash: "#reports", openMenu: false },
  connectionstatus: { hash: "#bankconnections", openMenu: false },
};

export function normaliseHash(hash: string): string {
  const name = hash.replace(/^#/, "").split(/[/?&]/)[0].toLowerCase();
  return "#" + (name || "dashboard");
}
export function tabForHash(hash: string): TabKey | null {
  return TAB_OF[normaliseHash(hash).slice(1)] ?? null;
}
export function redirectFor(hash: string): { hash: string; openMenu: boolean } | null {
  return REDIRECTS[normaliseHash(hash).slice(1)] ?? null;
}
```

- [ ] **Step 4: Run the test** — `node --test tests/ui-nav-model.test.mjs` — Expected: PASS.

- [ ] **Step 5: Check each hash exists in the legacy UI**

Run: `for h in search bankconnections statementplaceholder tags merchants insights settings help reports budgets quicktag suggestions predictions monzodirect bankstart; do printf '%s ' $h; grep -c "$h" reference-ui/*.js ui/*.js | awk -F: '{s+=$2} END{print s}'; done`
Expected: every count ≥ 1. If one is 0, find the real route name (`grep -o "featurePages\.[a-z]*" ui/*.js reference-ui/*.js | sort -u`) and fix the hash in `nav-model.ts` and the test.

- [ ] **Step 6: Commit**

```bash
git add lib/ui/nav-model.ts tests/ui-nav-model.test.mjs
git commit -m "feat(ui): navigation model for the redesign shell"
```

---

### Task 3: Theme preference

**Files:**
- Create: `lib/ui/theme.ts`
- Modify: `app/layout.tsx`
- Test: `tests/ui-theme.test.mjs`

**Interfaces:**
- Produces (exports of `@/lib/ui/theme`): `type ThemePreference = "system" | "dark" | "light"`, `const THEME_COOKIE = "veloquid-theme"`, `function parseTheme(value: string | undefined): ThemePreference`, `function themeClass(pref: ThemePreference): string` (`"dark"`, `"light"` or `""`), `function themeCookie(pref: ThemePreference): string` (a `document.cookie` assignment string, path `/`, 1 year, `SameSite=Lax`, `Secure`).

- [ ] **Step 1: Write the failing test** `tests/ui-theme.test.mjs`

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {parseTheme,themeClass,themeCookie,THEME_COOKIE}=loadTs('lib/ui/theme.ts');
test('parseTheme accepts known values only',()=>{
  assert.equal(parseTheme('dark'),'dark');
  assert.equal(parseTheme('light'),'light');
  assert.equal(parseTheme('system'),'system');
  assert.equal(parseTheme(undefined),'system');
  assert.equal(parseTheme('<script>'),'system');
});
test('themeClass and cookie',()=>{
  assert.equal(themeClass('system'),'');
  assert.equal(themeClass('dark'),'dark');
  assert.equal(THEME_COOKIE,'veloquid-theme');
  assert.match(themeCookie('light'),/^veloquid-theme=light; Path=\/; Max-Age=31536000; SameSite=Lax; Secure$/);
});
```

- [ ] **Step 2: Run to verify it fails** — `node --test tests/ui-theme.test.mjs` — Expected: FAIL.

- [ ] **Step 3: Implement `lib/ui/theme.ts`**

```ts
export type ThemePreference = "system" | "dark" | "light";
export const THEME_COOKIE = "veloquid-theme";
export function parseTheme(value: string | undefined): ThemePreference {
  return value === "dark" || value === "light" ? value : "system";
}
export function themeClass(pref: ThemePreference): string {
  return pref === "system" ? "" : pref;
}
export function themeCookie(pref: ThemePreference): string {
  return `${THEME_COOKIE}=${pref}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;
}
```

- [ ] **Step 4: Run the test** — Expected: PASS.

- [ ] **Step 5: Apply the class in `app/layout.tsx`**

Replace the file with:

```tsx
import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { THEME_COOKIE, parseTheme, themeClass } from "@/lib/ui/theme";
import "./globals.css";
export const metadata: Metadata = {
  title: "Veloquid",
  description: "Your accounts, spending and plans",
  icons: { icon: "/assets/veloquid.svg" },
};
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await headers();
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang="en-GB" className={themeClass(theme) || undefined} data-theme-preference={theme}>
      <body>{children}</body>
    </html>
  );
}
```

- [ ] **Step 6: Typecheck** — `npx -y pnpm@10.28.2 typecheck` — Expected: success.

- [ ] **Step 7: Commit**

```bash
git add lib/ui/theme.ts app/layout.tsx tests/ui-theme.test.mjs
git commit -m "feat(ui): system/dark/light theme preference"
```

---

### Task 4: shadcn primitives (Button, Sheet)

**Files:**
- Create: `components/ui/button.tsx`, `components/ui/sheet.tsx`

**Interfaces:**
- Produces: `Button` (props: `variant?: "default"|"ghost"|"outline"`, `size?: "default"|"sm"|"icon"`, plus button props); `Sheet`, `SheetTrigger`, `SheetClose`, `SheetContent` (prop `side?: "top"|"right"|"bottom"|"left"`, `hideClose?: boolean`), `SheetHeader`, `SheetTitle`, `SheetDescription`.

- [ ] **Step 1: Create `components/ui/button.tsx`**

```tsx
import * as React from "react";
import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:opacity-90",
        ghost: "bg-transparent text-foreground hover:bg-muted",
        outline: "border border-border bg-transparent text-foreground hover:bg-muted",
      },
      size: { default: "h-10 px-4", sm: "h-8 px-3 text-xs", icon: "h-10 w-10" },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export function Button({ className, variant, size, asChild = false, ...props }:
  React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "button";
  return <Comp data-slot="button" className={cn(buttonVariants({ variant, size, className }))} {...props} />;
}
export { buttonVariants };
```

- [ ] **Step 2: Create `components/ui/sheet.tsx`**

```tsx
"use client";
import * as React from "react";
import { Dialog as SheetPrimitive } from "radix-ui";
import { XIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export const Sheet = SheetPrimitive.Root;
export const SheetTrigger = SheetPrimitive.Trigger;
export const SheetClose = SheetPrimitive.Close;

const sides = {
  top: "inset-x-0 top-0 border-b data-[state=open]:slide-in-from-top data-[state=closed]:slide-out-to-top",
  bottom: "inset-x-0 bottom-0 max-h-[85dvh] rounded-t-3xl border-t data-[state=open]:slide-in-from-bottom data-[state=closed]:slide-out-to-bottom",
  left: "inset-y-0 left-0 h-full w-80 border-r data-[state=open]:slide-in-from-left data-[state=closed]:slide-out-to-left",
  right: "inset-y-0 right-0 h-full w-96 max-w-[92vw] border-l data-[state=open]:slide-in-from-right data-[state=closed]:slide-out-to-right",
} as const;

export function SheetContent({ className, children, side = "right", hideClose = false, ...props }:
  React.ComponentProps<typeof SheetPrimitive.Content> & { side?: keyof typeof sides; hideClose?: boolean }) {
  return (
    <SheetPrimitive.Portal>
      <SheetPrimitive.Overlay className="fixed inset-0 z-50 bg-overlay data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
      <SheetPrimitive.Content
        className={cn("fixed z-50 flex flex-col gap-4 overflow-y-auto border-border bg-card p-5 text-card-foreground shadow-2xl motion-safe:data-[state=open]:animate-in motion-safe:data-[state=closed]:animate-out", sides[side], className)}
        {...props}>
        {children}
        {!hideClose && (
          <SheetPrimitive.Close className="absolute right-4 top-4 rounded-lg p-1 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator cursor-pointer">
            <XIcon className="h-5 w-5" /><span className="sr-only">Close</span>
          </SheetPrimitive.Close>
        )}
      </SheetPrimitive.Content>
    </SheetPrimitive.Portal>
  );
}
export function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("flex flex-col gap-1 pr-8", className)} {...props} />;
}
export function SheetTitle({ className, ...props }: React.ComponentProps<typeof SheetPrimitive.Title>) {
  return <SheetPrimitive.Title className={cn("text-lg font-semibold", className)} {...props} />;
}
export function SheetDescription({ className, ...props }: React.ComponentProps<typeof SheetPrimitive.Description>) {
  return <SheetPrimitive.Description className={cn("text-sm text-muted-foreground", className)} {...props} />;
}
```

- [ ] **Step 3: Typecheck** — `npx -y pnpm@10.28.2 typecheck` — Expected: success. If `radix-ui` exports differ (`Slot.Root`, `Dialog`), check `node_modules/radix-ui/dist/index.d.ts` and adjust the import names only.

- [ ] **Step 4: Commit**

```bash
git add components/ui/button.tsx components/ui/sheet.tsx
git commit -m "feat(ui): shadcn Button and Sheet primitives"
```

---

### Task 5: Navigation shell around the legacy UI

**Files:**
- Create: `components/shell/use-hash-route.ts`, `components/shell/icons.tsx`, `components/shell/pill-dock.tsx`, `components/shell/desktop-rail.tsx`, `components/shell/everything-else.tsx`, `components/shell/ask-panel.tsx`, `components/shell/app-shell.tsx`
- Modify: `app/accounts/page.tsx`

**Interfaces:**
- Consumes: `TABS`, `EVERYTHING_ELSE`, `tabForHash`, `redirectFor`, `normaliseHash`, `type NavLink`, `type IconKey` (Task 2); `themeCookie`, `type ThemePreference` (Task 3); `Sheet*`, `Button` (Task 4); `cn` (Task 1).
- Produces: `AppShell({ userId, children })` default-free named export from `@/components/shell/app-shell`.

- [ ] **Step 1: `components/shell/use-hash-route.ts`**

```ts
"use client";
import { useCallback, useEffect, useState } from "react";
export function useHashRoute() {
  const [hash, setHash] = useState("");
  useEffect(() => {
    const update = () => setHash(location.hash);
    update();
    addEventListener("hashchange", update);
    return () => removeEventListener("hashchange", update);
  }, []);
  const navigate = useCallback((target: string) => {
    if (target && location.hash !== target) location.hash = target;
  }, []);
  return { hash, navigate };
}
```

- [ ] **Step 2: `components/shell/icons.tsx`**

```tsx
import { Home, Wallet, PieChart, CalendarClock, Sparkles, Menu, Search, Link2, FileText, Tags, Store, Lightbulb, Settings, LifeBuoy, LogOut, type LucideIcon } from "lucide-react";
import type { IconKey } from "@/lib/ui/nav-model";
export const ICONS: Record<IconKey, LucideIcon> = {
  home: Home, accounts: Wallet, spending: PieChart, bills: CalendarClock, ask: Sparkles, menu: Menu,
  search: Search, connections: Link2, statements: FileText, tags: Tags, merchants: Store,
  insights: Lightbulb, settings: Settings, help: LifeBuoy, signout: LogOut,
};
```

- [ ] **Step 3: `components/shell/pill-dock.tsx`**

```tsx
"use client";
import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import { TABS, type TabKey } from "@/lib/ui/nav-model";
import { cn } from "@/lib/utils";
import { ICONS } from "./icons";

export function PillDock({ active, onNavigate, onAsk }: { active: TabKey | null; onNavigate: (hash: string) => void; onAsk: () => void }) {
  const [open, setOpen] = useState<TabKey | null>(null);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(null); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [open]);
  const peek = TABS.find((t) => t.key === open);
  const AskIcon = ICONS.ask;
  return (
    <div className="xl:hidden">
      {peek && <button aria-label="Close menu" className="fixed inset-0 z-40 bg-overlay cursor-default" onClick={() => setOpen(null)} />}
      {peek && (
        <div role="menu" aria-label={peek.label} className="fixed inset-x-2 bottom-[84px] z-50 rounded-3xl border border-border bg-card px-4 py-1 text-card-foreground shadow-2xl motion-safe:animate-in motion-safe:slide-in-from-bottom-4 motion-safe:fade-in-0">
          {peek.peek.map((link, i) => (
            <button key={link.hash} role="menuitem" onClick={() => { setOpen(null); onNavigate(link.hash); }}
              className={cn("flex w-full items-center justify-between py-3 text-left text-sm cursor-pointer", i > 0 && "border-t border-border", i === 0 && "font-semibold text-primary")}>
              <span>{link.label}</span><ChevronRight className="h-4 w-4 text-muted-foreground" />
            </button>
          ))}
        </div>
      )}
      <nav aria-label="Sections" className="fixed inset-x-2 bottom-2 z-50 flex gap-1 rounded-[26px] border border-border bg-glass p-1.5 backdrop-blur-xl pb-[max(0.375rem,env(safe-area-inset-bottom))]">
        {TABS.map((tab) => {
          const Icon = ICONS[tab.icon];
          const lit = active === tab.key;
          return (
            <button key={tab.key} aria-current={lit ? "page" : undefined} aria-expanded={tab.peek.length ? open === tab.key : undefined}
              onClick={() => { if (!tab.peek.length) { setOpen(null); onNavigate(tab.hash); } else setOpen(open === tab.key ? null : tab.key); }}
              className={cn("relative flex flex-1 flex-col items-center gap-0.5 rounded-2xl py-1.5 text-[10px] text-muted-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator", lit && "font-semibold text-foreground")}>
              {lit && <span aria-hidden className="absolute -top-1.5 left-1/4 right-1/4 h-0.5 rounded-full bg-indicator" />}
              <Icon className="h-5 w-5" strokeWidth={lit ? 2.3 : 1.7} aria-hidden />{tab.label}
            </button>
          );
        })}
        <button onClick={() => { setOpen(null); onAsk(); }}
          className="flex flex-1 flex-col items-center gap-0.5 rounded-2xl bg-ask py-1.5 text-[10px] font-bold text-ask-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator">
          <AskIcon className="h-5 w-5" aria-hidden />Ask
        </button>
      </nav>
    </div>
  );
}
```

- [ ] **Step 4: `components/shell/desktop-rail.tsx`**

```tsx
"use client";
import { TABS, type TabKey } from "@/lib/ui/nav-model";
import { cn } from "@/lib/utils";
import { ICONS } from "./icons";

export function DesktopRail({ active, onNavigate, onMenu }: { active: TabKey | null; onNavigate: (hash: string) => void; onMenu: () => void }) {
  const MenuIcon = ICONS.menu;
  return (
    <nav aria-label="Sections" className="hidden xl:flex w-60 shrink-0 flex-col gap-1 border-r border-border bg-glass p-4 backdrop-blur-xl">
      <div className="mb-4 flex items-center gap-2 px-2 text-lg font-semibold"><img src="/assets/veloquid.svg" alt="" className="h-7 w-7" />Veloquid</div>
      {TABS.map((tab) => {
        const Icon = ICONS[tab.icon];
        const lit = active === tab.key;
        return (
          <div key={tab.key}>
            <button aria-current={lit ? "page" : undefined} onClick={() => onNavigate(tab.hash)}
              className={cn("relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-muted-foreground hover:bg-muted cursor-pointer", lit && "bg-muted font-semibold text-foreground")}>
              {lit && <span aria-hidden className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full bg-indicator" />}
              <Icon className="h-5 w-5" aria-hidden />{tab.label}
            </button>
            {lit && tab.peek.length > 0 && (
              <div className="ml-11 flex flex-col py-1">
                {tab.peek.map((l) => (
                  <button key={l.hash} onClick={() => onNavigate(l.hash)} className="py-1.5 text-left text-xs text-muted-foreground hover:text-foreground cursor-pointer">{l.label}</button>
                ))}
              </div>
            )}
          </div>
        );
      })}
      <button onClick={onMenu} className="mt-auto flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-muted-foreground hover:bg-muted cursor-pointer">
        <MenuIcon className="h-5 w-5" aria-hidden />Everything else
      </button>
    </nav>
  );
}
```

- [ ] **Step 5: `components/shell/everything-else.tsx`**

```tsx
"use client";
import { useState } from "react";
import { EVERYTHING_ELSE } from "@/lib/ui/nav-model";
import { themeCookie, type ThemePreference } from "@/lib/ui/theme";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { ICONS } from "./icons";

function applyTheme(pref: ThemePreference) {
  document.cookie = themeCookie(pref);
  const root = document.documentElement;
  root.classList.remove("dark", "light");
  if (pref !== "system") root.classList.add(pref);
  root.dataset.themePreference = pref;
}

export function EverythingElse({ open, onOpenChange, onNavigate, userId }: { open: boolean; onOpenChange: (v: boolean) => void; onNavigate: (hash: string) => void; userId: string }) {
  const [theme, setTheme] = useState<ThemePreference>(() =>
    typeof document === "undefined" ? "system" : ((document.documentElement.dataset.themePreference as ThemePreference) || "system"));
  const [error, setError] = useState("");
  async function signOut() {
    setError("");
    try {
      const r = await fetch("/api/auth/logout", { method: "POST", body: "{}", cache: "no-store", headers: { "Content-Type": "application/json", "X-Veloquid-Owner": userId } });
      if (!r.ok && r.status !== 401) throw new Error("Sign out failed. Try again.");
      location.replace("/login");
    } catch (e) { setError(e instanceof Error ? e.message : "Sign out failed. Try again."); }
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="xl:inset-y-0 xl:right-auto xl:left-60 xl:bottom-auto xl:h-full xl:w-80 xl:rounded-none xl:border-r">
        <SheetHeader><SheetTitle>Everything else</SheetTitle><SheetDescription>Veloquid · demo</SheetDescription></SheetHeader>
        <div className="flex flex-col">
          {EVERYTHING_ELSE.map((link) => {
            const Icon = ICONS[link.icon ?? "menu"];
            const out = link.icon === "signout";
            return (
              <button key={link.label} onClick={() => { if (out) void signOut(); else { onOpenChange(false); onNavigate(link.hash); } }}
                className={cn("flex items-center gap-3 rounded-xl px-2 py-3 text-left text-sm hover:bg-muted cursor-pointer", out && "text-[#ff4d8d]")}>
                <Icon className="h-5 w-5 text-muted-foreground" aria-hidden />{link.label}
              </button>
            );
          })}
        </div>
        {error && <p role="alert" className="text-sm text-[#ff4d8d]">{error}</p>}
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-xs uppercase tracking-wide text-muted-foreground">Appearance</legend>
          <div className="flex gap-1 rounded-xl bg-muted p-1">
            {(["system", "dark", "light"] as const).map((p) => (
              <button key={p} aria-pressed={theme === p} onClick={() => { setTheme(p); applyTheme(p); }}
                className={cn("flex-1 rounded-lg py-1.5 text-sm capitalize cursor-pointer", theme === p ? "bg-card font-semibold shadow" : "text-muted-foreground")}>{p}</button>
            ))}
          </div>
        </fieldset>
      </SheetContent>
    </Sheet>
  );
}
```

- [ ] **Step 6: `components/shell/ask-panel.tsx`**

```tsx
"use client";
import { Sparkles } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";

function AskBody() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-sm text-muted-foreground">
      <Sparkles className="h-8 w-8 text-ask" aria-hidden />
      <p className="font-semibold text-foreground">✦ Ask is coming soon</p>
      <p>The assistant arrives in a later stage of the redesign. For now, Money insights lives under Bills.</p>
    </div>
  );
}

export function AskPanel({ open, onOpenChange, desktopOpen }: { open: boolean; onOpenChange: (v: boolean) => void; desktopOpen: boolean }) {
  return (
    <>
      {desktopOpen && (
        <aside aria-label="Ask" className="hidden xl:flex w-80 shrink-0 flex-col border-l border-border bg-glass backdrop-blur-xl">
          <div className="flex items-center gap-2 border-b border-border p-4 font-semibold"><Sparkles className="h-4 w-4 text-ask" aria-hidden />Ask</div>
          <AskBody />
        </aside>
      )}
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="bottom" className="xl:hidden min-h-[50dvh]">
          <SheetHeader><SheetTitle>✦ Ask</SheetTitle><SheetDescription>Your money assistant</SheetDescription></SheetHeader>
          <AskBody />
        </SheetContent>
      </Sheet>
    </>
  );
}
```

- [ ] **Step 7: `components/shell/app-shell.tsx`**

```tsx
"use client";
import { useEffect, useState } from "react";
import { PanelRightClose, PanelRightOpen } from "lucide-react";
import { tabForHash, redirectFor } from "@/lib/ui/nav-model";
import { useHashRoute } from "./use-hash-route";
import { PillDock } from "./pill-dock";
import { DesktopRail } from "./desktop-rail";
import { EverythingElse } from "./everything-else";
import { AskPanel } from "./ask-panel";

export function AppShell({ userId, children }: { userId: string; children: React.ReactNode }) {
  const { hash, navigate } = useHashRoute();
  const [menu, setMenu] = useState(false);
  const [ask, setAsk] = useState(false);
  const [deskAsk, setDeskAsk] = useState(true);
  useEffect(() => {
    const r = hash ? redirectFor(hash) : null;
    if (!r) return;
    history.replaceState(null, "", location.pathname + location.search + r.hash);
    dispatchEvent(new HashChangeEvent("hashchange"));
    if (r.openMenu) setMenu(true);
  }, [hash]);
  const active = hash ? tabForHash(hash) : "home";
  return (
    <div className="vq-shell flex h-dvh overflow-hidden bg-background font-sans text-foreground">
      <DesktopRail active={active} onNavigate={navigate} onMenu={() => setMenu(true)} />
      <div className="relative flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-end gap-1 px-3 pt-2 xl:pt-3">
          <button aria-label="Everything else" onClick={() => setMenu(true)} className="rounded-lg p-2 text-muted-foreground hover:text-foreground xl:hidden cursor-pointer">☰</button>
          <button aria-label={deskAsk ? "Hide Ask panel" : "Show Ask panel"} onClick={() => setDeskAsk(!deskAsk)} className="hidden xl:inline-flex rounded-lg p-2 text-muted-foreground hover:text-foreground cursor-pointer">
            {deskAsk ? <PanelRightClose className="h-5 w-5" /> : <PanelRightOpen className="h-5 w-5" />}
          </button>
        </div>
        <div className="vq-content min-h-0 flex-1 overflow-hidden pb-[88px] xl:pb-0">{children}</div>
        <PillDock active={active} onNavigate={navigate} onAsk={() => setAsk(true)} />
      </div>
      <AskPanel open={ask} onOpenChange={setAsk} desktopOpen={deskAsk} />
      <EverythingElse open={menu} onOpenChange={setMenu} onNavigate={navigate} userId={userId} />
    </div>
  );
}
```

- [ ] **Step 8: Wrap the legacy UI in `app/accounts/page.tsx`**

Replace the return line with:

```tsx
  return (
    <AppShell userId={user.id}>
      <CompleteUi user={user} accounts={await readAccounts(user.id)} />
    </AppShell>
  );
```
and add `import { AppShell } from "@/components/shell/app-shell";` to the imports. Confirm `user.id` is the owner UUID: `grep -n "id" lib/server/auth.ts | head` (the legacy UI sends the same value as `X-Veloquid-Owner`).

- [ ] **Step 9: Run unit tests, typecheck and build**

Run: `node --test tests/ui-utils.test.mjs tests/ui-nav-model.test.mjs tests/ui-theme.test.mjs && npx -y pnpm@10.28.2 typecheck && npx -y pnpm@10.28.2 build`
Expected: all pass.

- [ ] **Step 10: Commit**

```bash
git add components/shell app/accounts/page.tsx
git commit -m "feat(ui): pill dock, desktop rail, Everything else and Ask shell around the legacy UI"
```

---

### Task 6: Deploy to gizmo and verify in the browser

**Files:** none new (fix-ups go into the files above, mainly `app/shell-legacy.css`).

- [ ] **Step 1: Run the existing suite locally** — `npx -y pnpm@10.28.2 test` (disposable Docker project; needs Docker running). Expected: all pass, same as before (the shell does not change APIs). If Docker is unavailable, record that and continue.

- [ ] **Step 2: Back up and deploy to the VM**

```bash
C=$(git rev-parse --short HEAD)
git archive $C | ssh -o BatchMode=yes veloquid@192.168.1.158 "cd ~/veloquid && tar -xf - && echo $C > .source-commit && node scripts/backup.mjs && node scripts/monzo-deployment.mjs deploy"
```
Expected: "Encrypted local backup created" then "Monzo connector deployed…". (`monzo-deployment.mjs deploy` keeps AI and Monzo enabled.)

- [ ] **Step 3: Browser check at phone and desktop sizes**

Using Playwright at `https://veloquid.hibbard3d.uk/` (the user signs in to Cloudflare Access and Veloquid), at 390×844 and 1440×900:
- Pill shows Home / Accounts / Spending / Bills / ✦ Ask; active tab has the teal line; Accounts/Spending/Bills open peeks; each peek link opens the right legacy screen; Escape and tapping outside close peeks.
- ☰ opens Everything else; each item opens its screen; Appearance switches System/Dark/Light and survives reload; Sign out returns to `/login`.
- Desktop: rail on the left with sub-links under the active tab; Ask panel on the right toggles; no pill.
- Legacy screens fill the content area, the old bottom nav and the Desktop/Phone switch are hidden, nothing is cut off behind the pill, account/transaction detail links still reload and Back correctly.
Fix any layout issue in `app/shell-legacy.css` (or the shell components), rebuild, redeploy, recheck.

- [ ] **Step 4: Commit fixes, push and open a draft PR**

```bash
git add -A app components lib tests
git commit -m "fix(ui): legacy host layout adjustments after browser check"   # only if there were fixes
git push -u origin feat/ui-redesign
gh pr create --draft --base main --head feat/ui-redesign --title "UI redesign stage 0: foundation shell" --body "Implements stage 0 of docs/superpowers/specs/2026-12-03-ui-redesign-design.md (plan: docs/superpowers/plans/2026-12-03-ui-redesign-stage-0-foundation.md).

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01HZ227BnjEjsrzkzdFMuaic"
```
