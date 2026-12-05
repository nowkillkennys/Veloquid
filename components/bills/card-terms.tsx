"use client";
import { useId } from "react";
import { MAX_SPLITS, SPLIT_KINDS, minorToDecimal, type CardDraft, type Confirmation, type DebtAccount, type Mode, type SplitDraft } from "@/lib/insights/model";
import { formatMinor } from "@/lib/home/money";
import { accentBtn, btn, checkCls, checkbox, fieldCls, lbl } from "./insights-ui";

function Field({ id, label, value, onChange, type = "text", ...rest }: { id: string; label: string; value: string; onChange: (v: string) => void; type?: string } & Omit<React.ComponentProps<"input">, "onChange" | "value" | "id" | "type">) {
  return <div><label htmlFor={id} className={lbl}>{label}</label><input id={id} type={type} value={value} onChange={(e) => onChange(e.target.value)} className={fieldCls} {...rest} /></div>;
}

export function CardTerms({ account, draft, mode, confirmation, changed, busy, onPatch, onSplit, onCount, onConfirm }: {
  account: DebtAccount; draft: CardDraft; mode: Mode; confirmation?: Confirmation; changed: boolean; busy: boolean;
  onPatch: (patch: Partial<CardDraft>, keepConfirmation?: boolean) => void; onSplit: (index: number, patch: Partial<SplitDraft>) => void; onCount: (delta: 1 | -1) => void; onConfirm: () => void;
}) {
  const p = useId();
  const count = draft.splits.length;
  return (
    <fieldset className="m-0 mt-6 flex min-w-0 flex-col gap-3 border-0 p-0">
      <legend className="mb-1 p-0 text-[17px] font-semibold">{account.name} — {formatMinor(account.balanceMinor)} owed</legend>
      <p className="m-0 text-sm text-muted-foreground">Recorded credit limit: {account.limitMinor == null ? "Unknown" : formatMinor(account.limitMinor)}. Payment due: {account.due || "Unknown"}. Fees, rewards and promotional terms are unknown unless separately checked.</p>
      {mode === "portfolio" && <label className={checkCls}><input type="checkbox" className={checkbox} checked={draft.select} onChange={(e) => onPatch({ select: e.target.checked }, true)} />Include in comparison</label>}
      <label className={checkCls}><input type="checkbox" className={checkbox} checked={draft.advanced} onChange={(e) => onPatch({ advanced: e.target.checked })} />Mixed rates or promotional balances</label>
      {draft.advanced ? (
        <div className="flex flex-col gap-3">
          <p className="m-0 text-sm text-muted-foreground">Split the full recorded balance ({formatMinor(account.balanceMinor)}) into up to six balances. Existing charged fees must already be included in these amounts. Enter the standard annual interest rate after any promotion.</p>
          {draft.splits.map((s, i) => (
            <fieldset key={i} className="m-0 min-w-0 border-0 p-0 pt-2">
              <legend className="p-0 text-base font-medium">Balance {i + 1}</legend>
              <div className="flex flex-col gap-3">
                <div><label htmlFor={`${p}-k${i}`} className={lbl}>Balance type</label>
                  <select id={`${p}-k${i}`} value={s.kind} onChange={(e) => onSplit(i, { kind: e.target.value })} className={fieldCls}>{SPLIT_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</select></div>
                <Field id={`${p}-a${i}`} label="Amount owed (£)" type="number" min="0" step="0.01" value={s.amount} onChange={(v) => onSplit(i, { amount: v })} />
                <Field id={`${p}-r${i}`} label="Standard annual interest rate (%)" type="number" min="0" max="1000" step="0.01" value={s.rate} onChange={(v) => onSplit(i, { rate: v })} />
                <Field id={`${p}-o${i}`} label="Payment order when rates match (1 first)" type="number" min="1" max="6" step="1" value={s.priority} onChange={(v) => onSplit(i, { priority: v })} />
                <label className={checkCls}><input type="checkbox" className={checkbox} checked={s.promo} onChange={(e) => onSplit(i, { promo: e.target.checked })} />Promotional rate applies to this balance</label>
                {s.promo && <>
                  <Field id={`${p}-pr${i}`} label="Promotional annual rate (%) — enter 0 for genuine 0%" type="number" min="0" max="1000" step="0.01" value={s.promoRate} onChange={(v) => onSplit(i, { promoRate: v })} />
                  <Field id={`${p}-pe${i}`} label="Promotion expiry date (last day at promotional rate)" type="date" value={s.ends} onChange={(v) => onSplit(i, { ends: v })} />
                </>}
              </div>
            </fieldset>
          ))}
          <div className="flex flex-wrap gap-x-6">
            <button type="button" className={btn} disabled={count >= MAX_SPLITS} onClick={() => onCount(1)}>Add balance split</button>
            {count > 1 && <button type="button" className={btn} onClick={() => onCount(-1)}>Remove last split</button>}
          </div>
        </div>
      ) : <Field id={`${p}-apr`} label="Purchase APR (%)" type="number" min="0" max="1000" step="0.01" value={draft.apr} onChange={(v) => onPatch({ apr: v })} />}
      <div className="flex flex-col gap-3">
        <Field id={`${p}-src`} label="Source checked (user-confirmed, not lender-verified)" maxLength={120} value={draft.source} onChange={(v) => onPatch({ source: v })} />
        <Field id={`${p}-date`} label="Source date (optional)" type="date" value={draft.date} onChange={(v) => onPatch({ date: v })} />
        <Field id={`${p}-page`} label="Statement page (optional)" type="number" min="1" max="50" step="1" value={draft.page} onChange={(v) => onPatch({ page: v })} />
        <Field id={`${p}-pay`} label={mode === "portfolio" ? "Monthly payment floor (£) — check against lender requirements" : "Fixed monthly payment (£)"} type="number" min="0" step="0.01" value={draft.payment ?? (account.paymentMinor ? minorToDecimal(account.paymentMinor) : "")} onChange={(v) => onPatch({ payment: v }, true)} />
      </div>
      <label className={checkCls}><input type="checkbox" className={checkbox} checked={draft.checked} onChange={(e) => onPatch({ checked: e.target.checked })} />
        {draft.advanced ? "I checked all split balances, rates, expiry dates and highest-current-rate-first allocation, including the equal-rate order. I assume on-time fixed payments without instalment or PayDown exceptions." : "I checked this is a simple purchase balance, without mixed rates, promotional balances or fees."}</label>
      <button type="button" className={`${accentBtn} self-start`} disabled={busy} onClick={onConfirm}>Confirm this APR and source</button>
      <p role="status" className="m-0 -mt-2 text-sm text-muted-foreground">{confirmation ? `User-confirmed ${confirmation.confirmedAt}` : changed ? "Changed. Confirm the APR and source again." : "Needs confirmation; no rate is assumed."}</p>
    </fieldset>
  );
}
