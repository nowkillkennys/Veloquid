"use client";
import { useMemo, useRef, useState } from "react";
import { ChevronLeft, Plus } from "lucide-react";
import { Card, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BudgetSheet, PeriodSheet, type BudgetPreset } from "@/components/spending/budget-sheet";
import { BudgetPresetsSheet } from "@/components/spending/budget-presets-sheet";
import { presetSpendingCategory } from "@/components/spending/spending-screen";
import { budgetProgress, budgetTotals, budgetWindow, BUDGET_PRESETS, buildBudgetRemove, MAX_BUDGETS, presetDraft, type Budget, type Progress } from "@/lib/budgets/model";
import { postBudgets } from "@/lib/client/budget-command";
import { formatMinor } from "@/lib/home/money";
import { tagMap } from "@/lib/home/spending";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";

const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator";
const btn = `inline-flex min-h-[44px] items-center justify-center rounded-xl border border-border px-4 text-sm font-medium cursor-pointer hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50 ${focus}`;
const today = () => new Date().toLocaleDateString("en-CA");
const day = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
/** Period windows are [start, end); show the last included day, as the legacy screen did. */
const lastDay = (end: string) => { const d = new Date(end + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };

let pendingNote = "";
/** One-shot status note shown the next time Budgets renders (e.g. after deleting from Budget details). */
export function setBudgetsNote(message: string) { pendingNote = message; }

function Bar({ label, progress, colour }: { label: string; progress: Pick<Progress, "percent" | "barPercent" | "over">; colour?: string }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.barPercent}
      aria-valuetext={`${progress.percent}% used${progress.over ? ", over budget" : ""}`} className="h-2.5 overflow-hidden rounded-full bg-muted">
      <div className={`h-full rounded-full ${progress.over ? "bg-danger" : colour ? "" : "bg-primary"}`} style={{ width: `${progress.barPercent}%`, ...(progress.over || !colour ? {} : { background: colour }) }} />
    </div>
  );
}

export function BudgetsScreen({ userId, data, state, error, stale = false, reload, onNavigate, onOpenBudget }: { userId: string; data?: WorkspaceData; stale?: boolean; state: "loading" | "ready" | "error"; error?: string; reload: () => void; onNavigate: (hash: string) => void; onOpenBudget: (id: string) => void }) {
  const [editing, setEditing] = useState<Budget | "new" | null>(null);
  const [period, setPeriod] = useState(false);
  const [presets, setPresets] = useState(false);
  const [preset, setPreset] = useState<BudgetPreset | undefined>();
  const [removing, setRemoving] = useState<Budget | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState("");
  const [note, setNote] = useState(() => { const m = pendingNote; pendingNote = ""; return m; });
  const removeKey = useRef<{ id: string; key: string } | null>(null);
  const tags = useMemo(() => (data ? tagMap(data.customTags) : new Map()), [data]);
  const pickable = useMemo(() => [...tags.values()].filter((t) => t.id !== "tag-0"), [tags]);
  const set = data?.budgets ?? null;
  const view = useMemo(() => {
    if (!data || !set) return null;
    const window = budgetWindow(set.duration, set.start, today());
    const rows = set.budgets.map((b) => ({ budget: b, progress: budgetProgress(b, data.transactions, tags, window) }));
    return { window, rows, totals: budgetTotals(set.budgets, rows.map((r) => r.progress)) };
  }, [data, set, tags]);

  const back = <button type="button" onClick={() => onNavigate("#transactions")} className={`inline-flex min-h-[44px] items-center gap-1 self-start rounded-xl px-1 text-sm font-semibold text-primary cursor-pointer ${focus}`}><ChevronLeft className="h-4 w-4" aria-hidden />Spending</button>;
  if (state === "error") return (
    <div className="p-6 text-center"><p role="alert" className="mb-3 text-sm">{error}</p>
      <button onClick={reload} className={`min-h-[44px] rounded-xl border border-border px-4 py-2 text-sm cursor-pointer ${focus}`}>Try again</button></div>
  );
  if (!data) return <div role="status" aria-label="Loading your budgets" aria-busy="true" className="space-y-3 p-4">{[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-3xl bg-muted motion-reduce:animate-none" />)}</div>;
  if (!set || !view) return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3 p-4">{back}<div className="p-6 text-center"><p role="alert" className="mb-3 text-sm">Couldn&rsquo;t load your budgets. Try again.</p>
      <button onClick={reload} className={`min-h-[44px] rounded-xl border border-border px-4 py-2 text-sm cursor-pointer ${focus}`}>Try again</button></div></div>
  );

  const conflict = () => setNote("Budgets changed elsewhere — showing the latest. Check and try again.");
  const saved = (message: string) => () => { setNote(message); reload(); };
  const viewInSpending = (id: string) => { const name = tags.get(id)?.name; if (name) { presetSpendingCategory(name); onNavigate("#transactions"); } };
  async function remove() {
    if (busy || !removing) return;
    setBusy(true); setDialogError("");
    const key = removeKey.current?.id === removing.id ? removeKey.current.key : crypto.randomUUID();
    removeKey.current = { id: removing.id, key };
    const res = await postBudgets(userId, buildBudgetRemove(set!, removing.id), key);
    setBusy(false);
    if (res.ok) { removeKey.current = null; setRemoving(null); setNote("Budget removed. Transactions and account balances were kept."); reload(); return; }
    if (res.status !== 0 && res.status < 500) removeKey.current = null;
    if (res.status === 409) { setRemoving(null); reload(); conflict(); return; }
    setDialogError(res.message);
  }
  const { totals } = view;
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3 p-4">
      {back}
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-lg font-semibold">Budgets</h1>
        <button type="button" disabled={set.budgets.length >= MAX_BUDGETS} onClick={() => { setPreset(undefined); setEditing("new"); }} className={`${btn} gap-1 bg-primary text-primary-foreground hover:bg-primary`}><Plus className="h-4 w-4" aria-hidden />Add budget</button>
      </div>
      <button type="button" disabled={set.budgets.length >= MAX_BUDGETS} onClick={() => setPresets(true)} className={`${focus} min-h-[44px] self-start rounded-xl px-1 text-sm font-semibold text-primary cursor-pointer disabled:opacity-50`}>Example budgets</button>
      {note && <p role="status" className="text-sm text-muted-foreground">{note}</p>}
      {stale && <p role="status" className="text-xs text-muted-foreground">Couldn&rsquo;t refresh — showing your last update</p>}
      <Card>
        <div className="flex items-baseline justify-between gap-2">
          <CardTitle>{set.duration} · {day(view.window.start)} to {day(lastDay(view.window.end))}</CardTitle>
          <button type="button" onClick={() => setPeriod(true)} className={`min-h-[44px] rounded-xl px-2 text-sm font-semibold text-primary cursor-pointer ${focus}`}>Change period</button>
        </div>
        {set.budgets.length > 0 && (
          <div className="mt-1 flex flex-col gap-2">
            <Bar label="All budgets" progress={totals} />
            <p className="tabular text-sm"><span className="font-semibold">{formatMinor(totals.spentMinor)}</span> of {formatMinor(totals.limitMinor)} · {totals.over ? `${formatMinor(-totals.remainingMinor)} over (over budget)` : `${formatMinor(totals.remainingMinor)} left`}</p>
          </div>
        )}
        <p className="mt-2 text-xs text-muted-foreground">Up to {MAX_BUDGETS} budgets. Spending counts saved outgoing transactions in the current period; earlier periods are not recalculated.</p>
      </Card>
      {set.budgets.length === 0 && <Card className="text-center"><p className="text-sm">No saved budgets yet. Add a budget to track spending against a target.</p></Card>}
      {view.rows.map(({ budget: b, progress: p }) => {
        const names = b.tagIds.map((id) => ({ id, name: tags.get(id)?.name })).filter((t): t is { id: string; name: string } => !!t.name);
        return (
          <Card key={b.id}>
            <div className="flex items-baseline justify-between gap-2"><CardTitle>{b.name}</CardTitle><span className="tabular text-sm font-semibold">{p.percent}%{p.over ? " · over budget" : ""}</span></div>
            <Bar label={`${b.name} budget`} progress={p} colour={b.color} />
            <p className="tabular mt-1 text-sm"><span className="font-semibold">{formatMinor(p.spentMinor)}</span> of {formatMinor(b.limitMinor)} · {p.over ? `${formatMinor(-p.remainingMinor)} over` : `${formatMinor(p.remainingMinor)} left`}</p>
            {names.length === 0 ? <p className="text-xs text-muted-foreground">No tags are tracked in this budget. Edit it to choose tags.</p> : (
              <ul className="m-0 flex list-none flex-wrap gap-1 p-0">
                {names.map((t) => <li key={t.id}><button type="button" aria-label={`View ${t.name} in Spending`} onClick={() => viewInSpending(t.id)} className={`min-h-[44px] rounded-xl px-2 text-xs text-primary cursor-pointer hover:bg-muted ${focus}`}>{t.name} →</button></li>)}
              </ul>
            )}
            {b.tagIds.length !== names.length && <p className="text-xs text-muted-foreground">Some tracked tags are unavailable.</p>}
            <div className="mt-1 flex flex-wrap gap-2">
              <button type="button" data-budget-open={b.id} aria-label={`Details for ${b.name}`} onClick={() => onOpenBudget(b.id)} className={btn}>Details</button>
              <button type="button" aria-label={`Edit ${b.name} budget`} onClick={() => setEditing(b)} className={btn}>Edit</button>
              <button type="button" aria-label={`Remove ${b.name} budget`} onClick={() => { setDialogError(""); setRemoving(b); }} className={btn}>Remove</button>
            </div>
          </Card>
        );
      })}

      <BudgetPresetsSheet open={presets} onOpenChange={setPresets} onPick={(i) => { setPreset(presetDraft(BUDGET_PRESETS[i], pickable, set.budgets.map((b) => b.name))); setPresets(false); setEditing("new"); }} />
      <BudgetSheet userId={userId} set={set} budget={editing && editing !== "new" ? editing : undefined} preset={preset} tags={pickable} open={editing !== null} onOpenChange={(o) => { if (!o) { setEditing(null); setPreset(undefined); } }}
        onSaved={saved("Budget saved. Spending uses saved outgoing transactions.")} onConflict={conflict} />
      <PeriodSheet userId={userId} set={set} open={period} onOpenChange={setPeriod} onSaved={saved("Budget period saved.")} onConflict={conflict} />
      <Dialog open={removing !== null} onOpenChange={(o) => { if (!o && !busy) setRemoving(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Remove {removing?.name}?</DialogTitle><DialogDescription>Permanently delete this saved budget? Transactions and account balances will be kept.</DialogDescription></DialogHeader>
          {dialogError && <p role="alert" className="text-sm text-danger">{dialogError}</p>}
          <DialogFooter>
            <button type="button" onClick={() => setRemoving(null)} disabled={busy} className={btn}>Cancel</button>
            <button type="button" onClick={remove} disabled={busy} className={`${btn} border-transparent bg-danger text-white hover:bg-danger`}>{busy ? "Removing…" : "Remove budget"}</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
