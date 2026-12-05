"use client";
import { useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BudgetSheet } from "@/components/spending/budget-sheet";
import { setBudgetsNote } from "@/components/spending/budgets-screen";
import { budgetProgress, budgetTransactions, budgetWindow, buildBudgetRemove } from "@/lib/budgets/model";
import { postBudgets } from "@/lib/client/budget-command";
import { formatMinor } from "@/lib/home/money";
import { categoryOf, tagMap } from "@/lib/home/spending";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";
import { dayHeading } from "@/lib/home/tidy";
import { groupByDay, periodText } from "@/lib/spending/tidy";
import { TxRow } from "@/components/tidy/tx-row";
import { BackLink, DayHeading, Failed, h2Cls, Loading, pageCls } from "@/components/tidy/section";
import { dangerCls, quietCls, TidyLink } from "@/components/tidy/link";
import { BudgetRow } from "@/components/spending/budget-row";

const today = () => new Date().toLocaleDateString("en-CA");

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

  const back = <BackLink label="Budgets" onClick={() => onNavigate("#budgets")} />;
  if (state === "error") return <Failed message={error} retry={reload} />;
  if (!data) return <Loading label="Loading budget" />;
  if (!set || !budget || !view) return <div className={pageCls}>{back}<p role="status" className="m-0 text-base text-muted-foreground">This budget wasn&rsquo;t found. It may have been removed.</p></div>;

  const b = budget;
  const names = b.tagIds.map((id) => tags.get(id)?.name).filter((n): n is string => !!n);
  const conflict = () => setNote("Budgets changed elsewhere, so you're seeing the latest. Check and try again.");
  async function remove() {
    if (busy) return;
    setBusy(true); setDialogError("");
    const key = removeKey.current ?? crypto.randomUUID();
    removeKey.current = key; // reused on network error/5xx: the first attempt may have committed
    const res = await postBudgets(userId, buildBudgetRemove(set!, b.id), key);
    setBusy(false);
    if (res.ok) { removeKey.current = null; setRemoving(false); setBudgetsNote("Budget removed. Transactions and account balances were kept."); reload(); onNavigate("#budgets"); return; }
    if (res.status !== 0 && res.status < 500) removeKey.current = null;
    if (res.status === 409) { setRemoving(false); reload(); conflict(); return; }
    setDialogError(res.message);
  }
  const { progress: p } = view;
  const t = today(), accountName = (id: string | null) => data.accounts.find((a) => a.id === id)?.name;
  const days = groupByDay(view.rows, (d) => dayHeading(d, t));
  const line = (label: string, value: string) => <div className="flex items-baseline justify-between gap-3 py-1.5"><dt className="text-base text-muted-foreground">{label}</dt><dd className="m-0 text-[17px]">{value}</dd></div>;
  return (
    <div className={pageCls}>
      {back}
      <BudgetRow budget={b} progress={p} heading />
      <p className="m-0 mt-3 text-base text-muted-foreground">{set.duration}, {periodText(view.window.start, view.window.end)}</p>
      {note && <p role="status" className="m-0 mt-2 text-base text-muted-foreground">{note}</p>}
      {stale && <p role="status" className="m-0 mt-2 text-[13px] text-muted-foreground">Couldn&rsquo;t refresh, showing your last update.</p>}
      <dl className="m-0 mt-6 max-w-[420px]">
        {line("Spent", formatMinor(p.spentMinor))}
        {line("Target", formatMinor(b.limitMinor))}
        {line("Largest transaction", formatMinor(view.largestMinor))}
      </dl>
      <p className="m-0 mt-4 text-base">{names.length === 0 ? <span className="text-muted-foreground">No tags are tracked in this budget. Edit it to choose tags.</span> : <><span className="text-muted-foreground">Tracks </span>{names.join(", ")}</>}</p>
      {b.tagIds.length !== names.length && <p className="m-0 text-sm text-muted-foreground">Some tracked tags are unavailable.</p>}
      <div className="mt-1 flex flex-wrap gap-x-5">
        <TidyLink onClick={() => setEditing(true)}>Edit budget</TidyLink>
        <button type="button" onClick={() => { setDialogError(""); setRemoving(true); }} className={cn(quietCls, "text-base text-danger hover:text-danger")}>Delete budget</button>
      </div>

      <section aria-labelledby="budget-tx" className="mt-12">
        <h2 id="budget-tx" className={h2Cls}>This period</h2>
        <p className="m-0 mb-5 text-base text-muted-foreground">{view.rows.length} transaction{view.rows.length === 1 ? "" : "s"} count toward this budget</p>
        {days.length === 0 && <p className="m-0 text-base text-muted-foreground">Nothing counts toward this budget yet this period.</p>}
        {days.map((g, gi) => (
          <div key={g.date}>
            <DayHeading first={gi === 0}>{g.heading}</DayHeading>
            <ul className="m-0 list-none p-0">
              {g.rows.map((tx) => (
                <li key={tx.id}><TxRow onClick={() => onOpenTransaction(tx.id)} name={tx.name} amountMinor={tx.amountMinor} detail={[categoryOf(tx, tags), accountName(tx.account)].filter(Boolean).join(", ")} /></li>
              ))}
            </ul>
          </div>
        ))}
        <p className="m-0 mt-4 text-sm text-muted-foreground">Only the current budget period is shown; earlier periods are not recalculated.</p>
      </section>

      <BudgetSheet userId={userId} set={set} budget={b} tags={pickable} open={editing} onOpenChange={setEditing}
        onSaved={() => { setNote("Budget saved. Spending uses saved outgoing transactions."); reload(); }} onConflict={conflict} />
      <Dialog open={removing} onOpenChange={(o) => { if (!o && !busy) setRemoving(false); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete {b.name}?</DialogTitle><DialogDescription>Permanently delete this saved budget? Transactions and account balances will be kept.</DialogDescription></DialogHeader>
          {dialogError && <p role="alert" className="text-sm text-danger">{dialogError}</p>}
          <DialogFooter>
            <TidyLink tone="muted" className="text-base" onClick={() => setRemoving(false)} disabled={busy}>Cancel</TidyLink>
            <button type="button" onClick={remove} disabled={busy} className={dangerCls}>{busy ? "Deleting…" : "Delete budget"}</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
