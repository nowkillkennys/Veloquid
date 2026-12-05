"use client";
import { useEffect, useRef, useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { AUTO_PAYDAY, PAYDAY_FREQUENCIES, type Payday, type PaydayFrequency } from "@/lib/bills/payday";
import { validDate } from "@/lib/bills/model";
import { savePayday } from "@/lib/client/tag-rules";
import { fieldCls as field, labelCls as lbl, quietCls, solidCls } from "@/components/tidy/link";
import { cn } from "@/lib/utils";

function Form({ userId, current, onClose, onSaved }: { userId: string; current: Payday | null; onClose: () => void; onSaved: () => void }) {
  const [mode, setMode] = useState<Payday["mode"]>(current?.mode ?? "auto");
  const [next, setNext] = useState(current?.next ?? "");
  const [frequency, setFrequency] = useState<PaydayFrequency>(current?.frequency ?? "monthly");
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const keys = useRef<{ current: { body: string; key: string } | null }>({ current: null }).current;
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (mode === "manual" && (!validDate(next) || next < "2000-01-01")) return setError("Enter your next payday date");
    setError(""); setBusy(true);
    const res = await savePayday(userId, mode === "auto" ? AUTO_PAYDAY : { mode, next, frequency }, keys);
    setBusy(false);
    if (res.ok) { onSaved(); onClose(); return; }
    if (res.status === 409) onSaved();
    setError(res.message);
  }
  return (
    <form onSubmit={save} className="flex flex-col gap-4" noValidate>
      <fieldset className="m-0 border-0 p-0"><legend className={lbl}>How should Veloquid find your payday?</legend>
        {(["auto", "manual"] as const).map((m) => (
          <label key={m} className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-base"><input type="radio" name="payday-mode" checked={mode === m} onChange={() => setMode(m)} className="h-5 w-5 accent-[var(--accent)]" />{m === "auto" ? "Detect it from my planner and repeating income" : "I'll set it myself"}</label>
        ))}</fieldset>
      {mode === "manual" && <>
        <div><label htmlFor="pd-next" className={lbl}>Next payday</label><input id="pd-next" type="date" min="2000-01-01" value={next} onChange={(e) => setNext(e.target.value)} className={field} /></div>
        <div><label htmlFor="pd-frequency" className={lbl}>Repeats</label>
          <select id="pd-frequency" value={frequency} onChange={(e) => setFrequency(e.target.value as PaydayFrequency)} className={field}>{PAYDAY_FREQUENCIES.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}</select></div>
        <p className="m-0 text-sm text-muted-foreground">If the date has passed, the next one is worked out from the repeat. Last working day skips weekends only, not bank holidays.</p>
      </>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <div className="mt-1 flex items-center justify-end gap-6">
        <button type="button" onClick={onClose} className={cn(quietCls, "text-base")}>Cancel</button>
        <button type="submit" disabled={busy} className={solidCls}>{busy ? "Saving…" : "Save payday"}</button>
      </div>
    </form>
  );
}
export function PaydaySheet({ userId, current, open, onOpenChange, onSaved }: { userId: string; current: Payday | null; open: boolean; onOpenChange: (o: boolean) => void; onSaved: () => void }) {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => { setDesktop(window.matchMedia("(min-width:800px)").matches); }, [open]);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side={desktop ? "right" : "bottom"}>
        <SheetHeader><SheetTitle>Payday</SheetTitle><SheetDescription>Used for what&rsquo;s due before payday, here and on Home.</SheetDescription></SheetHeader>
        {open && <Form userId={userId} current={current} onClose={() => onOpenChange(false)} onSaved={onSaved} />}
      </SheetContent>
    </Sheet>
  );
}
