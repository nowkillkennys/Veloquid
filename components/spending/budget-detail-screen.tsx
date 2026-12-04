"use client";
import { useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Card, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BudgetSheet } from "@/components/spending/budget-sheet";
import { setBudgetsNote } from "@/components/spending/budgets-screen";
import { budgetProgress, budgetTransactions, budgetWindow, buildBudgetRemove } from "@/lib/budgets/model";
import { postBudgets } from "@/lib/client/budget-command";
import { formatMinor } from "@/lib/home/money";
import { tagMap } from "@/lib/home/spending";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";

const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator";
const btn = `inline-flex min-h-[44px] items-center justify-center rounded-xl border border-border px-4 text-sm font-medium cursor-pointer hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50 ${focus}`;
const today = () => new Date().toLocaleDateString("en-CA");
const day = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const lastDay = (end: string) => { const d = new Date(end + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };
const signed = (m: string) => (BigInt(m) > 0n ? `+${formatMinor(m)}` : formatMinor(m));

/** Budget details at #budgetdetail?budget=<uuid>: the id comes from the URL so reload, a new tab and Back keep the selection. */
export function BudgetDetailScreen({ userId, budgetId, data, state, error, stale = false, reload, onNavigate, onOpenTransaction }: { userId: string; budgetId: string | null; data?: WorkspaceData; stale?: boolean; state: "loading" | "ready" | "error"; error?: string; reload: () => void; onNavigate: (hash: string) => void; onOpenTransaction: (id: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState("");
  const [note, setNote] = useState("");
  const removeKey = useRef<string | null>(null);
  const tags = useMemo(() => (data ? tagMap(data.customTags) : new Map()), [data]);
  const pickable = useMemo(() => [...tags.values()].filter((t) => t.id !== "tag-0"), [tags]);
  const set = data?.budgets ?? null;
  const budget = set?.budgets.find((b) => b.id === budgetId);
  const view = useMemo(() => {
    if (!data || !set || !budget) return null;
    const window = budgetWindow(set.duration, set.start, today());
    return { window, progress: budgetProgress(budget, data.transactions, tags, window), ...budgetTransactions(budget, data.transactions, tags, window) };
  }, [data, set, budget, tags]);

  const back = <button type="button" onClick={() => onNavigate("#budgets")} className={`inline-flex min-h-[44px] items-center gap-1 self-start rounded-xl px-1 text-sm font-semibold text-primary cursor-pointer ${focus}`}><ChevronLeft className="h-4 w-4" aria-hidden />Budgets</button>;
  if (state === "error") return (
    <div className="p-6 text-center"><p role="alert" className="mb-3 text-sm">{error}</p>
      <button onClick={reload} className={`min-h-[44px] rounded-xl border border-border px-4 py-2 text-sm cursor-pointer ${focus}`}>Try again</button></div>
  );
  if (!data) return <div role="status" aria-label="Loading budget" aria-busy="true" className="space-y-3 p-4">{[0, 1, 2].map((i) => <div key={i} className="h-32 animate-pulse rounded-3xl bg-muted motion-reduce:animate-none" />)}</div>;
  if (!set || !budget || !view) return <div className="mx-auto flex max-w-3xl flex-col gap-3 p-4">{back}<Card className="text-center"><p role="status" className="text-sm">Budget not found — it may have been removed.</p></Card></div>;

  const b = budget;
  const names = b.tagIds.map((id) => tags.get(id)?.name).filter((n): n is string => !!n);
  const conflict = () => setNote("Budgets changed elsewhere — showing the latest. Check and try again.");
  async function remove() {
    if (busy) return;
    setBusy(true); setDialogError("");
    const key = removeKey.current ?? crypto.randomUUID();
    removeKey.current = key; // reused on network error/5xx: the first attempt may have committed
    const res = await postBudgets(userId, buildBudgetRemove(set!, b.id), key);
    setBusy(false);
    if (res.ok) { removeKey.current = null; setRemoving(false); setBudgetsNote("Budget removed. Transactions and account balances were kept."); reload(); onNavigate("#budgets"); return; }
    if (res.status === 400 || res.status === 401 || res.status === 409 || res.status === 413) removeKey.current = null;
    if (res.status === 409) { setRemoving(false); reload(); conflict(); return; }
    setDialogError(res.message);
  }
  const { progress: p } = view;
  const line = (label: string, value: string) => <div className="flex items-baseline justify-between gap-2 py-1"><dt className="text-xs uppercase text-muted-foreground">{label}</dt><dd className="tabular m-0 text-sm font-semibold">{value}</dd></div>;
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3 p-4">
      {back}
      {note && <p role="status" className="text-sm text-muted-foreground">{note}</p>}
      {stale && <p role="status" className="text-xs text-muted-foreground">Couldn&rsquo;t refresh — showing your last update</p>}
      <Card>
        <h1 className="text-lg font-semibold">{b.name}</h1>
        <p className="text-xs uppercase text-muted-foreground">Spend / goal</p>
        <p className="tabular text-2xl font-semibold">{formatMinor(p.spentMinor)} / {formatMinor(b.limitMinor)}</p>
        <p className="text-xs text-muted-foreground">{set.duration} · {day(view.window.start)} to {day(lastDay(view.window.end))}{p.over ? " · over budget" : ` · ${formatMinor(p.remainingMinor)} left`}</p>
        <dl className="m-0 mt-2">
          {line("Budget spend", formatMinor(p.spentMinor))}
          {line("Budget goal", formatMinor(b.limitMinor))}
          {line("Largest transaction", formatMinor(view.largestMinor))}
        </dl>
        <h2 className="mt-2 text-xs font-semibold text-muted-foreground">Tags tracked in budget</h2>
        {names.length === 0 ? <p className="text-xs text-muted-foreground">No tags are tracked in this budget. Edit it to choose tags.</p> : (
          <ul className="m-0 flex list-none flex-wrap gap-1 p-0">{names.map((n) => <li key={n} className="rounded-full border border-border px-2 py-1 text-xs">{n}</li>)}</ul>
        )}
        {b.tagIds.length !== names.length && <p className="text-xs text-muted-foreground">Some tracked tags are unavailable.</p>}
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" onClick={() => setEditing(true)} className={btn}>Edit budget</button>
          <button type="button" onClick={() => { setDialogError(""); setRemoving(true); }} className={btn}>Delete budget</button>
        </div>
      </Card>
      <Card>
        <CardTitle>This period · {view.rows.length} transaction{view.rows.length === 1 ? "" : "s"}</CardTitle>
        {view.rows.length === 0 ? <p className="text-sm text-muted-foreground">No transactions count toward this budget in the current period.</p> : (
          <ul className="m-0 list-none p-0">
            {view.rows.map((t) => (
              <li key={t.id}>
                <button type="button" onClick={() => onOpenTransaction(t.id)} className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl py-2 text-left cursor-pointer hover:bg-muted ${focus}`}>
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{t.name}</span><span className="block text-xs text-muted-foreground">{day(t.date)}</span></span>
                  <span className="tabular shrink-0 text-sm font-semibold">{signed(t.amountMinor)}</span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-muted-foreground">Only the current budget period is shown; earlier periods are not recalculated.</p>
      </Card>

      <BudgetSheet userId={userId} set={set} budget={b} tags={pickable} open={editing} onOpenChange={setEditing}
        onSaved={() => { setNote("Budget saved. Spending uses saved outgoing transactions."); reload(); }} onConflict={conflict} />
      <Dialog open={removing} onOpenChange={(o) => { if (!o && !busy) setRemoving(false); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete {b.name}?</DialogTitle><DialogDescription>Permanently delete this saved budget? Transactions and account balances will be kept.</DialogDescription></DialogHeader>
          {dialogError && <p role="alert" className="text-sm text-danger">{dialogError}</p>}
          <DialogFooter>
            <button type="button" onClick={() => setRemoving(false)} disabled={busy} className={btn}>Cancel</button>
            <button type="button" onClick={remove} disabled={busy} className={`${btn} border-transparent bg-danger text-white hover:bg-danger`}>{busy ? "Deleting…" : "Delete budget"}</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
