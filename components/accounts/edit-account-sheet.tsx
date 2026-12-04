"use client";
import { useEffect, useRef, useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { buildAccountUpdate, poundsFromMinor, postAccountCommand, type AccountChanges } from "@/lib/client/account-update";
import { isDebt, type AccountKind } from "@/lib/domain/accounts";
import type { HomeAccount } from "@/lib/home/types";

// Mirrors the server's allowed displayType values per kind (lib/server/account-commands.ts).
const TYPE_OPTIONS: { kind: AccountKind; display: string }[] = [
  { kind: "current", display: "Current account" }, { kind: "savings", display: "Savings account" },
  { kind: "cash", display: "Manual account" }, { kind: "cash", display: "Other account" }, { kind: "cash", display: "Cash wallet" },
  { kind: "credit_card", display: "Credit card" }, { kind: "catalogue", display: "Catalogue / retail credit" }, { kind: "catalogue", display: "Store card" },
  { kind: "loan", display: "Loan" }, { kind: "loan", display: "Other credit account" }, { kind: "mortgage", display: "Mortgage" },
];
const optValue = (o: { kind: string; display: string }) => `${o.kind}|${o.display}`;
const field = "min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator disabled:opacity-60";
const check = "flex min-h-[44px] items-center gap-2 text-sm cursor-pointer";
const lbl = "mb-1 block text-xs text-muted-foreground";
const hint = "mt-1 text-xs text-muted-foreground";

function initialType(a: HomeAccount): string {
  const match = TYPE_OPTIONS.find((o) => o.kind === a.kind && o.display === a.displayType) ?? TYPE_OPTIONS.find((o) => o.kind === a.kind) ?? TYPE_OPTIONS[0];
  return optValue(match);
}
const canLimit = (k: string) => k === "current" || k === "credit_card" || k === "catalogue" || k === "loan";
const MONEY = /^\d{1,9}(\.\d{1,2})?$/;

function Form({ account, userId, linked, onClose, onSaved, onConflict }: { account: HomeAccount; userId: string; linked: boolean; onClose: () => void; onSaved: () => void; onConflict: () => void }) {
  const initial = useRef(account).current;
  const storedBalance = poundsFromMinor(initial.balanceMinor) ?? "0.00";
  const [name, setName] = useState(initial.name);
  const [provider, setProvider] = useState(initial.provider);
  const [type, setType] = useState(() => initialType(initial));
  const [balance, setBalance] = useState(storedBalance);
  const [included, setIncluded] = useState(initial.included !== false);
  const [limit, setLimit] = useState(poundsFromMinor(initial.limitMinor) ?? "");
  const [payment, setPayment] = useState(poundsFromMinor(initial.paymentMinor) ?? "");
  const [due, setDue] = useState(initial.due ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const attemptKey = useRef<string | null>(null);
  const kind = type.split("|")[0] as AccountKind;
  const debt = isDebt(kind);
  const flipped = isDebt(kind) !== isDebt(initial.kind as AccountKind);
  const changeType = (v: string) => { attemptKey.current = null; setType(v); setBalance(isDebt(v.split("|")[0] as AccountKind) !== isDebt(initial.kind as AccountKind) ? "" : storedBalance); };
  const versionChanged = account.version !== initial.version;
  const set = <T,>(f: (v: T) => void) => (v: T) => { attemptKey.current = null; f(v); };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const n = name.trim(), p = provider.trim();
    if (!n || n.length > 80) return setError("Enter a name of 1–80 characters");
    if (p.length > 80) return setError("Provider must be at most 80 characters");
    const signedOk = kind === "current" || debt;
    const b = balance.trim();
    if (flipped && !b) return setError(`Enter the balance as ${debt ? "amount owed" : "balance"} for the new type`);
    if ((flipped || b !== storedBalance) && !(signedOk ? /^-?\d{1,9}(\.\d{1,2})?$/ : MONEY).test(b)) return setError(signedOk ? "Enter the balance in pounds, like 120.50" : "Enter the balance in pounds, like 120.50 (this account type can't be negative)");
    for (const [v, l] of [[canLimit(kind) ? limit : "", kind === "current" ? "overdraft" : "credit limit"], [debt ? payment : "", "minimum payment"]] as const)
      if (v.trim() && !MONEY.test(v.trim())) return setError(`Enter the ${l} in pounds, like 500.00`);
    const [, display] = type.split("|");
    const changes: AccountChanges = {};
    if (n !== initial.name) changes.name = n;
    if (p !== initial.provider) changes.provider = p;
    if (type !== initialType(initial)) { changes.kind = kind; changes.displayType = display; }
    if (included !== (initial.included !== false)) changes.included = included;
    if (flipped || b !== storedBalance) changes.balance = b;
    if (canLimit(kind) && limit.trim() !== (poundsFromMinor(initial.limitMinor) ?? "")) changes.limit = limit.trim() ? limit.trim() : null;
    if (debt && payment.trim() !== (poundsFromMinor(initial.paymentMinor) ?? "")) changes.payment = payment.trim() ? payment.trim() : null;
    if (debt && due !== (initial.due ?? "")) changes.due = due ? due : null;
    if (Object.keys(changes).length === 0) { onClose(); return; }
    setError(""); setBusy(true);
    const key = attemptKey.current ?? crypto.randomUUID();
    attemptKey.current = key;
    const res = await postAccountCommand(userId, buildAccountUpdate(initial, changes), key);
    setBusy(false);
    if (res.ok) { attemptKey.current = null; onSaved(); onClose(); return; }
    if (res.status === 400 || res.status === 401 || res.status === 409) attemptKey.current = null; // keep the key for network errors and 5xx
    if (res.status === 409) { onSaved(); onConflict(); onClose(); return; }
    setError(res.message);
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-3" noValidate>
      <div><label htmlFor="ea-name" className={lbl}>Name</label>
        <input id="ea-name" value={name} maxLength={80} onChange={(e) => set(setName)(e.target.value)} className={field} /></div>
      <div><label htmlFor="ea-provider" className={lbl}>Institution / provider (label only)</label>
        <input id="ea-provider" value={provider} maxLength={80} onChange={(e) => set(setProvider)(e.target.value)} className={field} /></div>
      <div><label htmlFor="ea-type" className={lbl}>Account type</label>
        <select id="ea-type" value={type} disabled={linked} onChange={(e) => changeType(e.target.value)} className={field}>
          {TYPE_OPTIONS.map((o) => <option key={optValue(o)} value={optValue(o)}>{o.display}</option>)}</select>
        {linked && <p className={hint}>The type can&rsquo;t change while this account is linked to Monzo.</p>}</div>
      <div><label htmlFor="ea-balance" className={lbl}>{debt ? "Amount owed (£)" : "Balance (£)"}</label>
        <input id="ea-balance" type="text" inputMode="decimal" required={flipped} aria-required={flipped} value={balance} onChange={(e) => set(setBalance)(e.target.value)} className={field} />
        <p className={hint}>{flipped ? `Enter the balance as ${debt ? "amount owed" : "balance"} for the new type` : linked ? "Monzo refreshes overwrite this balance; change it only to correct a manual figure." : debt ? "Enter what you owe; a negative amount means the account is in credit." : "Changing this sets a new balance anchor."}</p></div>
      {canLimit(kind) && <div><label htmlFor="ea-limit" className={lbl}>{kind === "current" ? "Overdraft (£), optional" : "Credit limit (£), optional"}</label>
        <input id="ea-limit" type="text" inputMode="decimal" value={limit} onChange={(e) => set(setLimit)(e.target.value)} className={field} /></div>}
      {debt && <div className="grid grid-cols-2 gap-2">
        <div><label htmlFor="ea-payment" className={lbl}>Minimum payment (£)</label>
          <input id="ea-payment" type="text" inputMode="decimal" value={payment} onChange={(e) => set(setPayment)(e.target.value)} className={field} /></div>
        <div><label htmlFor="ea-due" className={lbl}>Payment due</label>
          <input id="ea-due" type="date" value={due} onChange={(e) => set(setDue)(e.target.value)} className={field} /></div></div>}
      <label className={check}><input type="checkbox" checked={included} onChange={(e) => set(setIncluded)(e.target.checked)} className="h-5 w-5" />Include in totals</label>
      {versionChanged && <p role="alert" className="text-sm text-danger">This account was updated while you were editing — saving will be refused so you can reload and re-apply your changes</p>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={onClose} className="min-h-[44px] flex-1 rounded-xl border border-border text-sm cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator">Cancel</button>
        <button type="submit" disabled={busy} className="min-h-[44px] flex-1 rounded-xl bg-primary text-sm font-semibold text-primary-foreground cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator">{busy ? "Saving…" : "Save account"}</button>
      </div>
    </form>
  );
}

export function EditAccountSheet({ account, userId, linked, open, onOpenChange, onSaved, onConflict }: { account: HomeAccount; userId: string; linked: boolean; open: boolean; onOpenChange: (open: boolean) => void; onSaved: () => void; onConflict: () => void }) {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => { setDesktop(window.matchMedia("(min-width:800px)").matches); }, [open]);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side={desktop ? "right" : "bottom"}>
        <SheetHeader><SheetTitle>Edit account — {account.name}</SheetTitle><SheetDescription>Changes are saved to your workspace</SheetDescription></SheetHeader>
        {open && <Form account={account} userId={userId} linked={linked} onClose={() => onOpenChange(false)} onSaved={onSaved} onConflict={onConflict} />}
      </SheetContent>
    </Sheet>
  );
}
