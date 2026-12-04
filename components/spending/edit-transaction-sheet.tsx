"use client";
import { useEffect, useRef, useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { poundsFromMinor } from "@/lib/client/account-update";
import { buildTransactionUpdate, postLedgerCommand, type TransactionChanges } from "@/lib/client/ledger-command";
import type { HomeAccount, LedgerTx, TagLike } from "@/lib/home/types";

const field = "min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator disabled:opacity-60";
const check = "flex min-h-[44px] items-start gap-2 py-2 text-sm cursor-pointer";
const lbl = "mb-1 block text-xs text-muted-foreground";
const AMOUNT = /^\d{1,7}(\.\d{1,2})?$/;

function Form({ tx, ledgerVersion, userId, accounts, tags, onClose, onSaved, onConflict }: { tx: LedgerTx; ledgerVersion: number; userId: string; accounts: HomeAccount[]; tags: TagLike[]; onClose: () => void; onSaved: () => void; onConflict: () => void }) {
  const initial = useRef({ tx, ledgerVersion }).current;
  const stored = poundsFromMinor(initial.tx.amountMinor) ?? "0.00";
  const storedAbs = stored.replace("-", "");
  const storedAffects = initial.tx.affectsBalance === true && initial.tx.account !== null;
  const [name, setName] = useState(initial.tx.name);
  const [amount, setAmount] = useState(storedAbs);
  const [incoming, setIncoming] = useState(BigInt(initial.tx.amountMinor) > 0n);
  const [date, setDate] = useState(initial.tx.date);
  const [account, setAccount] = useState(initial.tx.account ?? "");
  const [tagId, setTagId] = useState(initial.tx.tagId);
  const [notes, setNotes] = useState(initial.tx.notes ?? "");
  const [affects, setAffects] = useState(storedAffects);
  const [exclude, setExclude] = useState(initial.tx.excludeFromReports === true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const attemptKey = useRef<string | null>(null);
  const changed = ledgerVersion !== initial.ledgerVersion;
  const set = <T,>(f: (v: T) => void) => (v: T) => { attemptKey.current = null; f(v); };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const n = name.trim(), a = amount.trim();
    if (!n || n.length > 80) return setError("Enter a description of 1–80 characters");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < "1900-01-01") return setError("Choose a valid date");
    if (!AMOUNT.test(a) || /^0+(\.0+)?$/.test(a)) return setError("Enter a nonzero GBP amount with at most two decimal places");
    if (notes.length > 200) return setError("Notes must be at most 200 characters");
    const changes: TransactionChanges = {};
    if (n !== initial.tx.name) changes.name = n;
    const signedAmount = (incoming ? "" : "-") + a;
    const storedSigned = stored;
    const same = normalise(signedAmount) === normalise(storedSigned);
    if (!same) changes.amount = signedAmount;
    if (date !== initial.tx.date) changes.date = date;
    if ((account || null) !== initial.tx.account) changes.account = account || null;
    if (tagId !== initial.tx.tagId) changes.tagId = tagId;
    if (notes !== (initial.tx.notes ?? "")) changes.notes = notes;
    const effective = account ? affects : false;
    if (effective !== storedAffects) changes.affectsBalance = effective;
    if (exclude !== (initial.tx.excludeFromReports === true)) changes.excludeFromReports = exclude;
    if (Object.keys(changes).length === 0) { onClose(); return; }
    setError(""); setBusy(true);
    const key = attemptKey.current ?? crypto.randomUUID();
    attemptKey.current = key;
    const res = await postLedgerCommand(userId, buildTransactionUpdate(initial.tx, initial.ledgerVersion, changes), key);
    setBusy(false);
    if (res.ok) { attemptKey.current = null; onSaved(); onClose(); return; }
    if (res.status === 400 || res.status === 401 || res.status === 409) attemptKey.current = null; // keep the key for network errors and 5xx
    if (res.status === 409) { onSaved(); onConflict(); onClose(); return; }
    setError(res.message);
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-3" noValidate>
      <div><label htmlFor="et-name" className={lbl}>Description</label>
        <input id="et-name" value={name} maxLength={80} onChange={(e) => set(setName)(e.target.value)} className={field} /></div>
      <div className="grid grid-cols-2 gap-2">
        <div><label htmlFor="et-amount" className={lbl}>Amount (£)</label>
          <input id="et-amount" type="text" inputMode="decimal" value={amount} onChange={(e) => set(setAmount)(e.target.value)} className={field} /></div>
        <div><label htmlFor="et-direction" className={lbl}>Direction</label>
          <select id="et-direction" value={incoming ? "in" : "out"} onChange={(e) => set(setIncoming)(e.target.value === "in")} className={field}><option value="out">Outgoing</option><option value="in">Incoming</option></select></div>
      </div>
      <div><label htmlFor="et-date" className={lbl}>Date</label>
        <input id="et-date" type="date" min="1900-01-01" value={date} onChange={(e) => set(setDate)(e.target.value)} className={field} /></div>
      <div><label htmlFor="et-account" className={lbl}>Account</label>
        <select id="et-account" value={account} onChange={(e) => set(setAccount)(e.target.value)} className={field}>
          {initial.tx.account === null && <option value="">Unassigned (account removed)</option>}
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
      <div><label htmlFor="et-tag" className={lbl}>Tag</label>
        <select id="et-tag" value={tagId} onChange={(e) => set(setTagId)(e.target.value)} className={field}>
          {tags.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
      <div><label htmlFor="et-notes" className={lbl}>Notes</label>
        <input id="et-notes" value={notes} maxLength={200} onChange={(e) => set(setNotes)(e.target.value)} className={field} /></div>
      <label className={check}><input type="checkbox" checked={account ? affects : false} disabled={!account} onChange={(e) => set(setAffects)(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0" /><span>Update the recorded account balance when not already included in a balance anchor</span></label>
      <label className={check}><input type="checkbox" checked={exclude} onChange={(e) => set(setExclude)(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0" /><span>Exclude from spending and income reports (for example, an internal transfer)</span></label>
      <p className="text-xs text-muted-foreground">Leave the balance option off for historical statement entries already reflected in your recorded balance. Edits reverse the old posted effect before applying the new details; entries already in a reviewed statement or balance anchor are not counted twice.</p>
      {changed && <p role="alert" className="text-sm text-danger">Transactions were updated while you were editing — saving will be refused so you can reload and re-apply your changes</p>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={onClose} className="min-h-[44px] flex-1 rounded-xl border border-border text-sm cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator">Cancel</button>
        <button type="submit" disabled={busy} className="min-h-[44px] flex-1 rounded-xl bg-primary text-sm font-semibold text-primary-foreground cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator">{busy ? "Saving…" : "Save transaction"}</button>
      </div>
    </form>
  );
}
/** "-12.5" and "-12.50" are the same pounds value. */
function normalise(v: string): string {
  const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(v);
  return m ? `${m[1]}${BigInt(m[2])}.${(m[3] ?? "").padEnd(2, "0")}` : v;
}

export function EditTransactionSheet({ tx, ledgerVersion, userId, accounts, tags, open, onOpenChange, onSaved, onConflict }: { tx: LedgerTx; ledgerVersion: number; userId: string; accounts: HomeAccount[]; tags: TagLike[]; open: boolean; onOpenChange: (open: boolean) => void; onSaved: () => void; onConflict: () => void }) {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => { setDesktop(window.matchMedia("(min-width:800px)").matches); }, [open]);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side={desktop ? "right" : "bottom"}>
        <SheetHeader><SheetTitle>Edit transaction — {tx.name}</SheetTitle><SheetDescription>Changes are saved to your workspace</SheetDescription></SheetHeader>
        {open && <Form tx={tx} ledgerVersion={ledgerVersion} userId={userId} accounts={accounts} tags={tags} onClose={() => onOpenChange(false)} onSaved={onSaved} onConflict={onConflict} />}
      </SheetContent>
    </Sheet>
  );
}
