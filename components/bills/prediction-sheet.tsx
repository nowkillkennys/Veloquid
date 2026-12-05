"use client";
import { useEffect, useRef, useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { blankInput, buildCreate, buildSelection, buildUpdate, FREQUENCIES, inputFromEvent, SCOPES, validatePrediction, WEEKDAYS, type Frequency, type PlannerBody, type PlannerSet, type PredictionInput, type Scope } from "@/lib/bills/model";
import { postPlanner } from "@/lib/client/planner-command";
import type { HomeAccount, PlannerEvent } from "@/lib/home/types";
import { checkCls, fieldCls as field, labelCls as lbl, quietCls, solidCls } from "@/components/tidy/link";
import { cn } from "@/lib/utils";

const today = () => new Date().toLocaleDateString("en-CA");

function useDesktop(open: boolean) {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => { setDesktop(window.matchMedia("(min-width:800px)").matches); }, [open]);
  return desktop;
}

/** One idempotency key per attempt, reused after network/5xx failures while the body is unchanged; 409 reloads and closes. */
function useSaver(userId: string, initialVersion: number, version: number, onSaved: () => void, onConflict: () => void, onClose: () => void) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const attempt = useRef<{ body: string; key: string } | null>(null);
  const changed = version !== initialVersion;
  async function submit(body: PlannerBody) {
    if (busy) return;
    if (changed) { setError("Your planner changed. Close and reopen this editor before saving."); return; }
    setError(""); setBusy(true);
    const text = JSON.stringify(body);
    const key = attempt.current?.body === text ? attempt.current.key : crypto.randomUUID();
    attempt.current = { body: text, key };
    const res = await postPlanner(userId, body, key);
    setBusy(false);
    if (res.ok) { attempt.current = null; onSaved(); onClose(); return; }
    if (res.status === 400 || res.status === 401 || res.status === 404 || res.status === 409 || res.status === 413) attempt.current = null;
    if (res.status === 409) { onSaved(); onConflict(); onClose(); return; }
    setError(res.message);
  }
  return { error, setError, busy, changed, submit };
}
const buttons = (busy: boolean, label: string, onClose: () => void) => (
  <div className="mt-1 flex items-center justify-end gap-6">
    <button type="button" onClick={onClose} className={cn(quietCls, "text-base")}>Cancel</button>
    <button type="submit" disabled={busy} className={solidCls}>{busy ? "Saving…" : label}</button>
  </div>
);
const hint = "m-0 text-sm text-muted-foreground";

interface Common { userId: string; set: PlannerSet; open: boolean; onOpenChange: (open: boolean) => void; onSaved: () => void; onConflict: () => void }

function PredictionForm({ userId, set, accounts, event, draft, onClose, onSaved, onConflict, onRemove }: Omit<Common, "open" | "onOpenChange"> & { accounts: HomeAccount[]; event?: PlannerEvent; draft?: PredictionInput; onClose: () => void; onRemove?: () => void }) {
  const init = useRef({ version: set.version }).current;
  const [v, setV] = useState<PredictionInput>(() => (event ? inputFromEvent(event) : draft ?? blankInput(today(), accounts[0]?.id ?? "")));
  const [scope, setScope] = useState<Scope>("one");
  const { error, setError, busy, changed, submit } = useSaver(userId, init.version, set.version, onSaved, onConflict, onClose);
  const ids = new Set(accounts.map((a) => a.id));
  const up = (patch: Partial<PredictionInput>) => setV((c) => ({ ...c, ...patch }));
  const create = !event;
  function save(e: React.FormEvent) {
    e.preventDefault();
    const problem = validatePrediction(v, create, ids);
    if (problem) return setError(problem);
    void submit(event ? buildUpdate(set, event.id, scope, v) : buildCreate(set, v));
  }
  const toggleDay = (d: number) => up({ weekdays: v.weekdays.includes(d) ? v.weekdays.filter((x) => x !== d) : [...v.weekdays, d] });
  return (
    <form onSubmit={save} className="flex flex-col gap-4" noValidate>
      {accounts.length === 0 && <p className={hint}>Add an account from Accounts before saving a prediction.</p>}
      <div><label htmlFor="pr-name" className={lbl}>Description</label>
        <input id="pr-name" value={v.name} maxLength={60} onChange={(e) => up({ name: e.target.value })} className={field} /></div>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4">
        <div><label htmlFor="pr-amount" className={lbl}>Amount (£)</label>
          <input id="pr-amount" type="text" inputMode="decimal" value={v.amount} onChange={(e) => up({ amount: e.target.value })} className={field} /></div>
        <div><label htmlFor="pr-direction" className={lbl}>Type</label>
          <select id="pr-direction" value={v.direction} onChange={(e) => up({ direction: e.target.value as "in" | "out" })} className={field}><option value="out">Outgoing</option><option value="in">Incoming</option></select></div>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4">
        <div><label htmlFor="pr-date" className={lbl}>{create ? "First date" : "Date"}</label>
          <input id="pr-date" type="date" min="1900-01-01" max="9999-12-31" value={v.date} onChange={(e) => up({ date: e.target.value })} className={field} /></div>
        <div><label htmlFor="pr-account" className={lbl}>Account</label>
          <select id="pr-account" value={v.account} onChange={(e) => up({ account: e.target.value })} className={field}>
            {!v.account && <option value="">Choose an account</option>}
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select></div>
      </div>
      {create ? (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <div className="col-span-2 sm:col-span-1"><label htmlFor="pr-frequency" className={lbl}>Repeats</label>
              <select id="pr-frequency" value={v.frequency} onChange={(e) => up({ frequency: e.target.value as Frequency })} className={field}>{FREQUENCIES.map((f) => <option key={f}>{f}</option>)}</select></div>
            {v.frequency !== "One-off" && <>
              <div><label htmlFor="pr-interval" className={lbl}>Every (1–12)</label>
                <input id="pr-interval" type="number" min={1} max={12} value={v.interval} onChange={(e) => up({ interval: Number(e.target.value) })} className={field} /></div>
              <div><label htmlFor="pr-count" className={lbl}>Occurrences (1–24)</label>
                <input id="pr-count" type="number" min={1} max={24} value={v.count} onChange={(e) => up({ count: Number(e.target.value) })} className={field} /></div>
            </>}
          </div>
          {v.frequency !== "One-off" && <div><label htmlFor="pr-end" className={lbl}>Series end date (optional)</label>
            <input id="pr-end" type="date" min="1900-01-01" max="9999-12-31" value={v.end} onChange={(e) => up({ end: e.target.value })} className={field} /></div>}
          {v.frequency === "Weekly" && (
            <fieldset className="m-0 min-w-0 border-0 p-0"><legend className={lbl}>Repeat on days (leave empty to use the first date&rsquo;s weekday)</legend>
              <div className="flex flex-wrap gap-x-4">{WEEKDAYS.map((d, i) => (
                <label key={d} className="flex min-h-[44px] cursor-pointer items-center gap-1.5 text-base"><input type="checkbox" checked={v.weekdays.includes(i)} onChange={() => toggleDay(i)} className="h-5 w-5 accent-[var(--accent)]" />{d}</label>
              ))}</div></fieldset>
          )}
          <p className={hint}>Up to 24 occurrences per series, with monthly dates clamped to the last valid day. Predictions do not post transactions or change balances.</p>
        </>
      ) : (
        <>
          {event.seriesId && (
            <div><label htmlFor="pr-scope" className={lbl}>Apply changes to</label>
              <select id="pr-scope" value={scope} onChange={(e) => setScope(e.target.value as Scope)} className={field}>{SCOPES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select></div>
          )}
          <p className={hint}>Changes to a series move its saved dates by the same number of days. No payment is made.</p>
          {!event.account && <p className={hint}>Account removed — choose another account to assign it.</p>}
        </>
      )}
      {changed && <p role="alert" className="text-sm text-danger">Your planner changed. Close and reopen this editor before saving.</p>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {buttons(busy, create ? "Save prediction" : "Save changes", onClose)}
      {onRemove && <button type="button" onClick={onRemove} className="inline-flex min-h-[44px] items-center self-start rounded text-base text-danger cursor-pointer underline-offset-4 hover:underline">Delete prediction</button>}
    </form>
  );
}

export function PredictionSheet({ open, onOpenChange, accounts, event, draft, onRemove, ...rest }: Common & { accounts: HomeAccount[]; event?: PlannerEvent; draft?: PredictionInput; onRemove?: () => void }) {
  const desktop = useDesktop(open);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side={desktop ? "right" : "bottom"}>
        <SheetHeader><SheetTitle>{event ? "Edit prediction" : "Add prediction"}</SheetTitle><SheetDescription>Saved to your workspace. No payment is made.</SheetDescription></SheetHeader>
        {open && <PredictionForm {...rest} accounts={accounts} event={event} draft={draft} onRemove={onRemove} onClose={() => onOpenChange(false)} />}
      </SheetContent>
    </Sheet>
  );
}

function SelectionForm({ userId, set, accounts, onClose, onSaved, onConflict }: Omit<Common, "open" | "onOpenChange"> & { accounts: HomeAccount[]; onClose: () => void }) {
  const init = useRef({ version: set.version }).current;
  const [chosen, setChosen] = useState<string[]>(() => set.selectedAccounts.filter((id) => accounts.some((a) => a.id === id)));
  const { error, busy, changed, submit } = useSaver(userId, init.version, set.version, onSaved, onConflict, onClose);
  const toggle = (id: string) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  return (
    <form onSubmit={(e) => { e.preventDefault(); void submit(buildSelection(set, chosen)); }} className="flex flex-col gap-4" noValidate>
      <fieldset className="m-0 min-w-0 border-0 p-0"><legend className={lbl}>Accounts included in your cash-flow view</legend>
        <div className="max-h-72 overflow-y-auto">{accounts.map((a) => (
          <label key={a.id} className={checkCls}><input type="checkbox" checked={chosen.includes(a.id)} onChange={() => toggle(a.id)} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--accent)]" />{a.name}</label>
        ))}</div>
      </fieldset>
      {changed && <p role="alert" className="text-sm text-danger">Your planner changed. Close and reopen this editor before saving.</p>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {buttons(busy, "Save account selection", onClose)}
    </form>
  );
}
export function SelectionSheet({ open, onOpenChange, accounts, ...rest }: Common & { accounts: HomeAccount[] }) {
  const desktop = useDesktop(open);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side={desktop ? "right" : "bottom"}>
        <SheetHeader><SheetTitle>Select accounts</SheetTitle><SheetDescription>Which accounts the projection and list include</SheetDescription></SheetHeader>
        {open && <SelectionForm {...rest} accounts={accounts} onClose={() => onOpenChange(false)} />}
      </SheetContent>
    </Sheet>
  );
}
