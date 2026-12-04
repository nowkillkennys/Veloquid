"use client";
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Card, CardTitle } from "@/components/ui/card";
import { AddTransactionSheet } from "@/components/spending/add-transaction-sheet";
import { formatMinor } from "@/lib/home/money";
import { spendingForMonth, tagMap, uncategorisedCount } from "@/lib/home/spending";
import { monthLabel, monthRows, shiftMonth, type ListFilter } from "@/lib/spending/list";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";

// UI state only (no financial data), kept in memory so Back from a detail restores it.
const lastState: { month?: string; search: string; category: string; accountId: string; direction: "all" | "out" | "in" } = { search: "", category: "", accountId: "", direction: "all" };
/** Preselects the Account filter the next time Spending opens (e.g. "View all in Spending" from Account details). */
export function presetSpendingAccount(accountId: string) { lastState.accountId = accountId; lastState.search = ""; lastState.category = ""; lastState.direction = "all"; delete lastState.month; }
/** Opens Spending filtered to one tag/category for the current month (e.g. from a budget). */
export function presetSpendingCategory(category: string, month?: string) { lastState.category = category; lastState.search = ""; lastState.accountId = ""; lastState.direction = "all"; if (month) lastState.month = month; else delete lastState.month; }
/** Opens Spending searching for a merchant/description (e.g. from the Spend report), optionally in a given month. */
export function presetSpendingSearch(search: string, month?: string) { lastState.search = search; lastState.category = ""; lastState.accountId = ""; lastState.direction = "all"; if (month) lastState.month = month; else delete lastState.month; }
let pendingNote = "";
/** One-shot status note shown the next time Spending renders (e.g. after a detail was already removed). */
export function setSpendingNote(message: string) { pendingNote = message; }
const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator";
const linkCls = `inline-flex min-h-[44px] items-center rounded-xl border border-border px-3 text-sm font-medium cursor-pointer hover:bg-muted ${focus}`;
const fieldCls = `min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-sm ${focus}`;
const today = () => new Date().toLocaleDateString("en-CA");
const signed = (m: string) => (BigInt(m) > 0n ? `+${formatMinor(m)}` : formatMinor(m));

export function SpendingScreen({ userId, data, state, error, stale = false, reload, onNavigate, onOpenTransaction }: { userId: string; data?: WorkspaceData; stale?: boolean; state: "loading" | "ready" | "error"; error?: string; reload: () => void; onNavigate: (hash: string) => void; onOpenTransaction: (id: string) => void }) {
  const [flash0] = useState(() => { const m = pendingNote; pendingNote = ""; return m; });
  const [saved, setSaved] = useState("");
  const [adding, setAdding] = useState<"transaction" | "transfer" | null>(null);
  const flash = saved || flash0;
  const current = today().slice(0, 7);
  const [month, setMonthRaw] = useState(lastState.month ?? current);
  const [search, setSearchRaw] = useState(lastState.search);
  const [category, setCategoryRaw] = useState(lastState.category);
  const [accountId, setAccountIdRaw] = useState(lastState.accountId);
  const [direction, setDirectionRaw] = useState<"all" | "out" | "in">(lastState.direction);
  const setMonth = (v: string) => { lastState.month = v; setMonthRaw(v); };
  const setSearch = (v: string) => { lastState.search = v; setSearchRaw(v); };
  const setCategory = (v: string) => { lastState.category = v; setCategoryRaw(v); };
  const setAccountId = (v: string) => { lastState.accountId = v; setAccountIdRaw(v); };
  const setDirection = (v: "all" | "out" | "in") => { lastState.direction = v; setDirectionRaw(v); };

  const view = useMemo(() => {
    if (!data) return null;
    const tags = tagMap(data.customTags);
    const base = { transactions: data.transactions, tags, dashboardTagIds: data.dashboardTagIds };
    const filter: ListFilter = { search, direction, ...(category ? { category } : {}), ...(accountId ? { accountId } : {}) };
    const all = monthRows({ transactions: data.transactions, tags, accounts: data.accounts, month });
    const categories = [...new Set(all.flatMap((g) => g.rows.map((r) => r.category)))].sort();
    return {
      spend: spendingForMonth({ ...base, month }),
      prev: spendingForMonth({ ...base, month: shiftMonth(month, -1) }),
      groups: monthRows({ transactions: data.transactions, tags, accounts: data.accounts, month, filter }),
      categories, monthHasRows: all.length > 0,
      toSort: uncategorisedCount(data.transactions),
    };
  }, [data, month, search, category, accountId, direction]);

  if (state === "error") return (
    <div className="p-6 text-center"><p role="alert" className="mb-3 text-sm">{error}</p>
      <button onClick={reload} className={`min-h-[44px] rounded-xl border border-border px-4 py-2 text-sm cursor-pointer ${focus}`}>Try again</button></div>
  );
  if (!data || !view) return <div role="status" aria-label="Loading your spending" aria-busy="true" className="space-y-3 p-4">{[0, 1, 2].map((i) => <div key={i} className="h-32 animate-pulse rounded-3xl bg-muted motion-reduce:animate-none" />)}</div>;

  const { spend, prev, groups } = view;
  const diff = spend.totalMinor - prev.totalMinor;
  const filtered = search.trim() !== "" || category !== "" || accountId !== "" || direction !== "all";
  const clear = () => { setSearch(""); setCategory(""); setAccountId(""); setDirection("all"); };
  const changeMonth = (n: number) => { setMonth(shiftMonth(month, n)); setCategory(""); };

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3 p-4">
      <h1 className="text-lg font-semibold">Spending</h1>
      <nav aria-label="Spending tools" className="flex flex-wrap gap-2">
        <button type="button" onClick={() => onNavigate("#quicktag")} className={linkCls}>Sort uncategorised{view.toSort > 0 && <span className="tabular ml-2 rounded-full bg-primary px-2 text-xs text-primary-foreground"><span aria-hidden>{view.toSort}</span><span className="sr-only">{view.toSort} to sort</span></span>}</button>
        <button type="button" onClick={() => onNavigate("#budgets")} className={linkCls}>Budgets</button>
        <button type="button" onClick={() => onNavigate("#reports")} className={linkCls}>Spend report</button>
        <button type="button" onClick={() => onNavigate("#dashboardoptions")} className={linkCls}>Choose categories</button>
        <button type="button" onClick={() => setAdding("transaction")} className={`${linkCls} bg-primary text-primary-foreground hover:bg-primary`}>+ Add</button>
        <button type="button" onClick={() => onNavigate("#statementplaceholder")} className={linkCls}>Import statement</button>
      </nav>
      {flash && <p role="status" className="text-sm text-muted-foreground">{flash}</p>}
      {stale && <p role="status" className="text-xs text-muted-foreground">Couldn&rsquo;t refresh — showing your last update</p>}

      <div className="flex items-center justify-between">
        <button type="button" aria-label="Previous month" onClick={() => changeMonth(-1)} className={`inline-flex h-11 w-11 items-center justify-center rounded-xl cursor-pointer hover:bg-muted ${focus}`}><ChevronLeft className="h-5 w-5" aria-hidden /></button>
        <p aria-live="polite" className="text-sm font-semibold">{monthLabel(month)}</p>
        <button type="button" aria-label="Next month" disabled={month >= current} onClick={() => changeMonth(1)} className={`inline-flex h-11 w-11 items-center justify-center rounded-xl cursor-pointer hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40 ${focus}`}><ChevronRight className="h-5 w-5" aria-hidden /></button>
      </div>

      <Card>
        <CardTitle>Spent in {monthLabel(month)}</CardTitle>
        <p className="tabular text-2xl font-semibold">{formatMinor(spend.totalMinor)}</p>
        <p className="text-xs text-muted-foreground">{diff === 0n ? `Same as all of ${monthLabel(shiftMonth(month, -1))}` : `${formatMinor(diff < 0n ? -diff : diff)} ${diff < 0n ? "less" : "more"} than all of ${monthLabel(shiftMonth(month, -1))}`}</p>
        {spend.categories.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No spending in this month</p> : (
          <ul className="m-0 mt-2 list-none p-0 text-sm">
            {spend.categories.slice(0, 6).map((c) => (
              <li key={c.name}>
                <button type="button" aria-pressed={category === c.name} onClick={() => setCategory(category === c.name ? "" : c.name)} className={`flex min-h-[44px] w-full items-center gap-2 rounded-xl px-1 text-left cursor-pointer hover:bg-muted ${focus}`}>
                  <i aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c.color }} />
                  <span className="flex-1 truncate">{c.name}</span>
                  <span className="tabular font-semibold">{formatMinor(c.minor)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <h2 className="sr-only">Filters</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs text-muted-foreground sm:col-span-2">Search<input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or category" className={`mt-1 ${fieldCls}`} /></label>
          <label className="text-xs text-muted-foreground">Category
            <select value={category} onChange={(e) => setCategory(e.target.value)} className={`mt-1 ${fieldCls}`}><option value="">All categories</option>{view.categories.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
          <label className="text-xs text-muted-foreground">Account
            <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className={`mt-1 ${fieldCls}`}><option value="">All accounts</option>{data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Direction" className="inline-flex overflow-hidden rounded-xl border border-border">
            {([["all", "All"], ["out", "Out"], ["in", "In"]] as const).map(([v, l]) => (
              <button key={v} type="button" aria-pressed={direction === v} onClick={() => setDirection(v)} className={`min-h-[44px] px-4 text-sm cursor-pointer ${focus} ${direction === v ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>{l}</button>
            ))}
          </div>
          {filtered && <button type="button" onClick={clear} className={`min-h-[44px] rounded-xl px-3 text-sm font-semibold text-primary cursor-pointer ${focus}`}>Clear</button>}
        </div>
      </Card>

      {groups.length === 0 ? (
        <Card className="text-center"><p className="text-sm">{view.monthHasRows ? "Nothing matches these filters" : `No transactions in ${monthLabel(month)} — add one with + Add`}</p>
          {filtered && <button type="button" onClick={clear} className={`mt-2 min-h-[44px] rounded-xl text-sm font-semibold text-primary cursor-pointer ${focus}`}>Clear filters</button>}</Card>
      ) : groups.map((g) => (
        <Card key={g.date}>
          <div className="flex items-baseline justify-between"><CardTitle>{g.label}</CardTitle><span className="tabular text-xs text-muted-foreground">{signed(g.netMinor.toString())}</span></div>
          <ul className="m-0 list-none p-0">
            {g.rows.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => onOpenTransaction(r.id)} className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl py-2 text-left cursor-pointer hover:bg-muted ${focus}`}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{r.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{[r.category, r.accountName, ...r.tags].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="tabular shrink-0 text-sm font-semibold">{signed(r.amountMinor)}</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      ))}
      <AddTransactionSheet ledgerVersion={data.ledgerVersion} userId={userId} accounts={data.accounts} tags={[...tagMap(data.customTags).values()]} open={adding !== null} onOpenChange={(o) => { if (!o) setAdding(null); }}
        onSaved={(m) => { setSaved(m); reload(); }} onConflict={() => { setSaved("Transactions changed elsewhere — showing the latest. Check and try again."); reload(); }} />
    </div>
  );
}
