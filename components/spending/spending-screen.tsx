"use client";
import { useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Card, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { buildTransactionTags, bulkTagTargets, postLedgerCommand } from "@/lib/client/ledger-command";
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
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [tagging, setTagging] = useState(false);
  const [tagBusy, setTagBusy] = useState(false);
  const [tagError, setTagError] = useState("");
  const tagAttempt = useRef<{ body: string; key: string } | null>(null);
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
  const visibleIds = groups.flatMap((g) => g.rows.map((r) => r.id));
  const target = bulkTagTargets(selected, visibleIds);
  const allSelected = visibleIds.length > 0 && target.ids.length === visibleIds.length;
  const toggle = (id: string) => setSelected((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const exitSelect = () => { setSelecting(false); setSelected(new Set()); };
  const tagList = [...tagMap(data.customTags).values()];
  async function bulkTag(tagId: string) {
    if (tagBusy || target.tooMany || target.ids.length === 0) return;
    setTagBusy(true); setTagError("");
    const body = buildTransactionTags(target.ids, tagId, data!.ledgerVersion);
    const text = JSON.stringify(body);
    const key = tagAttempt.current?.body === text ? tagAttempt.current.key : crypto.randomUUID();
    tagAttempt.current = { body: text, key };
    const res = await postLedgerCommand(userId, body, key);
    setTagBusy(false);
    if (res.ok) { tagAttempt.current = null; setTagging(false); setSaved(`Tag changed on ${target.ids.length} transaction${target.ids.length === 1 ? "" : "s"}.`); exitSelect(); reload(); return; }
    if (res.status === 400 || res.status === 401 || res.status === 409) tagAttempt.current = null;
    if (res.status === 409) { setTagging(false); exitSelect(); setSaved("Transactions changed elsewhere — showing the latest. Check and try again."); reload(); return; }
    setTagError(res.message);
  }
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
        <button type="button" aria-pressed={selecting} onClick={() => (selecting ? exitSelect() : setSelecting(true))} className={linkCls}>{selecting ? "Done selecting" : "Select"}</button>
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

      {selecting && (
        <div role="region" aria-label="Bulk tagging" className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card p-2">
          <label className="flex min-h-[44px] cursor-pointer items-center gap-2 px-1 text-sm"><input type="checkbox" checked={allSelected} disabled={visibleIds.length === 0} onChange={(e) => setSelected(e.target.checked ? new Set([...selected, ...visibleIds]) : new Set([...selected].filter((id) => !visibleIds.includes(id))))} className="h-5 w-5" />Select all {visibleIds.length} shown</label>
          <span role="status" className="text-sm text-muted-foreground">{target.ids.length} selected</span>
          <button type="button" disabled={target.ids.length === 0 || target.tooMany} onClick={() => { setTagError(""); tagAttempt.current = null; setTagging(true); }} className={`${linkCls} ml-auto disabled:cursor-not-allowed disabled:opacity-50`}>Tag selected</button>
          {target.tooMany && <p role="alert" className="w-full text-xs text-danger">Select at most 1,000 transactions at a time.</p>}
        </div>
      )}
      {groups.length === 0 ? (
        <Card className="text-center"><p className="text-sm">{view.monthHasRows ? "Nothing matches these filters" : `No transactions in ${monthLabel(month)} — add one with + Add`}</p>
          {filtered && <button type="button" onClick={clear} className={`mt-2 min-h-[44px] rounded-xl text-sm font-semibold text-primary cursor-pointer ${focus}`}>Clear filters</button>}</Card>
      ) : groups.map((g) => (
        <Card key={g.date}>
          <div className="flex items-baseline justify-between"><CardTitle>{g.label}</CardTitle><span className="tabular text-xs text-muted-foreground">{signed(g.netMinor.toString())}</span></div>
          <ul className="m-0 list-none p-0">
            {g.rows.map((r) => (
              <li key={r.id} className="flex items-center">
                {selecting && <label className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center"><input type="checkbox" aria-label={`Select ${r.name}`} checked={selected.has(r.id)} onChange={() => toggle(r.id)} className="h-5 w-5" /></label>}
                <button type="button" data-tx-id={r.id} onClick={() => (selecting ? toggle(r.id) : onOpenTransaction(r.id))} className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl py-2 text-left cursor-pointer hover:bg-muted ${focus}`}>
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
      <Dialog open={tagging} onOpenChange={(o) => { if (!tagBusy) setTagging(o); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Tag {target.ids.length} transaction{target.ids.length === 1 ? "" : "s"}</DialogTitle><DialogDescription>Choose a tag. This marks them as manually tagged.</DialogDescription></DialogHeader>
          <ul className="m-0 flex max-h-[50vh] list-none flex-col overflow-y-auto p-0">{tagList.map((g) => (
            <li key={g.id}><button type="button" disabled={tagBusy} onClick={() => bulkTag(g.id)} className={`flex min-h-[44px] w-full items-center gap-2 rounded-xl px-2 text-left text-sm cursor-pointer hover:bg-muted disabled:opacity-60 ${focus}`}>
              <i aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: g.color }} /><span className="flex-1 truncate">{g.name}</span></button></li>))}</ul>
          {tagError && <p role="alert" className="text-sm text-danger">{tagError}</p>}
          <DialogFooter><button type="button" disabled={tagBusy} onClick={() => setTagging(false)} className={`min-h-[44px] flex-1 rounded-xl border border-border text-sm cursor-pointer disabled:opacity-60 ${focus}`}>Cancel</button></DialogFooter>
        </DialogContent>
      </Dialog>
      <AddTransactionSheet ledgerVersion={data.ledgerVersion} userId={userId} accounts={data.accounts} tags={[...tagMap(data.customTags).values()]} open={adding !== null} onOpenChange={(o) => { if (!o) setAdding(null); }}
        onSaved={(m) => { setSaved(m); reload(); }} onConflict={() => { setSaved("Transactions changed elsewhere — showing the latest. Check and try again."); reload(); }} />
    </div>
  );
}
