# UI Redesign Stage 1 — Home Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the legacy Dashboard with a new React Home screen: Balance After Bills hero with payday countdown, spending this month by category (vs last month), next bills, and a Tidy-up card — computed from saved data with exactly the legacy rules.

**Architecture:** Read-only. A client data hook fetches the existing `GET /api/ledger`, `GET /api/planner` and `GET /api/preferences` (header `X-Veloquid-Owner`). Pure TypeScript modules in `lib/home/` compute every figure (ported 1:1 from the legacy rules in `ui/analytics-bridge.js`, `ui/ledger-bridge.js`, `ui/quick-tag.js`, `ui/recurring.js`) and are unit-tested. `AppShell` shows `HomeScreen` when the route is `#dashboard`; the legacy renderer stays mounted but hidden there. No server, API, schema or saving changes.

**Tech Stack:** Next.js 16.4.6, React 19.3.1, TypeScript, Tailwind v4 tokens from stage 0, shadcn conventions, lucide-react. Tests: `node:test` + `tests/helpers/load-ts.mjs`.

**Spec:** `docs/superpowers/specs/2026-12-03-ui-redesign-design.md` (§1 Home, §3 visual system, §4 Balance After Bills definition, build order item 1).

## Global Constraints

- Work in `/Users/daniel/veloquid/.claude/worktrees/cloudflare-access-handover` on branch `feat/ui-redesign` (continues PR #2). Never edit `/Users/daniel/veloquid` directly.
- `npx -y pnpm@10.28.2` for typecheck/build; afterwards `git checkout -- next-env.d.ts tsconfig.json`. If git reports "Bad CPU type", use `/usr/bin/git`.
- Read-only feature: do not change `/api/*`, server modules, encryption, schema, review gates, Monzo or banking code. Never read `.local/`.
- CSP: no inline `<script>`, no external URLs/fonts.
- Money is integer pence (`bigint` / decimal strings) — never floats for totals. Display: `£1,234.56`, true minus sign `−` (U+2212), tabular numerals; debts shown as `−£`, red only for overdue/over budget.
- Balance After Bills (spec §4) = sum of `signedMinor` of included current accounts (`kind === "current"`, `included !== false`, no `parentAccountId`) − unpaid planned outgoings (`amountMinor < 0`, `paid === false`) dated from today up to (not including) the next payday, whose `account` is `null` or one of those current accounts. Payday = earliest upcoming of: unpaid positive planner event, or detected recurring income (legacy detector). No payday → use a 30-day window and say so.
- Spending this month must equal the legacy dashboard `spend()` total for the same data and dashboard tag selection (rules quoted in Task 1).
- Theme tokens (stage 0): `bg-background text-foreground bg-card text-card-foreground bg-muted text-muted-foreground border-border bg-hero text-hero-foreground bg-ask text-primary text-danger tabular`. Works in light and dark.
- Commits end with:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01HZ227BnjEjsrzkzdFMuaic` (naming the actual model is acceptable).

## File Structure

| File | Responsibility |
|---|---|
| `lib/home/types.ts` (new) | Shapes of the API data Home reads |
| `lib/home/money.ts` (new) | `formatMinor`, `sumMinor` |
| `lib/home/spending.ts` (new) | Tag names/colours, `categoryOf`, `spendingForMonth`, `uncategorisedCount` |
| `lib/home/recurring.ts` (new) | Port of the legacy recurring detector |
| `lib/home/bills.ts` (new) | `nextPayday`, `upcomingBills`, `balanceAfterBills` |
| `components/home/use-home-data.ts` (new) | Fetch ledger/planner/preferences, loading/error/refresh |
| `components/home/home-screen.tsx` (new) | Home layout + cards |
| `components/ui/card.tsx` (new) | shadcn Card |
| `components/shell/app-shell.tsx` (modify) | Show Home on `#dashboard`, hide legacy there |
| `tests/home-money.test.mjs`, `tests/home-spending.test.mjs`, `tests/home-recurring.test.mjs`, `tests/home-bills.test.mjs` (new) | Unit tests |

---

### Task 1: Money and spending rules

**Files:** Create `lib/home/types.ts`, `lib/home/money.ts`, `lib/home/spending.ts`; Test `tests/home-money.test.mjs`, `tests/home-spending.test.mjs`.

**Interfaces — Produces:**
- `types.ts`: `LedgerTx`, `TagLike`, `PlannerEvent`, `HomeAccount` (below).
- `money.ts`: `formatMinor(minor: bigint | string): string`, `sumMinor(values: (bigint|string)[]): bigint`.
- `spending.ts`: `BUILTIN_TAGS: readonly TagLike[]`, `tagMap(custom: TagLike[]): Map<string, TagLike>`, `categoryOf(tx: LedgerTx, tags: Map<string, TagLike>): string`, `spendingForMonth(input: { transactions: LedgerTx[]; tags: Map<string, TagLike>; dashboardTagIds: string[]; month: string }): { totalMinor: bigint; categories: { name: string; color: string; minor: bigint }[] }`, `uncategorisedCount(transactions: LedgerTx[]): number`.

Legacy rules being ported (verbatim intent):
- Category (`ui/ledger-bridge.js`): uncategorised pot movement (`bankMovement.kind==="pot_transfer"` and `tagId==="uncategorised"`) → `"Pot transfer"`; else the tag's name; unknown → `"Uncategorised"`.
- Built-in tags: `tag-0` Income `#fdc05c`, `tag-1` Home `#f47d3d`, `tag-2` Groceries `#ceda4a`, `tag-3` Transport `#c764a5`, `tag-4` Bills `#4bb3dc`, `tag-5` Eating out `#f14f90`, `tag-6` Shopping `#fa9fc3`, `uncategorised` Uncategorised `#999999`. Custom tags come from the ledger's `tagSet.tags` (`{id,name,color}`).
- Refund (`ui/analytics-bridge.js`): `amount > 0 && !transferId && !excludeFromReports && category ∉ {Income, Uncategorised, Pot transfer}`.
- Spend total for a month: rows with `date` starting with the month, `!transferId`, `!excludeFromReports`, category in the names of `dashboardTagIds`, and (`amount < 0` or refund); total = −Σ amountMinor (refunds reduce it). Per-category = −Σ per category, keep only `> 0`, sort descending.
- Uncategorised to sort (`ui/quick-tag.js`): `tagId==="uncategorised" && !manualTag && !transferId && !bankMovement && !excludeFromReports`.

- [ ] **Step 1: Write the failing tests**

`tests/home-money.test.mjs`:
```js
import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {formatMinor,sumMinor}=loadTs('lib/home/money.ts');
test('formats pence with £, grouping and a true minus sign',()=>{
  assert.equal(formatMinor(123456n),'£1,234.56');
  assert.equal(formatMinor('-2500'),'−£25.00');
  assert.equal(formatMinor(5n),'£0.05');
  assert.equal(formatMinor(0n),'£0.00');
  assert.equal(formatMinor('-100000000'),'−£1,000,000.00');
});
test('sums decimal strings and bigints exactly',()=>{
  assert.equal(sumMinor(['10','-3',7n]),14n);
  assert.equal(sumMinor([]),0n);
});
```

`tests/home-spending.test.mjs`:
```js
import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {BUILTIN_TAGS,tagMap,categoryOf,spendingForMonth,uncategorisedCount}=loadTs('lib/home/spending.ts');
const tx=(o)=>({id:o.id||Math.random().toString(36),name:o.name||'X',date:o.date||'2026-12-05',amountMinor:String(o.amountMinor),account:null,tagId:o.tagId||'uncategorised',...o});
const tags=tagMap([{id:'c1',name:'Gambling',color:'#123456'}]);
const all=[...BUILTIN_TAGS.map(t=>t.id),'c1'];
test('builtin tag ids and names',()=>{
  assert.deepEqual(BUILTIN_TAGS.map(t=>t.name),['Income','Home','Groceries','Transport','Bills','Eating out','Shopping','Uncategorised']);
  assert.equal(tags.get('c1').name,'Gambling');
});
test('categoryOf maps pot movements, tags and unknown ids',()=>{
  assert.equal(categoryOf(tx({amountMinor:-500,bankMovement:{kind:'pot_transfer',potName:'Rent'}}),tags),'Pot transfer');
  assert.equal(categoryOf(tx({amountMinor:-500,tagId:'tag-2',bankMovement:{kind:'pot_transfer',potName:'Rent'}}),tags),'Groceries');
  assert.equal(categoryOf(tx({amountMinor:-500,tagId:'nope'}),tags),'Uncategorised');
});
test('spending follows the legacy dashboard rules',()=>{
  const rows=[
    tx({amountMinor:-2000,tagId:'tag-2'}),                       // groceries 20.00
    tx({amountMinor:500,tagId:'tag-2'}),                         // refund −5.00
    tx({amountMinor:-1000,tagId:'c1'}),                          // gambling 10.00
    tx({amountMinor:-700,tagId:'tag-5',excludeFromReports:true}),// excluded
    tx({amountMinor:-900,tagId:'tag-3',transferId:'t1'}),        // transfer
    tx({amountMinor:-300,tagId:'tag-1',date:'2026-11-30'}),      // other month
    tx({amountMinor:250000,tagId:'tag-0'}),                      // income, not refund
    tx({amountMinor:-400,bankMovement:{kind:'pot_transfer',potName:'Rent'}}), // pot transfer (counted only if selected)
  ];
  const r=spendingForMonth({transactions:rows,tags,dashboardTagIds:all,month:'2026-12'});
  assert.equal(r.totalMinor,2500n); // 2000-500+1000 ; pot transfer not a selected name
  assert.deepEqual(r.categories.map(c=>[c.name,c.minor]),[['Groceries',1500n],['Gambling',1000n]]);
  assert.equal(r.categories[1].color,'#123456');
  const only=spendingForMonth({transactions:rows,tags,dashboardTagIds:['tag-2'],month:'2026-12'});
  assert.equal(only.totalMinor,1500n);
});
test('uncategorised count uses the Sort-uncategorised eligibility',()=>{
  const rows=[tx({amountMinor:-1}),tx({amountMinor:-1,manualTag:true}),tx({amountMinor:-1,transferId:'x'}),tx({amountMinor:-1,bankMovement:{kind:'pot_transfer',potName:'P'}}),tx({amountMinor:-1,excludeFromReports:true}),tx({amountMinor:-1,tagId:'tag-1'})];
  assert.equal(uncategorisedCount(rows),1);
});
```

- [ ] **Step 2: Run to verify they fail** — `node --test tests/home-money.test.mjs tests/home-spending.test.mjs` → FAIL (modules missing).

- [ ] **Step 3: Implement**

`lib/home/types.ts`:
```ts
export interface LedgerTx {
  id: string; name: string; date: string; amountMinor: string; account: string | null; tagId: string;
  excludeFromReports?: boolean; transferId?: string; manualTag?: boolean;
  bankMovement?: { kind: "pot_transfer"; potName: string; potAccountId?: string };
}
export interface TagLike { id: string; name: string; color?: string }
export interface PlannerEvent { id: string; name: string; amountMinor: string; date: string; account: string | null; paid: boolean }
export interface HomeAccount { id: string; name: string; provider: string; kind: string; signedMinor: string; included?: boolean; parentAccountId?: string }
```

`lib/home/money.ts`:
```ts
export function sumMinor(values: (bigint | string)[]): bigint {
  return values.reduce<bigint>((total, v) => total + BigInt(v), 0n);
}
export function formatMinor(minor: bigint | string): string {
  const value = BigInt(minor), abs = value < 0n ? -value : value;
  const pounds = (abs / 100n).toLocaleString("en-GB"), pence = String(abs % 100n).padStart(2, "0");
  return `${value < 0n ? "−" : ""}£${pounds}.${pence}`;
}
```

`lib/home/spending.ts`:
```ts
import type { LedgerTx, TagLike } from "./types";
export const BUILTIN_TAGS: readonly TagLike[] = [
  { id: "tag-0", name: "Income", color: "#fdc05c" },
  { id: "tag-1", name: "Home", color: "#f47d3d" },
  { id: "tag-2", name: "Groceries", color: "#ceda4a" },
  { id: "tag-3", name: "Transport", color: "#c764a5" },
  { id: "tag-4", name: "Bills", color: "#4bb3dc" },
  { id: "tag-5", name: "Eating out", color: "#f14f90" },
  { id: "tag-6", name: "Shopping", color: "#fa9fc3" },
  { id: "uncategorised", name: "Uncategorised", color: "#999999" },
];
const FALLBACK = ["#fdc05c","#f47d3d","#ceda4a","#c764a5","#4bb3dc","#f14f90","#fa9fc3","#38c4a1","#1fb174","#2d6fb3"];
const safe = (c: string | undefined, i: number) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c : FALLBACK[i % FALLBACK.length]);
export function tagMap(custom: TagLike[]): Map<string, TagLike> {
  const map = new Map<string, TagLike>();
  [...BUILTIN_TAGS, ...custom].forEach((t, i) => map.set(t.id, { id: t.id, name: t.name, color: safe(t.color, i) }));
  return map;
}
const isPot = (t: LedgerTx) => t.bankMovement?.kind === "pot_transfer" && t.tagId === "uncategorised";
export function categoryOf(t: LedgerTx, tags: Map<string, TagLike>): string {
  return isPot(t) ? "Pot transfer" : tags.get(t.tagId)?.name ?? "Uncategorised";
}
const NOT_REFUND = new Set(["Income", "Uncategorised", "Pot transfer"]);
export function spendingForMonth(input: { transactions: LedgerTx[]; tags: Map<string, TagLike>; dashboardTagIds: string[]; month: string }) {
  const names = new Set(input.dashboardTagIds.map((id) => input.tags.get(id)?.name).filter(Boolean) as string[]);
  const colour = new Map([...input.tags.values()].map((t) => [t.name, t.color ?? "#999999"]));
  const groups = new Map<string, bigint>();
  let totalMinor = 0n;
  for (const t of input.transactions) {
    if (!t.date.startsWith(input.month) || t.transferId || t.excludeFromReports) continue;
    const category = categoryOf(t, input.tags), amount = BigInt(t.amountMinor);
    if (!names.has(category)) continue;
    const refund = amount > 0n && !NOT_REFUND.has(category);
    if (!(amount < 0n || refund)) continue;
    totalMinor -= amount;
    groups.set(category, (groups.get(category) ?? 0n) - amount);
  }
  const categories = [...groups].filter(([, m]) => m > 0n)
    .map(([name, minor]) => ({ name, minor, color: colour.get(name) ?? "#999999" }))
    .sort((a, b) => (b.minor > a.minor ? 1 : b.minor < a.minor ? -1 : 0));
  return { totalMinor, categories };
}
export function uncategorisedCount(transactions: LedgerTx[]): number {
  return transactions.filter((t) => t.tagId === "uncategorised" && !t.manualTag && !t.transferId && !t.bankMovement && !t.excludeFromReports).length;
}
```

- [ ] **Step 4: Run tests** — PASS.
- [ ] **Step 5: Commit** — `git add lib/home tests/home-money.test.mjs tests/home-spending.test.mjs && git commit -m "feat(home): money formatting and legacy-equivalent spending rules"`

---

### Task 2: Recurring detector, payday and Balance After Bills

**Files:** Create `lib/home/recurring.ts`, `lib/home/bills.ts`; Test `tests/home-recurring.test.mjs`, `tests/home-bills.test.mjs`.

**Interfaces:**
- Consumes: `LedgerTx`, `PlannerEvent`, `HomeAccount` (Task 1), `sumMinor`.
- Produces: `recurring.ts`: `interface RecurringItem { name: string; amountMinor: string; frequency: "Monthly"|"Fortnightly"|"Weekly"; gapDays: number; next: string; account: string|null; count: number; direction: "in"|"out" }`, `detectRecurring(transactions: LedgerTx[], plannedNames: string[]): RecurringItem[]`, `merchantOf(name: string): string`, `normalName(v: string): string`.
  `bills.ts`: `addDays(date: string, n: number): string`, `daysBetween(from: string, to: string): number`, `nextPayday(input:{ today: string; events: PlannerEvent[]; recurring: RecurringItem[] }): { date: string; name: string; source: "planner"|"detected" } | null`, `upcomingBills(events: PlannerEvent[], today: string, limit: number): PlannerEvent[]`, `balanceAfterBills(input:{ accounts: HomeAccount[]; events: PlannerEvent[]; today: string; until: string }): { availableMinor: bigint; billsMinor: bigint; afterMinor: bigint; billsCount: number }` (`billsMinor` is negative or 0n).

Legacy detector (`ui/recurring.js`) ported exactly: skip `transferId`, `bankMovement`, `excludeFromReports`, zero amounts; group by `normalName(merchantOf(name))` + direction; need ≥2 distinct dates; gaps between distinct dates; `gap = median(gaps)`; Monthly if 26≤gap≤35 and all gaps 20–40; Fortnightly if 13≤gap≤15 and all 12–16; Weekly if ≥3 dates, 6≤gap≤8 and all 5–9; skip if any |amount| > typical×1.25 or < typical×0.75 (typical = median |amount|); skip names already planned; `next = lastDate + gap`.

- [ ] **Step 1: Write failing tests**

`tests/home-recurring.test.mjs`:
```js
import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {detectRecurring,merchantOf,normalName}=loadTs('lib/home/recurring.ts');
const tx=(name,date,amountMinor,extra={})=>({id:name+date,name,date,amountMinor:String(amountMinor),account:'a1',tagId:'uncategorised',...extra});
test('merchantOf drops trailing location/reference tokens',()=>{
  assert.equal(merchantOf('TESCO STORES 3245 GBR'),'TESCO STORES');
  assert.equal(normalName('  Tesco—Stores '),'tesco stores');
});
test('detects monthly outgoings and fortnightly income; ignores planned and noisy groups',()=>{
  const rows=[
    tx('NETFLIX','2026-09-03',-1099),tx('NETFLIX','2026-10-03',-1099),tx('NETFLIX','2026-11-03',-1099),
    tx('DWP ESA','2026-11-11',25040),tx('DWP ESA','2026-11-25',25040),
    tx('GYM','2026-10-01',-2000),tx('GYM','2026-11-01',-5000),            // amount varies too much
    tx('RENT','2026-10-01',-2000),tx('RENT','2026-11-01',-2000),          // already planned
    tx('POT','2026-10-01',-100,{bankMovement:{kind:'pot_transfer',potName:'P'}}),tx('POT','2026-11-01',-100,{bankMovement:{kind:'pot_transfer',potName:'P'}}),
  ];
  const found=detectRecurring(rows,['Rent']);
  assert.deepEqual(found.map(f=>[f.name,f.frequency,f.direction,f.next,f.amountMinor]),[
    ['NETFLIX','Monthly','out','2026-12-04','-1099'],
    ['DWP ESA','Fortnightly','in','2026-12-09','25040'],
  ].sort((a,b)=>a[3].localeCompare(b[3])));
});
```
(Netflix: gaps 30 and 31 → median 30.5 → next = 2026-11-03 + 30.5 days; implement `next` as in legacy: `new Date((day(last)+gap)*86400000).toISOString().slice(0,10)` with `day(d)=Date.parse(d+'T12:00:00Z')/86400000` → 2026-12-04. DWP: gap 14 → 2026-12-09.)

`tests/home-bills.test.mjs`:
```js
import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {addDays,daysBetween,nextPayday,upcomingBills,balanceAfterBills}=loadTs('lib/home/bills.ts');
const ev=(id,date,amountMinor,extra={})=>({id,name:id,date,amountMinor:String(amountMinor),account:null,paid:false,...extra});
test('date helpers',()=>{ assert.equal(addDays('2026-12-30',3),'2027-01-02'); assert.equal(daysBetween('2026-12-03','2026-12-09'),6); });
test('payday prefers the earliest upcoming income from planner or detector, rolling overdue detections forward',()=>{
  const events=[ev('Salary','2026-12-20',100000),ev('Old','2026-12-01',5000),ev('Paid income','2026-12-05',5000,{paid:true})];
  const recurring=[{name:'DWP ESA',amountMinor:'25040',frequency:'Fortnightly',gapDays:14,next:'2026-11-25',account:null,count:3,direction:'in'}];
  assert.deepEqual(nextPayday({today:'2026-12-03',events,recurring}),{date:'2026-12-09',name:'DWP ESA',source:'detected'});
  assert.deepEqual(nextPayday({today:'2026-12-03',events,recurring:[]}),{date:'2026-12-20',name:'Salary',source:'planner'});
  assert.equal(nextPayday({today:'2026-12-03',events:[],recurring:[]}),null);
});
test('upcoming bills are unpaid outgoings from today, soonest first',()=>{
  const events=[ev('B','2026-12-10',-100),ev('A','2026-12-04',-200),ev('Past','2026-12-01',-1),ev('Paid','2026-12-05',-1,{paid:true}),ev('In','2026-12-06',500)];
  assert.deepEqual(upcomingBills(events,'2026-12-03',2).map(e=>e.id),['A','B']);
});
test('balance after bills: included current accounts minus bills before payday on those accounts',()=>{
  const accounts=[
    {id:'cur',name:'Monzo',provider:'Monzo',kind:'current',signedMinor:'128640'},
    {id:'pot',name:'Rent',provider:'Monzo',kind:'savings',signedMinor:'64000',parentAccountId:'cur'},
    {id:'off',name:'Old',provider:'X',kind:'current',signedMinor:'99999',included:false},
    {id:'card',name:'Capital One',provider:'Capital One',kind:'credit_card',signedMinor:'-25000'},
  ];
  const events=[ev('Rent','2026-12-05',-2000),ev('Energy','2026-12-08',-6400,{account:'cur'}),ev('After','2026-12-09',-100),ev('Card','2026-12-06',-500,{account:'card'}),ev('Paid','2026-12-04',-999,{paid:true})];
  assert.deepEqual(balanceAfterBills({accounts,events,today:'2026-12-03',until:'2026-12-09'}),{availableMinor:128640n,billsMinor:-8400n,afterMinor:120240n,billsCount:2});
});
```

- [ ] **Step 2: Run to verify they fail.**

- [ ] **Step 3: Implement**

`lib/home/recurring.ts`:
```ts
import type { LedgerTx } from "./types";
export interface RecurringItem { name: string; amountMinor: string; frequency: "Monthly" | "Fortnightly" | "Weekly"; gapDays: number; next: string; account: string | null; count: number; direction: "in" | "out" }
export const normalName = (v: string) => v.normalize("NFKC").toLocaleLowerCase("en-GB").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
export function merchantOf(name: string): string {
  const words = name.trim().split(/\s+/);
  while (words.length > 1 && /^(gbr|gb|uk|[\d#*\/-]+)$/i.test(words.at(-1)!)) words.pop();
  return words.join(" ").slice(0, 80);
}
const day = (d: string) => Date.parse(d + "T12:00:00Z") / 86400000;
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export function detectRecurring(transactions: LedgerTx[], plannedNames: string[]): RecurringItem[] {
  const groups = new Map<string, { merchant: string; rows: LedgerTx[] }>();
  for (const t of transactions) {
    const amount = Number(t.amountMinor);
    if (t.transferId || t.bankMovement || t.excludeFromReports || !amount) continue;
    const merchant = merchantOf(t.name);
    if (merchant.length < 2) continue;
    const key = normalName(merchant) + (amount < 0 ? "|out" : "|in");
    const g = groups.get(key) ?? { merchant, rows: [] };
    g.rows.push(t); groups.set(key, g);
  }
  const planned = new Set(plannedNames.map(normalName)), out: RecurringItem[] = [];
  for (const g of groups.values()) {
    const rows = g.rows.sort((a, b) => a.date.localeCompare(b.date)), dates = [...new Set(rows.map((r) => r.date))];
    if (dates.length < 2) continue;
    const gaps = dates.slice(1).map((d, i) => day(d) - day(dates[i])), gap = median(gaps);
    let frequency: RecurringItem["frequency"] | null = null;
    if (gap >= 26 && gap <= 35 && gaps.every((x) => x >= 20 && x <= 40)) frequency = "Monthly";
    else if (gap >= 13 && gap <= 15 && gaps.every((x) => x >= 12 && x <= 16)) frequency = "Fortnightly";
    else if (dates.length >= 3 && gap >= 6 && gap <= 8 && gaps.every((x) => x >= 5 && x <= 9)) frequency = "Weekly";
    if (!frequency) continue;
    const amounts = rows.map((r) => Math.abs(Number(r.amountMinor))), typical = median(amounts);
    if (Math.max(...amounts) > typical * 1.25 || Math.min(...amounts) < typical * 0.75) continue;
    if (planned.has(normalName(g.merchant))) continue;
    const last = rows.at(-1)!, next = new Date((day(last.date) + gap) * 86400000).toISOString().slice(0, 10);
    const outgoing = Number(last.amountMinor) < 0;
    out.push({ name: g.merchant.slice(0, 60), amountMinor: String(Math.round(outgoing ? -typical : typical)), frequency, gapDays: gap, next, account: last.account, count: dates.length, direction: outgoing ? "out" : "in" });
  }
  return out.sort((a, b) => a.next.localeCompare(b.next));
}
```

`lib/home/bills.ts`:
```ts
import type { HomeAccount, PlannerEvent } from "./types";
import type { RecurringItem } from "./recurring";
import { sumMinor } from "./money";
const DAY = 86400000, at = (d: string) => Date.parse(d + "T12:00:00Z");
export const addDays = (date: string, n: number) => new Date(at(date) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((at(to) - at(from)) / DAY);
export function nextPayday(input: { today: string; events: PlannerEvent[]; recurring: RecurringItem[] }) {
  const options: { date: string; name: string; source: "planner" | "detected" }[] = [];
  for (const e of input.events) if (!e.paid && BigInt(e.amountMinor) > 0n && e.date >= input.today) options.push({ date: e.date, name: e.name, source: "planner" });
  for (const r of input.recurring) {
    if (r.direction !== "in") continue;
    let date = r.next, guard = 0;
    while (date < input.today && guard++ < 60) date = addDays(date, Math.max(1, Math.round(r.gapDays)));
    options.push({ date, name: r.name, source: "detected" });
  }
  options.sort((a, b) => a.date.localeCompare(b.date) || (a.source === "planner" ? -1 : 1));
  return options[0] ?? null;
}
export function upcomingBills(events: PlannerEvent[], today: string, limit: number): PlannerEvent[] {
  return events.filter((e) => !e.paid && BigInt(e.amountMinor) < 0n && e.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date)).slice(0, limit);
}
export function balanceAfterBills(input: { accounts: HomeAccount[]; events: PlannerEvent[]; today: string; until: string }) {
  const current = input.accounts.filter((a) => a.kind === "current" && a.included !== false && !a.parentAccountId);
  const ids = new Set(current.map((a) => a.id));
  const bills = input.events.filter((e) => !e.paid && BigInt(e.amountMinor) < 0n && e.date >= input.today && e.date < input.until && (e.account === null || ids.has(e.account)));
  const availableMinor = sumMinor(current.map((a) => a.signedMinor)), billsMinor = sumMinor(bills.map((e) => e.amountMinor));
  return { availableMinor, billsMinor, afterMinor: availableMinor + billsMinor, billsCount: bills.length };
}
```

- [ ] **Step 4: Run tests** — `node --test tests/home-recurring.test.mjs tests/home-bills.test.mjs` → PASS. If the Netflix `next` assertion differs, re-derive it with the legacy formula and fix the test expectation, not the formula (it must match legacy).
- [ ] **Step 5: Commit** — `feat(home): recurring detector port, payday and balance after bills`

---

### Task 3: Home data hook and screen

**Files:** Create `components/ui/card.tsx`, `components/home/use-home-data.ts`, `components/home/home-screen.tsx`.

**Interfaces:**
- Consumes: Task 1–2 functions; `cn`; tokens.
- Produces: `useHomeData(userId: string, active: boolean): { state: "loading"|"ready"|"error"; data?: HomeData; error?: string; reload: () => void }` where `HomeData = { transactions: LedgerTx[]; customTags: TagLike[]; accounts: HomeAccount[]; events: PlannerEvent[]; dashboardTagIds: string[] }`; `HomeScreen({ userId, onNavigate }: { userId: string; onNavigate: (hash: string) => void })`.

- [ ] **Step 1: Confirm response shapes.** Read `app/api/ledger/route.ts`+`lib/server/ledger.ts` (`readLedger` → `{ version, transactions, accounts, tagSet:{tags} }`), `app/api/planner/route.ts`+`lib/server/planner.ts` (`readPlanner` → `{ events, ... }`), `app/api/preferences/route.ts`+`lib/server/preferences.ts` (GET → find where `dashboardTagIds` lives, e.g. `data.dashboardTagIds`). Adjust the mapping in Step 3 to the real shapes; report what you found.

- [ ] **Step 2: `components/ui/card.tsx`**
```tsx
import * as React from "react";
import { cn } from "@/lib/utils";
export function Card({ className, ...props }: React.ComponentProps<"section">) {
  return <section className={cn("rounded-3xl border border-border bg-card p-4 text-card-foreground", className)} {...props} />;
}
export function CardTitle({ className, ...props }: React.ComponentProps<"h2">) {
  return <h2 className={cn("mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground", className)} {...props} />;
}
```

- [ ] **Step 3: `components/home/use-home-data.ts`**
```ts
"use client";
import { useCallback, useEffect, useState } from "react";
import type { HomeAccount, LedgerTx, PlannerEvent, TagLike } from "@/lib/home/types";
export interface HomeData { transactions: LedgerTx[]; customTags: TagLike[]; accounts: HomeAccount[]; events: PlannerEvent[]; dashboardTagIds: string[] }
async function get(path: string, userId: string) {
  const r = await fetch(path, { cache: "no-store", headers: { "X-Veloquid-Owner": userId } });
  if (r.status === 401) { location.replace("/login"); throw new Error("Signed out"); }
  if (!r.ok) throw new Error("Couldn't load your money summary. Try again.");
  return r.json();
}
export function useHomeData(userId: string, active: boolean) {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [data, setData] = useState<HomeData>();
  const [error, setError] = useState<string>();
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  useEffect(() => {
    if (!active) return;
    let alive = true;
    setState((s) => (s === "ready" ? s : "loading"));
    Promise.all([get("/api/ledger", userId), get("/api/planner", userId), get("/api/preferences", userId)])
      .then(([ledger, planner, prefs]) => {
        if (!alive) return;
        setData({
          transactions: ledger.transactions ?? [],
          customTags: ledger.tagSet?.tags ?? [],
          accounts: ledger.accounts ?? [],
          events: planner.events ?? [],
          dashboardTagIds: prefs.data?.dashboardTagIds ?? prefs.dashboardTagIds ?? [],
        });
        setState("ready");
      })
      .catch((e) => { if (alive) { setError(e instanceof Error ? e.message : String(e)); setState("error"); } });
    return () => { alive = false; };
  }, [userId, active, tick]);
  return { state, data, error, reload };
}
```
(Adjust the field paths in `setData` to the shapes found in Step 1.)

- [ ] **Step 4: `components/home/home-screen.tsx`**
```tsx
"use client";
import { useMemo } from "react";
import { ChevronRight, CalendarClock, Sparkles, Tags } from "lucide-react";
import { Card, CardTitle } from "@/components/ui/card";
import { formatMinor } from "@/lib/home/money";
import { spendingForMonth, tagMap, uncategorisedCount } from "@/lib/home/spending";
import { detectRecurring } from "@/lib/home/recurring";
import { addDays, balanceAfterBills, daysBetween, nextPayday, upcomingBills } from "@/lib/home/bills";
import { useHomeData } from "./use-home-data";

const today = () => new Date().toLocaleDateString("en-CA"); // local YYYY-MM-DD
const monthOf = (d: string) => d.slice(0, 7);
const prevMonth = (m: string) => { const [y, mo] = m.split("-").map(Number); return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`; };
const shortDate = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const greeting = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; };

function Link({ label, onClick }: { label: string; onClick: () => void }) {
  return <button onClick={onClick} className="mt-2 flex w-full items-center justify-between rounded-xl py-1 text-sm font-semibold text-primary cursor-pointer">{label}<ChevronRight className="h-4 w-4" aria-hidden /></button>;
}

export function HomeScreen({ userId, onNavigate }: { userId: string; onNavigate: (hash: string) => void }) {
  const { state, data, error, reload } = useHomeData(userId, true);
  const view = useMemo(() => {
    if (!data) return null;
    const t = today(), tags = tagMap(data.customTags);
    const month = spendingForMonth({ transactions: data.transactions, tags, dashboardTagIds: data.dashboardTagIds, month: monthOf(t) });
    const last = spendingForMonth({ transactions: data.transactions, tags, dashboardTagIds: data.dashboardTagIds, month: prevMonth(monthOf(t)) });
    const recurring = detectRecurring(data.transactions, data.events.map((e) => e.name));
    const payday = nextPayday({ today: t, events: data.events, recurring });
    const until = payday?.date ?? addDays(t, 30);
    return {
      t, month, last, payday, until,
      balance: balanceAfterBills({ accounts: data.accounts, events: data.events, today: t, until }),
      bills: upcomingBills(data.events, t, 3),
      toSort: uncategorisedCount(data.transactions),
      toPlan: recurring.length,
      accountName: (id: string | null) => data.accounts.find((a) => a.id === id)?.name,
    };
  }, [data]);

  if (state === "error") return (
    <div className="p-6 text-center"><p role="alert" className="mb-3 text-sm">{error}</p>
      <button onClick={reload} className="rounded-xl border border-border px-4 py-2 text-sm cursor-pointer">Try again</button></div>
  );
  if (!view) return <div className="space-y-3 p-4" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="h-32 animate-pulse rounded-3xl bg-muted motion-reduce:animate-none" />)}</div>;

  const { balance, payday, month, last } = view;
  const days = payday ? daysBetween(view.t, payday.date) : null;
  const ratio = balance.availableMinor > 0n ? Math.max(0, Math.min(100, Number((balance.afterMinor * 100n) / balance.availableMinor))) : 0;
  const diff = month.totalMinor - last.totalMinor;
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3 p-4 xl:grid xl:grid-cols-2 xl:items-start">
      <p className="text-lg font-semibold xl:col-span-2">{greeting()}</p>
      <section aria-label="Balance after bills" className="rounded-3xl bg-hero p-5 text-hero-foreground xl:col-span-2">
        <p className="text-xs font-medium uppercase tracking-wide opacity-80">Balance after bills</p>
        <p className="tabular my-1 text-4xl font-bold">{formatMinor(balance.afterMinor)}</p>
        <div className="flex flex-wrap justify-between gap-2 text-sm opacity-90">
          <span>{formatMinor(-balance.billsMinor)} in {balance.billsCount} bill{balance.billsCount === 1 ? "" : "s"} {payday ? "before payday" : "in the next 30 days"}</span>
          <span>{payday ? (days === 0 ? `Payday today · ${payday.name}` : `Payday in ${days} day${days === 1 ? "" : "s"} · ${payday.name}`) : "No payday found yet"}</span>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-black/20"><i className="block h-full rounded-full bg-hero-foreground" style={{ width: `${ratio}%` }} /></div>
        <p className="mt-2 text-xs opacity-80">From {formatMinor(balance.availableMinor)} in your included current accounts.</p>
      </section>

      <Card aria-label="Spending this month">
        <CardTitle>Spending this month</CardTitle>
        <p className="tabular text-2xl font-semibold">{formatMinor(month.totalMinor)}</p>
        <p className="text-xs text-muted-foreground">{diff === 0n ? "Same as last month" : `${formatMinor(diff < 0n ? -diff : diff)} ${diff < 0n ? "less" : "more"} than last month so far`}</p>
        {month.categories.length > 0 && (
          <div className="my-3 flex h-2.5 overflow-hidden rounded-full" role="img" aria-label="Spending split by category">
            {month.categories.map((c) => <i key={c.name} style={{ flex: Number(c.minor), background: c.color }} />)}
          </div>
        )}
        <ul className="text-sm">
          {month.categories.slice(0, 4).map((c) => (
            <li key={c.name} className="flex justify-between py-1"><span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} />{c.name}</span><span className="tabular">{formatMinor(c.minor)}</span></li>
          ))}
          {month.categories.length === 0 && <li className="py-1 text-muted-foreground">No spending recorded this month yet.</li>}
        </ul>
        <Link label="All spending" onClick={() => onNavigate("#transactions")} />
      </Card>

      <Card aria-label="Next bills">
        <CardTitle>Next bills</CardTitle>
        <ul className="text-sm">
          {view.bills.map((b) => (
            <li key={b.id} className="flex justify-between gap-2 py-1.5"><span className="min-w-0"><span className="block truncate">{b.name}</span><span className="text-xs text-muted-foreground">{shortDate(b.date)}{view.accountName(b.account) ? ` · ${view.accountName(b.account)}` : ""}</span></span><span className="tabular shrink-0">{formatMinor(b.amountMinor)}</span></li>
          ))}
          {view.bills.length === 0 && <li className="py-1 text-muted-foreground">No upcoming bills in your planner.</li>}
        </ul>
        <Link label="All bills & budgets" onClick={() => onNavigate("#planner")} />
      </Card>

      {(view.toSort > 0 || view.toPlan > 0) && (
        <Card aria-label="Tidy up" className="xl:col-span-2">
          <CardTitle>Tidy up</CardTitle>
          {view.toSort > 0 && <button onClick={() => onNavigate("#quicktag")} className="flex w-full items-center gap-3 py-2 text-left text-sm cursor-pointer"><Tags className="h-5 w-5 text-primary" aria-hidden /><span className="flex-1">{view.toSort} transaction{view.toSort === 1 ? "" : "s"} to sort</span><ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden /></button>}
          {view.toPlan > 0 && <button onClick={() => onNavigate("#suggestions")} className="flex w-full items-center gap-3 py-2 text-left text-sm cursor-pointer"><CalendarClock className="h-5 w-5 text-primary" aria-hidden /><span className="flex-1">{view.toPlan} repeating payment{view.toPlan === 1 ? "" : "s"} to plan</span><ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden /></button>}
        </Card>
      )}
      <p className="flex items-center gap-1 text-xs text-muted-foreground xl:col-span-2"><Sparkles className="h-3.5 w-3.5 text-ask" aria-hidden />AI insights arrive in a later stage.</p>
    </div>
  );
}
```

- [ ] **Step 4b: Respect "Hide balances" and show freshness (amendment, user-reviewed 2026-12-03).**
  - The legacy header's £ button (`#privacy`) toggles a saved preference `hidden` ("Hide balances"). Read it in `useHomeData` (`hidden: Boolean(prefs.data?.hidden ?? prefs.hidden)` — confirm the path in Step 1) and add `hidden: boolean` to `HomeData`.
  - In `HomeScreen`, keep `const [masked, setMasked] = useState<boolean | null>(null)`; effective `hide = masked ?? data.hidden`. Wrap every amount with `const show = (m: bigint | string) => (hide ? "£••••" : formatMinor(m))` (hero, spending total/diff/categories, bills). Add a small icon button in the greeting row (lucide `Eye`/`EyeOff`, `aria-pressed={hide}`, label "Hide balances"/"Show balances") that sets `setMasked(!hide)` and, so the choice is saved by the existing legacy code path, calls `document.getElementById("privacy")?.click()` (the legacy button stays in the hidden legacy DOM and persists the preference). Don't add a new API call.
  - Freshness: under the hero's "From … included current accounts" line, if any included current account has `balanceObservedAt` (add `balanceObservedAt?: string` to `HomeAccount`), show "Balances updated <relative time>" using the most recent value (e.g. "5 min ago", "2 h ago", "3 Dec"). Add a pure helper `relativeTime(iso: string, now: Date): string` in `lib/home/money.ts` with a unit test in `tests/home-money.test.mjs` (`<1 min` → "just now", 5 min → "5 min ago", 2 h → "2 h ago", >24 h → "3 Dec").
- [ ] **Step 5: Typecheck** — `npx -y pnpm@10.28.2 typecheck` → success.
- [ ] **Step 6: Commit** — `feat(home): Home screen with balance after bills, spending, bills and tidy-up`

---

### Task 4: Show Home in the shell

**Files:** Modify `components/shell/app-shell.tsx`.

**Interfaces:** Consumes `HomeScreen` (Task 3), `normaliseHash` (stage 0 nav-model).

- [ ] **Step 1:** In `AppShell`, compute `const onHome = hash !== "" && normaliseHash(hash) === "#dashboard";`. Render, inside the content column, `{onHome && <div className="min-h-0 flex-1 overflow-y-auto pb-[88px] xl:pb-0"><HomeScreen userId={userId} onNavigate={navigate} /></div>}` and give the existing `.vq-content` wrapper `className={cn("vq-content min-h-0 flex-1 overflow-hidden pb-[88px] xl:pb-0", onHome && "hidden")}` so the legacy renderer stays mounted (state preserved) but is not shown on Home. Import `cn` and `normaliseHash`.
- [ ] **Step 2:** Unit tests (`node --test tests/ui-*.test.mjs tests/home-*.test.mjs`), typecheck and build pass.
- [ ] **Step 3: Commit** — `feat(home): show the new Home on #dashboard inside the shell`

---

### Task 5: Verify and deploy (controller)

- [ ] Run the existing suite: `npx -y pnpm@10.28.2 test` (disposable Docker project).
- [ ] Browser check on a disposable stack (synthetic fixture user, `127.0.0.1:13033`) at 390/1024/1440px, light and dark: Home renders (empty states), cards link to the right legacy screens, Back returns to Home, no layout overlap with pill/rail.
- [ ] Back up and deploy to gizmo (`node scripts/backup.mjs && node scripts/monzo-deployment.mjs deploy`), push, update PR #2.
- [ ] With the user signed in on gizmo (saved demo data, user decision 2026-12-03): compare Home's "Spending this month" with the legacy Spend report/dashboard figure for the same month and dashboard tags; they must match.
