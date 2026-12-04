"use client";
import { useEffect, useRef, useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { buildBudgetCreate, buildBudgetPeriod, buildBudgetUpdate, DURATIONS, poundsText, validateBudget, type Budget, type BudgetBody, type BudgetSet } from "@/lib/budgets/model";
import { postBudgets } from "@/lib/client/budget-command";
import type { TagLike } from "@/lib/home/types";

const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator";
const field = `min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-sm disabled:opacity-60 ${focus}`;
export interface BudgetPreset { name: string; limit: string; tagIds: string[] }
const lbl = "mb-1 block text-xs text-muted-foreground";

function useDesktop(open: boolean) {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => { setDesktop(window.matchMedia("(min-width:800px)").matches); }, [open]);
  return desktop;
}

/** Shared save flow: one idempotency key per attempt, reused after network/5xx failures; 409 reloads and closes. */
function useSaver(userId: string, initialVersion: number, version: number, onSaved: () => void, onConflict: () => void, onClose: () => void) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const attempt = useRef<{ body: string; key: string } | null>(null);
  const changed = version !== initialVersion;
  async function submit(body: BudgetBody) {
    if (busy) return;
    if (changed) { setError("Budgets changed. Close and reopen this editor before saving."); return; }
    setError(""); setBusy(true);
    const text = JSON.stringify(body);
    const key = attempt.current?.body === text ? attempt.current.key : crypto.randomUUID();
    attempt.current = { body: text, key };
    const res = await postBudgets(userId, body, key);
    setBusy(false);
    if (res.ok) { attempt.current = null; onSaved(); onClose(); return; }
    if (res.status === 400 || res.status === 401 || res.status === 409 || res.status === 413) attempt.current = null;
    if (res.status === 409) { onSaved(); onConflict(); onClose(); return; }
    setError(res.message);
  }
  return { error, setError, busy, changed, submit };
}

const buttons = (busy: boolean, label: string, onClose: () => void) => (
  <div className="flex gap-2">
    <button type="button" onClick={onClose} className={`min-h-[44px] flex-1 rounded-xl border border-border text-sm cursor-pointer ${focus}`}>Cancel</button>
    <button type="submit" disabled={busy} className={`min-h-[44px] flex-1 rounded-xl bg-primary text-sm font-semibold text-primary-foreground cursor-pointer disabled:opacity-60 ${focus}`}>{busy ? "Saving…" : label}</button>
  </div>
);

function BudgetForm({ userId, set, budget, preset, tags, onClose, onSaved, onConflict }: { userId: string; set: BudgetSet; budget?: Budget; preset?: BudgetPreset; tags: TagLike[]; onClose: () => void; onSaved: () => void; onConflict: () => void }) {
  const init = useRef({ version: set.version, id: budget?.id ?? crypto.randomUUID() }).current;
  const [name, setName] = useState(budget?.name ?? preset?.name ?? "");
  const [limit, setLimit] = useState(budget ? poundsText(budget.limitMinor) : preset?.limit ?? "");
  const [chosen, setChosen] = useState<string[]>(budget?.tagIds ?? preset?.tagIds ?? []);
  const { error, setError, busy, changed, submit } = useSaver(userId, init.version, set.version, onSaved, onConflict, onClose);
  const available = new Set(tags.map((t) => t.id));
  const missing = chosen.filter((id) => !available.has(id)).length; // tracked tags that no longer exist
  function save(e: React.FormEvent) {
    e.preventDefault();
    const input = { id: init.id, name, limit, tagIds: chosen.filter((id) => available.has(id)) };
    const problem = validateBudget(set, input, available);
    if (problem) return setError(problem);
    void submit(budget ? buildBudgetUpdate(set, input) : buildBudgetCreate(set, input));
  }
  const toggle = (id: string) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  return (
    <form onSubmit={save} className="flex flex-col gap-3" noValidate>
      <div><label htmlFor="bg-name" className={lbl}>Budget name</label>
        <input id="bg-name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} className={field} /></div>
      <div><label htmlFor="bg-limit" className={lbl}>Target per period (£)</label>
        <input id="bg-limit" type="text" inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} className={field} /></div>
      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className={lbl}>Tags tracked in this budget</legend>
        <div className="max-h-56 overflow-y-auto">
          {tags.map((t) => (
            <label key={t.id} className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" checked={chosen.includes(t.id)} onChange={() => toggle(t.id)} className="h-5 w-5 shrink-0" />
              <i aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: t.color }} /><span>{t.name}</span>
            </label>
          ))}
        </div>
        {missing > 0 && <p className="text-xs text-muted-foreground">{missing} tracked tag{missing === 1 ? " is" : "s are"} no longer available and will be dropped when you save.</p>}
      </fieldset>
      <p className="text-xs text-muted-foreground">Spending counts saved outgoing transactions with these tags in the current budget period. Refunds reduce it; transfers and entries excluded from reports are ignored.</p>
      {changed && <p role="alert" className="text-sm text-danger">Budgets changed. Close and reopen this editor before saving.</p>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {buttons(busy, "Save budget", onClose)}
    </form>
  );
}

function PeriodForm({ userId, set, onClose, onSaved, onConflict }: { userId: string; set: BudgetSet; onClose: () => void; onSaved: () => void; onConflict: () => void }) {
  const init = useRef({ version: set.version }).current;
  const [duration, setDuration] = useState<string>(set.duration);
  const [start, setStart] = useState(set.start);
  const { error, setError, busy, changed, submit } = useSaver(userId, init.version, set.version, onSaved, onConflict, onClose);
  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!DURATIONS.includes(duration as never)) return setError("Choose a budget duration");
    const valid = /^\d{4}-\d{2}-\d{2}$/.test(start) && start >= "1900-01-01" && start <= "9998-12-31" && new Date(start + "T12:00:00Z").toISOString().slice(0, 10) === start;
    if (!valid) return setError("Choose a valid budget start date");
    void submit(buildBudgetPeriod(set, duration, start));
  }
  return (
    <form onSubmit={save} className="flex flex-col gap-3" noValidate>
      <div><label htmlFor="bp-duration" className={lbl}>Duration</label>
        <select id="bp-duration" value={duration} onChange={(e) => setDuration(e.target.value)} className={field}>{DURATIONS.map((d) => <option key={d} value={d}>{d}</option>)}</select></div>
      <div><label htmlFor="bp-start" className={lbl}>Period starts</label>
        <input id="bp-start" type="date" min="1900-01-01" max="9998-12-31" value={start} onChange={(e) => setStart(e.target.value)} className={field} /></div>
      <p className="text-xs text-muted-foreground">Budget periods repeat from this date. The period containing today is shown; earlier periods are not recalculated.</p>
      {changed && <p role="alert" className="text-sm text-danger">Budgets changed. Close and reopen this editor before saving.</p>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {buttons(busy, "Save settings", onClose)}
    </form>
  );
}

interface Common { userId: string; set: BudgetSet; open: boolean; onOpenChange: (open: boolean) => void; onSaved: () => void; onConflict: () => void }
export function BudgetSheet({ budget, preset, tags, open, onOpenChange, ...rest }: Common & { budget?: Budget; preset?: BudgetPreset; tags: TagLike[] }) {
  const desktop = useDesktop(open);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side={desktop ? "right" : "bottom"}>
        <SheetHeader><SheetTitle>{budget ? `Edit budget — ${budget.name}` : preset ? `Add budget — ${preset.name}` : "Add budget"}</SheetTitle><SheetDescription>{preset && !budget ? "Example budget — review the target and tags, then save" : "Saved to your workspace"}</SheetDescription></SheetHeader>
        {open && <BudgetForm {...rest} budget={budget} preset={preset} tags={tags} onClose={() => onOpenChange(false)} />}
      </SheetContent>
    </Sheet>
  );
}
export function PeriodSheet({ open, onOpenChange, ...rest }: Common) {
  const desktop = useDesktop(open);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side={desktop ? "right" : "bottom"}>
        <SheetHeader><SheetTitle>Budget period</SheetTitle><SheetDescription>How often budgets reset</SheetDescription></SheetHeader>
        {open && <PeriodForm {...rest} onClose={() => onOpenChange(false)} />}
      </SheetContent>
    </Sheet>
  );
}
