"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { buildTransactionTags, bulkTagTargets, postLedgerCommand } from "@/lib/client/ledger-command";
import { AddTransactionSheet } from "@/components/spending/add-transaction-sheet";
import { spendingForMonth, tagMap, uncategorisedCount } from "@/lib/home/spending";
import { dayHeading } from "@/lib/home/tidy";
import { monthLabel, monthRows, shiftMonth, type ListFilter } from "@/lib/spending/list";
import { buildReport } from "@/lib/spending/report";
import { monthSummary, signedText } from "@/lib/spending/tidy";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";
import { Money } from "@/components/tidy/money";
import { TxRow } from "@/components/tidy/tx-row";
import { DayHeading, Failed, h1Cls, Loading, pageCls, selectedRowCls } from "@/components/tidy/section";
import { fieldCls, moreCls, quietCls, TidyLink, Toggle } from "@/components/tidy/link";
import { cn } from "@/lib/utils";

// UI state only (no financial data), kept in memory so Back from a detail restores it.
const lastState: { month?: string; search: string; category: string; accountId: string; direction: "all" | "out" | "in" } = { search: "", category: "", accountId: "", direction: "all" };
/** Preselects the Account filter the next time Spending opens (e.g. "View all in Spending" from Account details). */
export function presetSpendingAccount(accountId: string) { lastState.accountId = accountId; lastState.search = ""; lastState.category = ""; lastState.direction = "all"; delete lastState.month; }
/** Opens Spending filtered to one tag/category for the current month (e.g. from a budget). */
export function presetSpendingCategory(category: string, month?: string) { lastState.category = category; lastState.search = ""; lastState.accountId = ""; lastState.direction = "all"; if (month) lastState.month = month; else delete lastState.month; }
/** Opens Spending searching for a merchant/description (e.g. from the Spend report), optionally in a given month. */
export function presetSpendingSearch(search: string, month?: string) { lastState.search = search; lastState.category = ""; lastState.accountId = ""; lastState.direction = "all"; if (month) lastState.month = month; else delete lastState.month; }
let pendingNote = "";
let noteListener: ((message: string) => void) | null = null;
/** One-shot status note shown the next time Spending renders (e.g. after a detail was already removed), or at once when the list is already showing beside the detail. */
export function setSpendingNote(message: string) { if (noteListener) noteListener(message); else pendingNote = message; }
const today = () => new Date().toLocaleDateString("en-CA");
const DIRECTIONS = [["all", "All"], ["out", "Out"], ["in", "In"]] as const;
const monthBtn = "inline-flex h-11 w-11 items-center justify-center rounded text-muted-foreground cursor-pointer hover:text-foreground disabled:cursor-not-allowed disabled:opacity-30";

export function SpendingScreen({ userId, data, state, error, stale = false, reload, onNavigate, onOpenTransaction, selectedId }: { userId: string; data?: WorkspaceData; stale?: boolean; state: "loading" | "ready" | "error"; error?: string; reload: () => void; onNavigate: (hash: string) => void; onOpenTransaction: (id: string) => void; selectedId?: string | null }) {
  const [flash0] = useState(() => { const m = pendingNote; pendingNote = ""; return m; });
  const [saved, setSaved] = useState("");
  useEffect(() => { noteListener = setSaved; return () => { if (noteListener === setSaved) noteListener = null; }; }, []);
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
    // Keep a category chosen elsewhere (e.g. from a budget) selectable even when this month has none of it.
    if (category && !categories.includes(category)) categories.push(category);
    const totals = buildReport({ transactions: data.transactions, tags, month, span: 1 });
    return {
      spend: spendingForMonth({ ...base, month }),
      prev: spendingForMonth({ ...base, month: shiftMonth(month, -1) }),
      inMinor: totals.inMinor, outMinor: totals.outMinor,
      groups: monthRows({ transactions: data.transactions, tags, accounts: data.accounts, month, filter }),
      categories, monthHasRows: all.length > 0,
      toSort: uncategorisedCount(data.transactions),
    };
  }, [data, month, search, category, accountId, direction]);

  if (state === "error") return <Failed message={error} retry={reload} />;
  if (!data || !view) return <Loading label="Loading your spending" />;

  const { spend, prev, groups } = view;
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
    if (res.status === 409) { setTagging(false); exitSelect(); setSaved("Transactions changed elsewhere, so you're seeing the latest. Check and try again."); reload(); return; }
    setTagError(res.message);
  }
  const changeMonth = (n: number) => { setMonth(shiftMonth(month, n)); setCategory(""); };
  const t = today();

  return (
    <div className={cn(pageCls, "@container")}>
      <header className="flex items-center justify-between gap-4">
        <h1 className={h1Cls}>Spending</h1>
        <button type="button" onClick={() => setAdding("transaction")} className={cn(moreCls, "font-medium")}>Add</button>
      </header>
      <nav aria-label="Spending tools" className="mt-1 flex flex-wrap items-center gap-x-5">
        {view.toSort > 0 && <button type="button" onClick={() => onNavigate("#quicktag")} className={moreCls}>{view.toSort} to sort</button>}
        <button type="button" onClick={() => onNavigate("#budgets")} className={quietCls}>Budgets</button>
        <button type="button" onClick={() => onNavigate("#reports")} className={quietCls}>Spend report</button>
        <button type="button" onClick={() => onNavigate("#dashboardoptions")} className={quietCls}>Choose categories</button>
        <button type="button" onClick={() => onNavigate("#statementplaceholder")} className={quietCls}>Import statement</button>
        <button type="button" aria-pressed={selecting} onClick={() => (selecting ? exitSelect() : setSelecting(true))} className={quietCls}>{selecting ? "Done selecting" : "Select"}</button>
      </nav>
      {flash && <p role="status" className="m-0 mt-2 text-base text-muted-foreground">{flash}</p>}
      {stale && <p role="status" className="m-0 mt-2 text-[13px] text-muted-foreground">Couldn&rsquo;t refresh, showing your last update.</p>}

      <div className="mt-6 flex items-center gap-1">
        <button type="button" aria-label="Previous month" onClick={() => changeMonth(-1)} className={monthBtn}><ChevronLeft aria-hidden className="h-5 w-5" /></button>
        <p aria-live="polite" className="m-0 min-w-0 text-center text-[17px] font-medium">{monthLabel(month)}</p>
        <button type="button" aria-label="Next month" disabled={month >= current} onClick={() => changeMonth(1)} className={monthBtn}><ChevronRight aria-hidden className="h-5 w-5" /></button>
      </div>
      <p className="m-0 mt-2 max-w-[40ch] text-[17px] leading-snug">{monthSummary(month, spend.totalMinor, prev.totalMinor)}</p>
      <dl className="m-0 mt-3 flex flex-wrap gap-x-7 gap-y-2 text-[15px] text-muted-foreground">
        <div><dt>In</dt><dd className={cn("m-0 text-[17px] font-medium", view.inMinor > 0n ? "text-money-in" : "text-foreground")}><Money minor={view.inMinor} sign /></dd></div>
        <div><dt>Out</dt><dd className="m-0 text-[17px] font-medium text-foreground"><Money minor={-view.outMinor} /></dd></div>
      </dl>

      <div role="search" aria-label="Filter transactions" className="mt-8 grid grid-cols-[minmax(0,1fr)] items-end gap-x-5 gap-y-1 @lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <label className="min-w-0"><span className="sr-only">Search</span>
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or category" className={fieldCls} /></label>
        <label className="min-w-0"><span className="sr-only">Account</span>
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className={fieldCls}><option value="">All accounts</option>{data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        <label className="min-w-0"><span className="sr-only">Category</span>
          <select value={category} onChange={(e) => setCategory(e.target.value)} className={fieldCls}><option value="">All categories</option>{view.categories.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-6">
        <Toggle label="Direction" value={direction} options={DIRECTIONS} onChange={setDirection} />
        {filtered && <TidyLink onClick={clear}>Clear</TidyLink>}
      </div>

      {selecting && (
        <div role="region" aria-label="Bulk tagging" className="sticky top-0 z-10 -mx-5 mt-4 flex flex-wrap items-center gap-x-5 bg-background/95 px-5 py-1 backdrop-blur">
          <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-base"><input type="checkbox" checked={allSelected} disabled={visibleIds.length === 0} onChange={(e) => setSelected(e.target.checked ? new Set([...selected, ...visibleIds]) : new Set([...selected].filter((id) => !visibleIds.includes(id))))} className="h-5 w-5 accent-[var(--accent)]" />Select all {visibleIds.length} shown</label>
          <span role="status" className="text-base text-muted-foreground">{target.ids.length} selected</span>
          <TidyLink className="ml-auto" disabled={target.ids.length === 0 || target.tooMany} onClick={() => { setTagError(""); tagAttempt.current = null; setTagging(true); }}>Tag selected</TidyLink>
          {target.tooMany && <p role="alert" className="m-0 w-full text-sm text-danger">Select at most 1,000 transactions at a time.</p>}
        </div>
      )}

      <div className="mt-8">
        {groups.length === 0 ? (
          <div className="py-2">
            <p className="m-0 text-base text-muted-foreground">{view.monthHasRows ? "Nothing matches these filters." : `No transactions in ${monthLabel(month)} yet. Use Add to record one.`}</p>
            {filtered && <TidyLink onClick={clear}>Clear filters</TidyLink>}
          </div>
        ) : groups.map((g, gi) => (
          <div key={g.date}>
            <DayHeading first={gi === 0} total={signedText(g.netMinor)}>{dayHeading(g.date, t)}</DayHeading>
            <ul className="m-0 list-none p-0">
              {g.rows.map((r) => (
                <li key={r.id} className="flex items-center gap-1">
                  {selecting && <label className="flex h-11 w-9 shrink-0 cursor-pointer items-center justify-start"><input type="checkbox" aria-label={`Select ${r.name}`} checked={selected.has(r.id)} onChange={() => toggle(r.id)} className="h-5 w-5 accent-[var(--accent)]" /></label>}
                  <TxRow data-tx-id={r.id} aria-current={r.id === selectedId ? "true" : undefined} className={r.id === selectedId ? selectedRowCls : undefined} onClick={() => (selecting ? toggle(r.id) : onOpenTransaction(r.id))} name={r.name} amountMinor={r.amountMinor}
                    detail={[r.category, r.accountName, ...r.tags].filter(Boolean).join(", ")} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <Dialog open={tagging} onOpenChange={(o) => { if (!tagBusy) setTagging(o); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Tag {target.ids.length} transaction{target.ids.length === 1 ? "" : "s"}</DialogTitle><DialogDescription>Choose a tag. This marks them as manually tagged.</DialogDescription></DialogHeader>
          <ul className="m-0 flex max-h-[50vh] list-none flex-col overflow-y-auto p-0">{tagList.map((g) => (
            <li key={g.id}><button type="button" disabled={tagBusy} onClick={() => bulkTag(g.id)} className="flex min-h-[44px] w-full items-center gap-3 rounded px-1 text-left text-base cursor-pointer hover:text-accent disabled:opacity-60">
              <i aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: g.color }} /><span className="flex-1 truncate">{g.name}</span></button></li>))}</ul>
          {tagError && <p role="alert" className="text-sm text-danger">{tagError}</p>}
          <DialogFooter><TidyLink tone="muted" disabled={tagBusy} onClick={() => setTagging(false)} className="text-base">Cancel</TidyLink></DialogFooter>
        </DialogContent>
      </Dialog>
      <AddTransactionSheet ledgerVersion={data.ledgerVersion} userId={userId} accounts={data.accounts} tags={[...tagMap(data.customTags).values()]} open={adding !== null} onOpenChange={(o) => { if (!o) setAdding(null); }}
        onSaved={(m) => { setSaved(m); reload(); }} onConflict={() => { setSaved("Transactions changed elsewhere, so you're seeing the latest. Check and try again."); reload(); }} />    </div>
  );
}
