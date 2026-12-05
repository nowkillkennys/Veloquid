"use client";
import { useEffect, useRef, useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { RATE_KINDS, RATE_LABELS, checkRates, checkRatesSource, RateInputError, type AccountRate, type RateKind } from "@/lib/domain/account-rates";
import { buildAccountUpdate, percentToBps, postAccountCommand } from "@/lib/client/account-update";
import type { HomeAccount } from "@/lib/home/types";
import { checkCls as check, fieldCls as field, labelCls as lbl, moreCls, quietCls, solidCls } from "@/components/tidy/link";
import { cn } from "@/lib/utils";

interface Row { kind: RateKind; apr: string; noApr: boolean; promo: boolean; promoApr: string; promoEnd: string; fee: boolean; feePct: string; feeMin: string; label: string }

// Exact decimal pounds -> pence string; no floating point.
function poundsToPence(text: string): string {
  const m = /^(\d{1,4})(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!m) throw new Error("Enter the minimum fee in pounds, like 3.00");
  return String(Number(m[1]) * 100 + Number(((m[2] ?? "") + "00").slice(0, 2)));
}
const bpsText = (bps: number) => `${Math.floor(bps / 100)}.${String(bps % 100).padStart(2, "0")}`;
const penceText = (minor: string) => `${BigInt(minor) / 100n}.${String(BigInt(minor) % 100n).padStart(2, "0")}`;

const emptyRow = (kind: RateKind): Row => ({ kind, apr: "", noApr: false, promo: false, promoApr: "", promoEnd: "", fee: false, feePct: "", feeMin: "", label: "" });
function toRow(r: AccountRate): Row {
  return { kind: r.kind, apr: r.annualRateBps != null ? bpsText(r.annualRateBps) : "", noApr: r.annualRateBps == null, promo: r.promoRateBps != null, promoApr: r.promoRateBps != null ? bpsText(r.promoRateBps) : "", promoEnd: r.promoEndsOn ?? "", fee: r.feeBps != null, feePct: r.feeBps != null ? bpsText(r.feeBps) : "", feeMin: r.feeMinMinor != null ? penceText(r.feeMinMinor) : "", label: r.label ?? "" };
}
function toRate(r: Row, n: number): AccountRate {
  const at = `Row ${n}: `;
  const wrap = <T,>(f: () => T): T => { try { return f(); } catch (e) { throw new RateInputError(at + (e instanceof Error ? e.message : "invalid")); } };
  const rate: AccountRate = { kind: r.kind };
  const feeOnly = r.kind === "other" && r.noApr;
  if (feeOnly && !r.fee) throw new RateInputError(at + "a fee-only line needs a fee");
  if (!feeOnly) rate.annualRateBps = wrap(() => percentToBps(r.apr));
  if (r.promo && !feeOnly) { rate.promoRateBps = wrap(() => percentToBps(r.promoApr)); if (!r.promoEnd) throw new RateInputError(at + "enter the promotional end date"); rate.promoEndsOn = r.promoEnd; }
  if (r.fee) { rate.feeBps = wrap(() => percentToBps(r.feePct)); if (r.feeMin.trim()) rate.feeMinMinor = wrap(() => poundsToPence(r.feeMin)); }
  if (r.kind === "other" && r.label.trim()) rate.label = r.label;
  return rate;
}

const box = "mt-0.5 h-5 w-5 shrink-0 accent-[var(--accent)]";

function Form({ account, userId, proposal, onClose, onSaved, onConflict }: { account: HomeAccount; proposal?: { rates: AccountRate[]; source: string }; userId: string; onClose: () => void; onSaved: () => void; onConflict?: () => void }) {
  const initial = useRef(account).current;
  const [rows, setRows] = useState<Row[]>(() => (proposal?.rates ?? account.rates ?? []).map(toRow));
  const [source, setSource] = useState(proposal?.source ?? account.ratesSource ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const attemptKey = useRef<string | null>(null);
  const patch = (i: number, p: Partial<Row>) => { attemptKey.current = null; setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...p } : r))); };
  const used = (i: number) => new Set(rows.filter((_, j) => j !== i).map((r) => r.kind));
  const add = () => { const free = RATE_KINDS.find((k) => !rows.some((r) => r.kind === k)) ?? "other"; attemptKey.current = null; setRows([...rows, emptyRow(free)]); };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    let rates: AccountRate[], src: string | undefined;
    try { rates = checkRates(rows.map((r, i) => toRate(r, i + 1))); src = checkRatesSource(source); }
    catch (err) { setError(err instanceof Error ? err.message : "Check the rates and try again"); return; }
    setError(""); setBusy(true);
    const key = attemptKey.current ?? crypto.randomUUID();
    attemptKey.current = key;
    const res = await postAccountCommand(userId, buildAccountUpdate(initial, { rates, ...(src ? { ratesSource: src } : {}) }), key);
    setBusy(false);
    if (res.ok) { attemptKey.current = null; onSaved(); onClose(); return; }
    if (res.status === 400 || res.status === 401 || res.status === 409) attemptKey.current = null; // keep the key for network errors and 5xx (the write may have committed)
    if (res.status === 409) { onSaved(); onConflict?.(); onClose(); return; }
    setError(res.message);
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-6" noValidate>
      {rows.map((r, i) => {
        const taken = used(i), feeOnly = r.kind === "other" && r.noApr, id = `rate-${i}`;
        return (
          <fieldset key={i} className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
            <legend className="mb-1 p-0 text-[17px] font-semibold">Rate {i + 1}</legend>
            <div><label htmlFor={`${id}-kind`} className={lbl}>Type</label>
              <select id={`${id}-kind`} value={r.kind} onChange={(e) => patch(i, { kind: e.target.value as RateKind, noApr: e.target.value === "other" ? r.noApr : false })} className={field}>
                {RATE_KINDS.map((k) => <option key={k} value={k} disabled={k !== "other" && taken.has(k)}>{RATE_LABELS[k]}</option>)}</select></div>
            {r.kind === "other" && <div><label htmlFor={`${id}-label`} className={lbl}>Label</label>
              <input id={`${id}-label`} value={r.label} maxLength={40} onChange={(e) => patch(i, { label: e.target.value })} placeholder="e.g. Non-sterling transactions" className={field} /></div>}
            {r.kind === "other" && <label className={check}><input type="checkbox" checked={r.noApr} onChange={(e) => patch(i, { noApr: e.target.checked, fee: e.target.checked ? true : r.fee, promo: e.target.checked ? false : r.promo })} className={box} /><span>No interest rate (fee only)</span></label>}
            {!feeOnly && <div><label htmlFor={`${id}-apr`} className={lbl}>Interest rate (APR %)</label>
              <input id={`${id}-apr`} type="text" inputMode="decimal" value={r.apr} onChange={(e) => patch(i, { apr: e.target.value })} placeholder="30.34" className={field} /></div>}
            {!feeOnly && <label className={check}><input type="checkbox" checked={r.promo} onChange={(e) => patch(i, { promo: e.target.checked })} className={box} /><span>Promotional rate</span></label>}
            {r.promo && !feeOnly && <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4">
              <div><label htmlFor={`${id}-promo`} className={lbl}>Promo rate (%)</label><input id={`${id}-promo`} type="text" inputMode="decimal" value={r.promoApr} onChange={(e) => patch(i, { promoApr: e.target.value })} className={field} /></div>
              <div><label htmlFor={`${id}-promoend`} className={lbl}>Promo ends</label><input id={`${id}-promoend`} type="date" value={r.promoEnd} onChange={(e) => patch(i, { promoEnd: e.target.value })} className={field} /></div></div>}
            {!feeOnly && <label className={check}><input type="checkbox" checked={r.fee} onChange={(e) => patch(i, { fee: e.target.checked })} className={box} /><span>Fee</span></label>}
            {r.fee && <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4">
              <div><label htmlFor={`${id}-fee`} className={lbl}>Fee (%)</label><input id={`${id}-fee`} type="text" inputMode="decimal" value={r.feePct} onChange={(e) => patch(i, { feePct: e.target.value })} placeholder="3" className={field} /></div>
              <div><label htmlFor={`${id}-feemin`} className={lbl}>Minimum fee (£)</label><input id={`${id}-feemin`} type="text" inputMode="decimal" value={r.feeMin} onChange={(e) => patch(i, { feeMin: e.target.value })} placeholder="3.00" className={field} /></div></div>}
            <button type="button" onClick={() => { attemptKey.current = null; setRows(rows.filter((_, j) => j !== i)); }} className={cn(quietCls, "self-start text-danger hover:text-danger")}>Remove rate {i + 1}</button>
          </fieldset>
        );
      })}
      {rows.length < 6 && <button type="button" onClick={add} className={cn(moreCls, "self-start")}>Add rate</button>}
      <div><label htmlFor="rates-source" className={lbl}>Where are these from?</label>
        <input id="rates-source" value={source} maxLength={80} onChange={(e) => { attemptKey.current = null; setSource(e.target.value); }} placeholder="Statement 6 Nov 2026" className={field} /></div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <div className="mt-1 flex items-center justify-end gap-6">
        <button type="button" onClick={onClose} className={cn(quietCls, "text-base")}>Cancel</button>
        <button type="submit" disabled={busy} className={solidCls}>{busy ? "Saving…" : "Save rates"}</button>
      </div>
    </form>
  );
}

export function RatesSheet({ account, userId, proposal, open, onOpenChange, onSaved, onConflict }: { account: HomeAccount; proposal?: { rates: AccountRate[]; source: string }; userId: string; open: boolean; onOpenChange: (open: boolean) => void; onSaved: () => void; onConflict?: () => void }) {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => { setDesktop(window.matchMedia("(min-width:800px)").matches); }, [open]);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side={desktop ? "right" : "bottom"}>
        <SheetHeader><SheetTitle>Rates and fees</SheetTitle><SheetDescription>{account.name}. {proposal ? "AI suggestion: check it against your statement. These replace the current rates in this sheet, so review them before saving. Nothing is saved until you press Save rates." : "From your statement or agreement."}</SheetDescription></SheetHeader>
        {open && <Form account={account} userId={userId} proposal={proposal} onClose={() => onOpenChange(false)} onSaved={onSaved} onConflict={onConflict} />}
      </SheetContent>
    </Sheet>
  );
}
