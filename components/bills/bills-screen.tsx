"use client";
import { displayName } from "@/lib/ui/display-name";
import { useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PaydaySheet } from "@/components/bills/payday-sheet";
import { PredictionSheet, SelectionSheet } from "@/components/bills/prediction-sheet";
import { buildPaid, buildRemove, draftableTransactions, projection, SCOPES, transactionDraft, visibleEvents, type PredictionInput, type Scope } from "@/lib/bills/model";
import { billDetail, billGroups, billsTotalText, paydayText } from "@/lib/bills/tidy";
import { postPlanner } from "@/lib/client/planner-command";
import { addDays } from "@/lib/home/bills";
import { formatMinor } from "@/lib/home/money";
import { detectRecurring } from "@/lib/home/recurring";
import { billsCoverage, billsWindow } from "@/lib/home/tidy";
import type { PlannerEvent } from "@/lib/home/types";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";
import { CoverageLine } from "@/components/tidy/coverage-line";
import { Money } from "@/components/tidy/money";
import { MerchantTile } from "@/components/tidy/tx-row";
import { DayHeading, Failed, h1Cls, h2Cls, ledeCls, Loading, pageCls } from "@/components/tidy/section";
import { dangerCls, fieldCls, labelCls, moreCls, quietCls } from "@/components/tidy/link";
import { cn } from "@/lib/utils";

const today = () => new Date().toLocaleDateString("en-CA");
const dayMonth = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
const shortDay = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function Spark({ points }: { points: bigint[] }) {
  const nums = points.map(Number), min = Math.min(...nums), max = Math.max(...nums), span = max - min || 1;
  const path = nums.map((n, i) => `${(i / (nums.length - 1)) * 300},${46 - ((n - min) / span) * 42}`).join(" ");
  return <svg viewBox="0 0 300 50" role="img" aria-label="Projected balance over the next 30 days" className="h-16 w-full"><polyline points={path} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" className="text-accent" /></svg>;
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
    const { payday, until } = billsWindow({ today: t, events: data.events, recurring, payday: data.payday ?? null });
    const rows = visibleEvents(data.events, selected, showAll);
    return {
      groups: billGroups(rows, t, payday?.date ?? null), count: rows.length, projection: projection(data.accounts, data.events, selected, t),
      payday, coverage: billsCoverage({ accounts: data.accounts, events: data.events, today: t, until }), toPlan: recurring.length,
      accountName: (id: string | null) => data.accounts.find((a) => a.id === id)?.name,
      orphans: data.events.filter((e) => e.account === null).length,
    };
  }, [data, set, showAll, t]);

  if (state === "error") return <Failed message={error} retry={reload} />;
  if (!data) return <Loading label="Loading your bills" />;
  if (!set || !view) return <Failed message="Couldn’t load your planner. Try again." retry={reload} />;

  const conflict = () => setNote("Your planner changed elsewhere, showing the latest. Check and try again.");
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
    if (await run(buildRemove(set, removing.id, removing.seriesId ? scope : "one"), "Bills removed. Transactions and account balances were kept.", setDialogError)) setRemoving(null);
  };
  const p = view.projection, coverage = view.coverage;
  const start = (patch: PredictionInput | undefined) => { setDraft(patch); setEditing("new"); };
  const accountIds = data.accounts.map((a) => a.id);
  return (
    <div className={pageCls}>
      <header className="flex items-center justify-between gap-4">
        <h1 className={h1Cls}>Bills</h1>
        <button type="button" disabled={data.accounts.length === 0} onClick={() => start(undefined)} className={cn(moreCls, "font-medium")}>Add<span className="sr-only"> a bill</span></button>
      </header>
      {note && <p role="status" className="m-0 mt-2 text-sm text-muted-foreground">{note}</p>}
      {stale && <p role="status" className="m-0 mt-2 text-sm text-muted-foreground">Couldn&rsquo;t refresh, showing your last update</p>}

      {/* Calm line pair: what's due before payday, and whether it's covered (same line as Home's Coming up). */}
      <div className="mt-6">
        <p className="m-0 text-[17px]">{billsTotalText(coverage.dueMinor, coverage.count, view.payday?.date ?? null)}</p>
        {coverage.count > 0 && <CoverageLine coverage={coverage} hasPayday={!!view.payday} className="mt-1.5" />}
        <p className="m-0 mt-4 flex flex-wrap items-baseline gap-x-3 text-base text-muted-foreground">
          <span>{view.payday ? paydayText(view.payday) : "No payday found yet. Set one, or add expected income."}</span>
          <button type="button" onClick={() => setPaydayOpen(true)} className={quietCls}>{view.payday ? "Change" : "Set payday"}<span className="sr-only"> payday</span></button>
        </p>
        {view.toPlan > 0 && <button type="button" onClick={() => onNavigate("#suggestions")} className={cn(moreCls, "mt-1")}>{view.toPlan} repeating payment{view.toPlan === 1 ? "" : "s"} to plan</button>}
      </div>

      <section aria-labelledby="bills-upcoming" className="mt-10 min-w-0">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <h2 id="bills-upcoming" className={h2Cls}>{showAll ? "All bills and series" : "Upcoming"}</h2>
          <button type="button" aria-pressed={showAll} onClick={() => setShowAll((v) => !v)} className={quietCls}>{showAll ? "Selected accounts only" : `Show all${view.orphans > 0 ? ` (${view.orphans} unassigned)` : ""}`}</button>
        </div>
        {view.count === 0 && <p className="m-0 mt-2 text-base text-muted-foreground">{data.accounts.length === 0 ? "Add an account from Accounts before saving a bill." : "Nothing planned in this view. Add a bill, or look at repeating payments found in your transactions."}</p>}
        {view.groups.map((g, i) => (
          <div key={g.key} role="group" aria-label={g.heading}>
            <DayHeading first={i === 0} total={g.outMinor > 0n ? formatMinor(-g.outMinor) : undefined}>{g.heading}</DayHeading>
            <ul className="m-0 list-none p-0">
              {g.rows.map((e) => {
                const detail = billDetail(e, t, view.accountName(e.account)), amount = BigInt(e.amountMinor);
                return (
                  <li key={e.id} className="flex items-center gap-3">
                    <button type="button" title={`Edit ${displayName(e.name)}`} onClick={() => setEditing(e)} className={cn("grid min-w-0 flex-1 grid-cols-[40px_minmax(0,1fr)] items-center gap-3.5 rounded py-2.5 text-left cursor-pointer", e.paid && "opacity-60")}>
                      <MerchantTile name={e.name} />
                      <span className="min-w-0"><span className="block truncate text-[17px] leading-tight">{displayName(e.name)}</span>
                        <span className={cn("block truncate text-sm", detail.tone === "danger" ? "text-danger" : "text-muted-foreground")}>{detail.text}</span></span>
                    </button>
                    <span className="flex shrink-0 flex-col items-end">
                      <span className={cn("whitespace-nowrap text-[17px] leading-tight", amount > 0n && "text-money-in", e.paid && "opacity-60")}><Money minor={amount} sign /></span>
                      <button type="button" disabled={busy} aria-label={`${e.paid ? "Undo paid marker for" : "Mark paid:"} ${e.name}`} onClick={() => togglePaid(e)} className={cn(quietCls, "min-h-[44px] text-[13px]")}>{e.paid ? "Undo" : "Mark paid"}</button>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </section>

      <section aria-labelledby="bills-projection" className="mt-12 min-w-0">
        <h2 id="bills-projection" className={h2Cls}>Next 30 days</h2>
        <p className={cn(ledeCls, "mb-2")}>{shortDay(p.base)} to {shortDay(addDays(p.end, -1))}, for your selected accounts</p>
        <Spark points={p.points} />
        <p className="m-0 mt-3 text-[17px]">Projected balance <b className="font-semibold"><Money minor={p.closingMinor} /></b>, from <Money minor={p.openingMinor} /> today.</p>
        <p className="m-0 mt-1 text-base text-muted-foreground">Predicted in and out {formatMinor(p.changeMinor)}: in {formatMinor(p.inMinor)}, out {formatMinor(p.outMinor)}.</p>
        <p className="m-0 mt-3 text-sm text-muted-foreground">Uses recorded balances of the selected accounts and unpaid bills; overdue ones count on day one. It does not make payments or include interest or fees unless entered as bills.</p>
      </section>

      <section aria-label="More bill options" className="mt-10 flex flex-wrap gap-x-6">
        <button type="button" onClick={() => setPicking(true)} className={quietCls}>Add from a transaction</button>
        <button type="button" onClick={() => setSelecting(true)} className={quietCls}>Select accounts</button>
        <button type="button" onClick={() => onNavigate("#suggestions")} className={quietCls}>Suggested repeating payments</button>
        <button type="button" onClick={() => onNavigate("#insights")} className={quietCls}>Insights and debt planner</button>
      </section>
      <p className="m-0 mt-4 text-sm text-muted-foreground">Bills, series, paid markers and account selections are saved. No transactions are posted and no payments are made.</p>

      <PaydaySheet userId={userId} current={data.payday ?? null} open={paydayOpen} onOpenChange={setPaydayOpen} onSaved={saved("Payday saved.")} />
      <PredictionSheet userId={userId} set={set} accounts={data.accounts} open={editing !== null} onOpenChange={(o) => { if (!o) { setEditing(null); setDraft(undefined); } }}
        event={editing && editing !== "new" ? editing : undefined} draft={draft} onRemove={editing && editing !== "new" ? () => { const e = editing; setEditing(null); setScope("one"); setDialogError(""); setRemoving(e); } : undefined}
        onSaved={saved("Planner changes saved. Account balances were kept.")} onConflict={conflict} />
      <SelectionSheet userId={userId} set={set} accounts={data.accounts} open={selecting} onOpenChange={setSelecting} onSaved={saved("Account selection saved.")} onConflict={conflict} />
      <Dialog open={picking} onOpenChange={setPicking}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add from a transaction</DialogTitle><DialogDescription>Copies the description and amount into a new bill. The transaction is never posted again.</DialogDescription></DialogHeader>
          <ul className="m-0 max-h-72 list-none overflow-y-auto p-0">
            {draftableTransactions(data.transactions).map((x) => (
              <li key={x.id}><button type="button" onClick={() => { setPicking(false); start(transactionDraft(x, t, accountIds)); }} className="grid min-h-[44px] w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded py-2 text-left cursor-pointer">
                <span className="min-w-0"><span className="block truncate text-base">{displayName(x.name)}</span><span className="block text-sm text-muted-foreground">{dayMonth(x.date.slice(0, 10))}</span></span>
                <span className={cn("whitespace-nowrap text-base", BigInt(x.amountMinor) > 0n && "text-money-in")}><Money minor={BigInt(x.amountMinor)} sign /></span></button></li>
            ))}
            {data.transactions.length === 0 && <li className="py-2 text-base text-muted-foreground">No transactions yet.</li>}
          </ul>
          <DialogFooter className="justify-end"><button type="button" onClick={() => setPicking(false)} className={cn(quietCls, "text-base")}>Close</button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={removing !== null} onOpenChange={(o) => { if (!o && !busy) setRemoving(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete {removing?.name}?</DialogTitle><DialogDescription>Deletion is permanent. Transactions and account balances will be kept.</DialogDescription></DialogHeader>
          {removing?.seriesId && (
            <div><label htmlFor="rm-scope" className={labelCls}>Delete</label>
              <select id="rm-scope" value={scope} onChange={(e) => setScope(e.target.value as Scope)} className={fieldCls}>{SCOPES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select></div>
          )}
          {dialogError && <p role="alert" className="text-sm text-danger">{dialogError}</p>}
          <DialogFooter className="items-center justify-end gap-6">
            <button type="button" onClick={() => setRemoving(null)} disabled={busy} className={cn(quietCls, "text-base")}>Cancel</button>
            <button type="button" onClick={remove} disabled={busy} className={dangerCls}>{busy ? "Deleting…" : "Delete bills"}</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
