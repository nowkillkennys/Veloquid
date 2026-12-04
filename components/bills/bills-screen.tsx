"use client";
import { useMemo, useRef, useState } from "react";
import { CalendarClock, Lightbulb, Plus } from "lucide-react";
import { Card, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PaydaySheet } from "@/components/bills/payday-sheet";
import { effectivePayday } from "@/lib/bills/payday";
import { PredictionSheet, SelectionSheet } from "@/components/bills/prediction-sheet";
import { buildPaid, buildRemove, draftableTransactions, groupByDate, projection, SCOPES, transactionDraft, visibleEvents, type PredictionInput, type Scope } from "@/lib/bills/model";
import { postPlanner } from "@/lib/client/planner-command";
import { addDays, daysBetween, nextPayday } from "@/lib/home/bills";
import { formatMinor } from "@/lib/home/money";
import { detectRecurring } from "@/lib/home/recurring";
import type { PlannerEvent } from "@/lib/home/types";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";

const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator";
const btn = `inline-flex min-h-[44px] items-center justify-center rounded-xl border border-border px-4 text-sm font-medium cursor-pointer hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50 ${focus}`;
const today = () => new Date().toLocaleDateString("en-CA");
const day = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function Spark({ points }: { points: bigint[] }) {
  const nums = points.map(Number), min = Math.min(...nums), max = Math.max(...nums), span = max - min || 1;
  const path = nums.map((n, i) => `${(i / (nums.length - 1)) * 300},${46 - ((n - min) / span) * 42}`).join(" ");
  return <svg viewBox="0 0 300 50" role="img" aria-label="Projected balance over the next 30 days" className="h-16 w-full"><polyline points={path} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" className="text-primary" /></svg>;
}

export function BillsScreen({ userId, data, state, error, stale = false, reload, onNavigate }: { userId: string; data?: WorkspaceData; stale?: boolean; state: "loading" | "ready" | "error"; error?: string; reload: () => void; onNavigate: (hash: string) => void }) {
  const [editing, setEditing] = useState<PlannerEvent | "new" | null>(null);
  const [draft, setDraft] = useState<PredictionInput | undefined>();
  const [selecting, setSelecting] = useState(false);
  const [picking, setPicking] = useState(false);
  const [paydayOpen, setPaydayOpen] = useState(false);
  const [removing, setRemoving] = useState<PlannerEvent | null>(null);
  const [scope, setScope] = useState<Scope>("one");
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState("");
  const [note, setNote] = useState("");
  const keyRef = useRef<{ body: string; key: string } | null>(null);
  const t = today();
  const set = data?.planner ?? null;
  const view = useMemo(() => {
    if (!data || !set) return null;
    const selected = set.selectedAccounts;
    const recurring = detectRecurring(data.transactions, data.events.map((e) => e.name));
    const rows = visibleEvents(data.events, selected, showAll);
    return {
      groups: groupByDate(rows, t), count: rows.length, projection: projection(data.accounts, data.events, selected, t),
      payday: effectivePayday(nextPayday({ today: t, events: data.events, recurring }), data.payday ?? null, t), toPlan: recurring.length,
      accountName: (id: string | null) => data.accounts.find((a) => a.id === id)?.name,
      orphans: data.events.filter((e) => e.account === null).length,
    };
  }, [data, set, showAll, t]);

  if (state === "error") return (
    <div className="p-6 text-center"><p role="alert" className="mb-3 text-sm">{error}</p>
      <button onClick={reload} className={`min-h-[44px] rounded-xl border border-border px-4 py-2 text-sm cursor-pointer ${focus}`}>Try again</button></div>
  );
  if (!data) return <div role="status" aria-label="Loading your bills" aria-busy="true" className="space-y-3 p-4">{[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-3xl bg-muted motion-reduce:animate-none" />)}</div>;
  if (!set || !view) return (
    <div className="p-6 text-center"><p role="alert" className="mb-3 text-sm">Couldn&rsquo;t load your planner. Try again.</p>
      <button onClick={reload} className={`min-h-[44px] rounded-xl border border-border px-4 py-2 text-sm cursor-pointer ${focus}`}>Try again</button></div>
  );

  const conflict = () => setNote("Your planner changed elsewhere — showing the latest. Check and try again.");
  const saved = (message: string) => () => { setNote(message); reload(); };
  async function run(body: Parameters<typeof postPlanner>[1], done: string, onFail?: (message: string) => void) {
    if (busy) return false;
    setBusy(true);
    const text = JSON.stringify(body);
    const key = keyRef.current?.body === text ? keyRef.current.key : crypto.randomUUID();
    keyRef.current = { body: text, key };
    const res = await postPlanner(userId, body, key);
    setBusy(false);
    if (res.ok) { keyRef.current = null; setNote(done); reload(); return true; }
    if (res.status !== 0 && res.status < 500) keyRef.current = null;
    if (res.status === 409) { setRemoving(null); reload(); conflict(); return false; }
    if (onFail) onFail(res.message); else setNote(res.message);
    return false;
  }
  const togglePaid = (e: PlannerEvent) => void run(buildPaid(set, e), "Planner marker saved. No payment was made.");
  const remove = async () => {
    if (!removing) return;
    setDialogError("");
    if (await run(buildRemove(set, removing.id, removing.seriesId ? scope : "one"), "Predictions removed. Transactions and account balances were kept.", setDialogError)) setRemoving(null);
  };
  const p = view.projection, days = view.payday ? daysBetween(t, view.payday.date) : null;
  const start = (patch: PredictionInput | undefined) => { setDraft(patch); setEditing("new"); };
  const accountIds = data.accounts.map((a) => a.id);
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-semibold">Bills</h1>
        <button type="button" disabled={data.accounts.length === 0} onClick={() => start(undefined)} className={`${btn} gap-1 bg-primary text-primary-foreground hover:bg-primary`}><Plus className="h-4 w-4" aria-hidden />Add prediction</button>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => onNavigate("#suggestions")} className={`${btn} gap-1`}><CalendarClock className="h-4 w-4" aria-hidden />Suggested{view.toPlan > 0 ? ` (${view.toPlan})` : ""}</button>
        <button type="button" onClick={() => onNavigate("#insights")} className={`${btn} gap-1`}><Lightbulb className="h-4 w-4" aria-hidden />Insights &amp; debt planner</button>
        <button type="button" onClick={() => setPicking(true)} className={btn}>From a transaction</button>
        <button type="button" onClick={() => setSelecting(true)} className={btn}>Select accounts</button>
      </div>
      {note && <p role="status" className="text-sm text-muted-foreground">{note}</p>}
      {stale && <p role="status" className="text-xs text-muted-foreground">Couldn&rsquo;t refresh — showing your last update</p>}
      <Card aria-label="Next payday">
        <div className="flex items-baseline justify-between gap-2"><CardTitle>Next payday</CardTitle>
          <button type="button" onClick={() => setPaydayOpen(true)} className={`min-h-[44px] rounded-xl px-2 text-sm font-semibold text-primary cursor-pointer ${focus}`}>Set payday</button></div>
        {view.payday ? (
          <><p className="text-2xl font-semibold">{days === 0 ? "Today" : `In ${days} day${days === 1 ? "" : "s"}`}</p>
            <p className="text-sm text-muted-foreground">{day(view.payday.date)} · {view.payday.name} ({view.payday.source === "manual" ? "set by you" : view.payday.source === "planner" ? "from your planner" : "detected from repeating income"})</p></>
        ) : <p className="text-sm text-muted-foreground">No payday found yet. Add an incoming prediction or let more income history build up.</p>}
      </Card>
      <Card aria-label="30-day projection">
        <CardTitle>Next 30 days · {day(p.base)} to {day(addDays(p.end, -1))}</CardTitle>
        <Spark points={p.points} />
        <div className="grid grid-cols-2 gap-2">
          <div><p className="tabular text-lg font-semibold">{formatMinor(p.changeMinor)}</p><p className="text-xs text-muted-foreground">Predicted in / out (in {formatMinor(p.inMinor)}, out {formatMinor(p.outMinor)})</p></div>
          <div><p className="tabular text-lg font-semibold">{formatMinor(p.closingMinor)}</p><p className="text-xs text-muted-foreground">Projected balance, from {formatMinor(p.openingMinor)}</p></div>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Uses recorded balances of the selected accounts and unpaid predictions; overdue ones count on day one. It does not make payments or include interest or fees unless entered as predictions.</p>
      </Card>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{showAll ? "All predictions and series" : "Upcoming"}</h2>
        <button type="button" aria-pressed={showAll} onClick={() => setShowAll((v) => !v)} className={`min-h-[44px] rounded-xl px-2 text-sm font-semibold text-primary cursor-pointer ${focus}`}>{showAll ? "Selected accounts only" : `Show all${view.orphans > 0 ? ` (${view.orphans} unassigned)` : ""}`}</button>
      </div>
      {view.count === 0 && <Card className="text-center"><p className="text-sm">{data.accounts.length === 0 ? "Add an account from Accounts before saving a prediction." : "No predictions in this view. Add one, or review suggestions from your transactions."}</p></Card>}
      {view.groups.map((g) => (
        <Card key={g.date} aria-label={day(g.date)}>
          <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{g.overdue && <span className="font-semibold text-danger">Overdue · </span>}{day(g.date)}</h3>
            <span className="tabular text-xs text-muted-foreground">{g.inMinor > 0n ? `In ${formatMinor(g.inMinor)}` : ""}{g.inMinor > 0n && g.outMinor < 0n ? " · " : ""}{g.outMinor < 0n ? `Out ${formatMinor(-g.outMinor)}` : ""}</span>
          </div>
          <ul className="m-0 list-none p-0">
            {g.rows.map((e) => (
              <li key={e.id} className={`flex items-center justify-between gap-2 py-1.5 ${e.paid ? "opacity-60" : ""}`}>
                <button type="button" title={`Edit ${e.name}`} onClick={() => setEditing(e)} className={`min-h-[44px] min-w-0 flex-1 rounded-xl text-left text-sm cursor-pointer ${focus}`}>
                  <span className="block truncate">{e.name}</span>
                  <span className="block text-xs text-muted-foreground">{e.paid ? "Paid" : e.frequency ?? "One-off"}{e.seriesId ? " · Series" : ""}{view.accountName(e.account) ? ` · ${view.accountName(e.account)}` : " · Account removed — edit to assign another"}</span>
                </button>
                <span className="tabular shrink-0 text-sm font-semibold">{formatMinor(e.amountMinor)}</span>
                <button type="button" disabled={busy} aria-label={`${e.paid ? "Undo paid marker for" : "Mark paid:"} ${e.name}`} onClick={() => togglePaid(e)} className={`${btn} shrink-0`}>{e.paid ? "Undo" : "Mark paid"}</button>
              </li>
            ))}
          </ul>
        </Card>
      ))}
      <p className="text-xs text-muted-foreground">Predictions, series, paid markers and account selections are saved. No transactions are posted and no payments are made.</p>

      <PaydaySheet userId={userId} current={data.payday ?? null} open={paydayOpen} onOpenChange={setPaydayOpen} onSaved={saved("Payday saved.")} />
      <PredictionSheet userId={userId} set={set} accounts={data.accounts} open={editing !== null} onOpenChange={(o) => { if (!o) { setEditing(null); setDraft(undefined); } }}
        event={editing && editing !== "new" ? editing : undefined} draft={draft} onRemove={editing && editing !== "new" ? () => { const e = editing; setEditing(null); setScope("one"); setDialogError(""); setRemoving(e); } : undefined}
        onSaved={saved("Planner changes saved. Account balances were kept.")} onConflict={conflict} />
      <SelectionSheet userId={userId} set={set} accounts={data.accounts} open={selecting} onOpenChange={setSelecting} onSaved={saved("Account selection saved.")} onConflict={conflict} />
      <Dialog open={picking} onOpenChange={setPicking}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add from a transaction</DialogTitle><DialogDescription>Copies the description and amount into a prediction draft. The transaction is never posted again.</DialogDescription></DialogHeader>
          <ul className="m-0 max-h-72 list-none overflow-y-auto p-0">
            {draftableTransactions(data.transactions).map((x) => (
              <li key={x.id}><button type="button" onClick={() => { setPicking(false); start(transactionDraft(x, t, accountIds)); }} className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl px-2 text-left text-sm cursor-pointer hover:bg-muted ${focus}`}>
                <span className="min-w-0"><span className="block truncate">{x.name}</span><span className="text-xs text-muted-foreground">{day(x.date)}</span></span><span className="tabular shrink-0">{formatMinor(x.amountMinor)}</span></button></li>
            ))}
            {data.transactions.length === 0 && <li className="p-2 text-sm text-muted-foreground">No transactions yet.</li>}
          </ul>
          <DialogFooter><button type="button" onClick={() => setPicking(false)} className={btn}>Close</button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={removing !== null} onOpenChange={(o) => { if (!o && !busy) setRemoving(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete {removing?.name}?</DialogTitle><DialogDescription>Deletion is permanent. Transactions and account balances will be kept.</DialogDescription></DialogHeader>
          {removing?.seriesId && (
            <div><label htmlFor="rm-scope" className="mb-1 block text-xs text-muted-foreground">Delete</label>
              <select id="rm-scope" value={scope} onChange={(e) => setScope(e.target.value as Scope)} className={`min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-sm ${focus}`}>{SCOPES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select></div>
          )}
          {dialogError && <p role="alert" className="text-sm text-danger">{dialogError}</p>}
          <DialogFooter>
            <button type="button" onClick={() => setRemoving(null)} disabled={busy} className={btn}>Cancel</button>
            <button type="button" onClick={remove} disabled={busy} className={`${btn} border-transparent bg-danger text-danger-foreground hover:bg-danger`}>{busy ? "Deleting…" : "Delete predictions"}</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
