"use client";
import { useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BudgetSheet, PeriodSheet, type BudgetPreset } from "@/components/spending/budget-sheet";
import { BudgetPresetsSheet } from "@/components/spending/budget-presets-sheet";
import { presetSpendingCategory } from "@/components/spending/spending-screen";
import { budgetProgress, budgetTotals, budgetWindow, BUDGET_PRESETS, buildBudgetRemove, MAX_BUDGETS, presetDraft, type Budget } from "@/lib/budgets/model";
import { postBudgets } from "@/lib/client/budget-command";
import { formatMinor } from "@/lib/home/money";
import { tagMap } from "@/lib/home/spending";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";
import { ringSlices } from "@/lib/home/tidy";
import { periodText } from "@/lib/spending/tidy";
import { Money } from "@/components/tidy/money";
import { Ring, distinctColours } from "@/components/tidy/ring";
import { BackLink, Failed, h1Cls, Loading, pageCls } from "@/components/tidy/section";
import { dangerCls, quietCls, TidyLink } from "@/components/tidy/link";
import { BudgetRow } from "@/components/spending/budget-row";

const today = () => new Date().toLocaleDateString("en-CA");

let pendingNote = "";
/** One-shot status note shown the next time Budgets renders (e.g. after deleting from Budget details). */
export function setBudgetsNote(message: string) { pendingNote = message; }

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

  const back = <BackLink label="Spending" onClick={() => onNavigate("#transactions")} />;
  if (state === "error") return <Failed message={error} retry={reload} />;
  if (!data) return <Loading label="Loading your budgets" />;
  if (!set || !view) return (
    <div className={pageCls}>{back}<p role="alert" className="m-0 mb-2 text-base">Couldn&rsquo;t load your budgets.</p>
      <TidyLink onClick={reload}>Try again</TidyLink></div>
  );

  const conflict = () => setNote("Budgets changed elsewhere, so you're seeing the latest. Check and try again.");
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
  const full = set.budgets.length >= MAX_BUDGETS;
  const slices = ringSlices(set.budgets.map((b) => BigInt(b.limitMinor)));
  const colours = distinctColours(set.budgets.map((b) => b.color));
  const ringCats = set.budgets.map((b, i) => ({ name: b.name, color: colours[i], iconName: b.tagIds.map((id) => tags.get(id)?.name).find(Boolean) }));
  const ringLabel = `${totals.over ? `${formatMinor(-totals.remainingMinor)} over` : `${formatMinor(totals.remainingMinor)} left`} of ${formatMinor(totals.limitMinor)} budgeted: ${view.rows.map(({ budget: b, progress: p }) => `${b.name} ${formatMinor(p.spentMinor)} of ${formatMinor(b.limitMinor)}`).join(", ")}`;
  return (
    <div className={pageCls}>
      {back}
      <h1 className={h1Cls}>Budgets</h1>
      <p className="m-0 mt-1 flex flex-wrap items-baseline gap-x-4 text-base text-muted-foreground">
        <span>{set.duration}, {periodText(view.window.start, view.window.end)}</span>
        <button type="button" onClick={() => setPeriod(true)} className={quietCls}>Change period</button>
      </p>
      {note && <p role="status" className="m-0 mt-2 text-base text-muted-foreground">{note}</p>}
      {stale && <p role="status" className="m-0 mt-2 text-[13px] text-muted-foreground">Couldn&rsquo;t refresh, showing your last update.</p>}

      {set.budgets.length > 0 && (
        <Ring slices={slices} cats={ringCats} label={ringLabel} className="mx-auto mb-10 mt-8">
          <p className={`m-0 text-[26px] font-semibold leading-tight tracking-[-0.02em] ${totals.over ? "text-danger" : ""}`}><Money minor={totals.over ? -totals.remainingMinor : totals.remainingMinor} /></p>
          <p className="m-0 text-sm text-muted-foreground">{totals.over ? "over" : "left"} of {formatMinor(totals.limitMinor)}</p>
        </Ring>
      )}

      <div className="mt-6 flex flex-wrap gap-x-5">
        <TidyLink disabled={full} onClick={() => { setPreset(undefined); setEditing("new"); }}>Add budget</TidyLink>
        <TidyLink tone="muted" className="text-base" disabled={full} onClick={() => setPresets(true)}>Example budgets</TidyLink>
      </div>

      {set.budgets.length === 0
        ? <p className="m-0 mt-4 text-base text-muted-foreground">No budgets yet. Add one to see how your spending compares with a target.</p>
        : (
          <ul className="m-0 mt-4 list-none p-0">
            {view.rows.map(({ budget: b, progress: p }, i) => {
              const names = b.tagIds.map((id) => ({ id, name: tags.get(id)?.name })).filter((t): t is { id: string; name: string } => !!t.name);
              return (
                <li key={b.id} className="mb-8">
                  <BudgetRow budget={b} progress={p} color={ringCats[i]?.color} iconName={ringCats[i]?.iconName} onOpen={() => onOpenBudget(b.id)} />
                  {names.length === 0
                    ? <p className="m-0 mt-1 text-sm text-muted-foreground">No tags are tracked in this budget. Edit it to choose tags.</p>
                    : <p className="m-0 mt-0.5 flex flex-wrap items-center gap-x-1 text-sm text-muted-foreground">Tracks {names.map((t, i) => <span key={t.id}><button type="button" aria-label={`View ${t.name} in Spending`} onClick={() => viewInSpending(t.id)} className="inline-flex min-h-[32px] items-center rounded text-sm text-muted-foreground underline decoration-faint underline-offset-4 cursor-pointer hover:text-foreground">{t.name}</button>{i < names.length - 1 ? "," : ""}</span>)}</p>}
                  {b.tagIds.length !== names.length && <p className="m-0 text-sm text-muted-foreground">Some tracked tags are unavailable.</p>}
                  <div className="flex flex-wrap gap-x-5">
                    <button type="button" aria-label={`Edit ${b.name} budget`} onClick={() => setEditing(b)} className={quietCls}>Edit</button>
                    <button type="button" aria-label={`Remove ${b.name} budget`} onClick={() => { setDialogError(""); setRemoving(b); }} className={quietCls}>Remove</button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      <p className="m-0 mt-2 text-sm text-muted-foreground">Up to {MAX_BUDGETS} budgets. Spending counts saved outgoing transactions in the current period; earlier periods are not recalculated.</p>

      <BudgetPresetsSheet open={presets} onOpenChange={setPresets} onPick={(i) => { setPreset(presetDraft(BUDGET_PRESETS[i], pickable, set.budgets.map((b) => b.name))); setPresets(false); setEditing("new"); }} />
      <BudgetSheet userId={userId} set={set} budget={editing && editing !== "new" ? editing : undefined} preset={preset} tags={pickable} open={editing !== null} onOpenChange={(o) => { if (!o) { setEditing(null); setPreset(undefined); } }}
        onSaved={saved("Budget saved. Spending uses saved outgoing transactions.")} onConflict={conflict} />
      <PeriodSheet userId={userId} set={set} open={period} onOpenChange={setPeriod} onSaved={saved("Budget period saved.")} onConflict={conflict} />
      <Dialog open={removing !== null} onOpenChange={(o) => { if (!o && !busy) setRemoving(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Remove {removing?.name}?</DialogTitle><DialogDescription>Permanently delete this saved budget? Transactions and account balances will be kept.</DialogDescription></DialogHeader>
          {dialogError && <p role="alert" className="text-sm text-danger">{dialogError}</p>}
          <DialogFooter>
            <TidyLink tone="muted" className="text-base" onClick={() => setRemoving(null)} disabled={busy}>Cancel</TidyLink>
            <button type="button" onClick={remove} disabled={busy} className={dangerCls}>{busy ? "Removing…" : "Remove budget"}</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
