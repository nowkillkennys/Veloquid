"use client";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { buildTransactionCreate, buildTransferCreate, postLedgerCommand, validateNewTransaction, validateNewTransfer, type LedgerCommandBody } from "@/lib/client/ledger-command";
import type { HomeAccount, TagLike } from "@/lib/home/types";
import { checkCls as check, fieldCls as field, labelCls as lbl, quietCls, solidCls, Toggle } from "@/components/tidy/link";
const today = () => new Date().toLocaleDateString("en-CA");

type Mode = "transaction" | "transfer";

function Form({ ledgerVersion, userId, accounts, tags, initialMode, onClose, onSaved, onConflict }: { ledgerVersion: number; userId: string; accounts: HomeAccount[]; tags: TagLike[]; initialMode: Mode; onClose: () => void; onSaved: (message: string) => void; onConflict: () => void }) {
  const initial = useRef(ledgerVersion).current;
  const [mode, setMode] = useState<Mode>(initialMode);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [incoming, setIncoming] = useState(false);
  const [date, setDate] = useState(today);
  const [account, setAccount] = useState(accounts[0]?.id ?? "");
  const [tagId, setTagId] = useState("uncategorised");
  const [notes, setNotes] = useState("");
  const [affects, setAffects] = useState(true);
  const [exclude, setExclude] = useState(false);
  const [from, setFrom] = useState(accounts[0]?.id ?? "");
  const [to, setTo] = useState(accounts[1]?.id ?? "");
  const [tname, setTname] = useState("Transfer");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const attempt = useRef<{ body: string; key: string } | null>(null);
  const changed = ledgerVersion !== initial;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (changed) return; // the alert below already says so
    const problem = mode === "transfer"
      ? validateNewTransfer({ name: tname, from, to, amount, date })
      : validateNewTransaction({ name, amount, incoming, date, account, tagId, notes, affectsBalance: affects, excludeFromReports: exclude });
    if (problem) return setError(problem);
    const body: LedgerCommandBody = mode === "transfer"
      ? buildTransferCreate({ name: tname, from, to, amount, date }, ledgerVersion)
      : buildTransactionCreate({ name, amount, incoming, date, account, tagId, notes, affectsBalance: affects, excludeFromReports: exclude }, ledgerVersion);
    setError(""); setBusy(true);
    const text = JSON.stringify(body);
    const key = attempt.current?.body === text ? attempt.current.key : crypto.randomUUID();
    attempt.current = { body: text, key };
    const res = await postLedgerCommand(userId, body, key);
    setBusy(false);
    if (res.ok) { attempt.current = null; onSaved(mode === "transfer" ? "Transfer recorded on both accounts." : "Transaction saved. Recorded balances reflect the selected posting option."); onClose(); return; }
    if (res.status === 400 || res.status === 401 || res.status === 409) attempt.current = null; // keep the key for network errors and 5xx
    if (res.status === 409) { onConflict(); onClose(); return; }
    setError(res.message);
  }

  const accountOptions = accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>);
  return (
    <form onSubmit={save} className="flex flex-col gap-4" noValidate>
      <Toggle label="Entry type" value={mode} options={[["transaction", "Transaction"], ["transfer", "Transfer"]] as const} onChange={(m) => { setMode(m); setError(""); }} />
      {mode === "transaction" ? (<>
        <div><label htmlFor="at-name" className={lbl}>Description</label>
          <input id="at-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className={field} /></div>
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4">
          <div><label htmlFor="at-amount" className={lbl}>Amount (£)</label>
            <input id="at-amount" type="text" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={field} /></div>
          <div><label htmlFor="at-direction" className={lbl}>Direction</label>
            <select id="at-direction" value={incoming ? "in" : "out"} onChange={(e) => setIncoming(e.target.value === "in")} className={field}><option value="out">Outgoing</option><option value="in">Incoming</option></select></div>
        </div>
        <div><label htmlFor="at-date" className={lbl}>Date</label>
          <input id="at-date" type="date" min="1900-01-01" value={date} onChange={(e) => setDate(e.target.value)} className={field} /></div>
        <div><label htmlFor="at-account" className={lbl}>Account</label>
          <select id="at-account" value={account} onChange={(e) => setAccount(e.target.value)} className={field}>{accountOptions}</select></div>
        <div><label htmlFor="at-tag" className={lbl}>Tag</label>
          <select id="at-tag" value={tagId} onChange={(e) => setTagId(e.target.value)} className={field}>
            {!tags.some((t) => t.id === "uncategorised") && <option value="uncategorised">Uncategorised</option>}
            {tags.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
        <div><label htmlFor="at-notes" className={lbl}>Notes</label>
          <input id="at-notes" value={notes} maxLength={200} onChange={(e) => setNotes(e.target.value)} className={field} /></div>
        <label className={check}><input type="checkbox" checked={affects} onChange={(e) => setAffects(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--accent)]" /><span>Update the recorded account balance when not already included in a balance anchor</span></label>
        <label className={check}><input type="checkbox" checked={exclude} onChange={(e) => setExclude(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--accent)]" /><span>Exclude from spending and income reports (for example, an internal transfer)</span></label>
        <p className="m-0 text-sm text-muted-foreground">Leave the balance option off for historical statement entries already reflected in your recorded balance.</p>
      </>) : (<>
        <div><label htmlFor="at-tname" className={lbl}>Description</label>
          <input id="at-tname" value={tname} maxLength={80} onChange={(e) => setTname(e.target.value)} className={field} /></div>
        <div><label htmlFor="at-from" className={lbl}>From account</label>
          <select id="at-from" value={from} onChange={(e) => setFrom(e.target.value)} className={field}><option value="">Choose an account</option>{accountOptions}</select></div>
        <div><label htmlFor="at-to" className={lbl}>To account</label>
          <select id="at-to" value={to} onChange={(e) => setTo(e.target.value)} className={field}><option value="">Choose an account</option>{accountOptions}</select></div>
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4">
          <div><label htmlFor="at-tamount" className={lbl}>Amount (£)</label>
            <input id="at-tamount" type="text" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={field} /></div>
          <div><label htmlFor="at-tdate" className={lbl}>Date</label>
            <input id="at-tdate" type="date" min="1900-01-01" value={date} onChange={(e) => setDate(e.target.value)} className={field} /></div>
        </div>
        <p className="m-0 text-sm text-muted-foreground">Records both sides in your ledger and updates recorded balances. This does not send money to a bank. Transfers are excluded from spending and income reports.</p>
      </>)}
      {changed && <p role="alert" className="text-sm text-danger">Transactions changed. Close and reopen this editor.</p>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <div className="mt-1 flex items-center justify-end gap-6">
        <button type="button" onClick={onClose} className={cn(quietCls, "text-base")}>Cancel</button>
        <button type="submit" disabled={busy} className={solidCls}>{busy ? "Saving…" : mode === "transfer" ? "Record transfer" : "Save transaction"}</button>
      </div>
    </form>
  );
}

export function AddTransactionSheet({ ledgerVersion, userId, accounts, tags, mode = "transaction", open, onOpenChange, onSaved, onConflict }: { ledgerVersion: number; userId: string; accounts: HomeAccount[]; tags: TagLike[]; mode?: Mode; open: boolean; onOpenChange: (open: boolean) => void; onSaved: (message: string) => void; onConflict: () => void }) {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => { setDesktop(window.matchMedia("(min-width:800px)").matches); }, [open]);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side={desktop ? "right" : "bottom"}>
        <SheetHeader><SheetTitle>Add transaction or transfer</SheetTitle><SheetDescription>Saved to your workspace.</SheetDescription></SheetHeader>
        {open && (accounts.length === 0
          ? <p className="text-sm">Add an account first, then record transactions against it.</p>
          : <Form ledgerVersion={ledgerVersion} userId={userId} accounts={accounts} tags={tags} initialMode={mode} onClose={() => onOpenChange(false)} onSaved={onSaved} onConflict={onConflict} />)}
      </SheetContent>
    </Sheet>
  );
}
