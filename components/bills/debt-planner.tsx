"use client";
import { useMemo, useState } from "react";
import { describeRate } from "@/lib/domain/account-rates";
import { cheapestId, debtAccounts, estimateDebt, monthLabel, poundsToMinor, STATUS_TEXT, type DebtEstimate } from "@/lib/insights/debt";
import { currentMonth } from "@/lib/insights/model";
import { formatMinor } from "@/lib/home/money";
import type { HomeAccount } from "@/lib/home/types";
import { ESTIMATE_NOTE, checkCls, checkbox, fieldCls, lbl } from "./insights-ui";
import { Money } from "@/components/tidy/money";
import { moreCls } from "@/components/tidy/link";
import { h2Cls, ledeCls } from "@/components/tidy/section";
import { cn } from "@/lib/utils";

const pounds = (minor: bigint | string) => `${BigInt(minor) / 100n}.${String(BigInt(minor) % 100n).padStart(2, "0")}`;

function outcome(e: DebtEstimate, entered: boolean): string {
  if (!e.rate) return "No saved interest rate, so no estimate. Add one in the account's rates.";
  if (!entered) return "Enter a monthly payment to see an estimate.";
  const r = e.result;
  if (!r) return "";
  if (r.status === "paid") return r.months === 0 ? "Nothing owed." : `Clears in ${r.months} month${r.months === 1 ? "" : "s"} (${monthLabel(r.endMonth as string)}), about ${formatMinor(r.interestMinor)} interest.`;
  return `${STATUS_TEXT[r.status]}.`;
}

export function DebtPlanner({ accounts, onNavigate }: { accounts: HomeAccount[]; onNavigate: (hash: string) => void }) {
  const debts = useMemo(() => debtAccounts(accounts), [accounts]);
  const [payments, setPayments] = useState<Record<string, string>>({});
  const [excluded, setExcluded] = useState<Record<string, boolean>>({});
  const [shared, setShared] = useState("");
  const start = currentMonth();
  const rows = useMemo(() => debts.map((a) => {
    const text = payments[a.id] ?? (a.paymentMinor ? pounds(a.paymentMinor) : "");
    const minor = poundsToMinor(text);
    return { a, text, minor, est: estimateDebt(a, minor ?? "0", start) };
  }), [debts, payments, start]);
  const compare = useMemo(() => {
    const minor = poundsToMinor(shared);
    const items = debts.filter((a) => !excluded[a.id]).map((a) => ({ a, est: estimateDebt(a, minor ?? "0", start) }));
    return { minor, items, cheapest: minor === null ? null : cheapestId(items.map((i) => ({ id: i.a.id, result: i.est.result }))) };
  }, [debts, excluded, shared, start]);

  const note = "m-0 text-sm text-muted-foreground";
  return (
    <div className="mt-8 min-w-0">
      <section aria-label="Debt planner" className="min-w-0">
        <h2 className={h2Cls}>Debt planner</h2>
        <p className={cn(ledeCls, "mb-2")}>Cards, loans and catalogue credit you owe on, with the rates and fees you saved on each account. Choose a monthly payment to estimate how long it takes to clear and the interest it costs. Nothing is sent anywhere and no AI is used.</p>
        <p className={note}>{ESTIMATE_NOTE} Monthly interest is balance × annual rate ÷ 12, rounded to the penny, with the payment made at month end from {monthLabel(start)}. Saved fees, new spending and missed payments are not included. A saved promotional rate applies to months that end on or before its end date.</p>
      </section>
      {debts.length === 0 && <div className="mt-6"><p className="m-0 text-base text-muted-foreground">No card, loan or catalogue accounts with an amount owed yet. Add one from Accounts.</p>
        <button type="button" onClick={() => onNavigate("#bankstart")} className={moreCls}>Add an account</button></div>}
      {rows.map(({ a, text, minor, est }) => (
        <section key={a.id} aria-label={`${a.name} debt`} className="mt-8 min-w-0">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <h3 className="m-0 text-[17px] font-semibold">{a.name}</h3>
            <span className="whitespace-nowrap text-[17px]"><Money minor={-BigInt(a.balanceMinor)} /></span>
          </div>
          <p className={note}>Minimum payment {a.paymentMinor ? formatMinor(a.paymentMinor) : "not saved"}{a.due ? `, due ${a.due}` : ""}</p>
          {(a.rates?.length ?? 0) > 0 ? (
            <ul className="m-0 list-none p-0 text-sm text-muted-foreground">{a.rates?.map((r, i) => <li key={i}>{describeRate(r)}</li>)}</ul>
          ) : <p className={note}>No saved rates or fees.</p>}
          {a.ratesSource && <p className={note}>Rates from {a.ratesSource}</p>}
          {(a.rates?.length ?? 0) > 1 && <p className={cn(note, "mt-1")}>Uses one rate for the whole balance; other saved rates and mixed balances are ignored. Use Money insights below for splits.</p>}
          {est.rate && <p className="m-0 mt-1 text-sm">Estimate uses {est.rate.label}{est.rate.promoRateBps !== undefined ? " (promotional rate applied until its end date)" : ""}.{est.interestNowMinor !== null && ` Interest this month at the current rate: about ${formatMinor(est.interestNowMinor)}.`}</p>}
          <div className="mt-3 max-w-xs">
            <label htmlFor={`pay-${a.id}`} className={lbl}>Monthly payment (£)</label>
            <input id={`pay-${a.id}`} type="text" inputMode="decimal" value={text} onChange={(e) => setPayments((p) => ({ ...p, [a.id]: e.target.value }))} placeholder="e.g. 150" aria-invalid={text !== "" && minor === null} className={fieldCls} />
            {text !== "" && minor === null && <p role="alert" className="m-0 mt-1 text-sm text-danger">Enter a GBP amount with at most two decimal places.</p>}
          </div>
          <p role="status" className="m-0 mt-3 text-base">{outcome(est, minor !== null && text !== "")}</p>
          {est.rate === null && <button type="button" onClick={() => onNavigate("#accounts")} className={moreCls}>Open Accounts to add rates</button>}
        </section>
      ))}
      {debts.length > 1 && (
        <section aria-label="Which card is cheaper" className="mt-10 min-w-0">
          <h2 className={h2Cls}>Which is cheaper?</h2>
          <p className={cn(ledeCls, "mb-2")}>Compare the same monthly payment on each account, using its saved purchase rate. The lowest estimated interest is marked; it is an estimate, not a recommendation.</p>
          <div className="max-w-xs">
            <label htmlFor="compare-pay" className={lbl}>Monthly payment on each (£)</label>
            <input id="compare-pay" type="text" inputMode="decimal" value={shared} onChange={(e) => setShared(e.target.value)} placeholder="e.g. 100" aria-invalid={shared !== "" && compare.minor === null} className={fieldCls} />
          </div>
          <ul className="m-0 mt-3 list-none p-0">
            {debts.map((a) => {
              const item = compare.items.find((i) => i.a.id === a.id);
              const included = !excluded[a.id];
              return (
                <li key={a.id} className="py-1">
                  <label className={checkCls}><input type="checkbox" className={checkbox} checked={included} onChange={(e) => setExcluded((x) => ({ ...x, [a.id]: !e.target.checked }))} /><span>Include {a.name}</span></label>
                  {included && item && (
                    <p className="m-0 pl-[30px] text-sm">
                      {compare.cheapest === a.id && <strong className="mr-1 font-semibold text-money-in">Lowest estimated interest.</strong>}
                      <span className="text-muted-foreground">{item.est.rate ? `${item.est.rate.label} rate saved. ` : ""}</span>
                      {compare.minor === null ? "Enter a monthly payment." : !item.est.rate ? "No saved rate to compare." : outcome(item.est, true)}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          <p className={cn(note, "mt-2")}>Different balances and rates mean different totals; this compares each account separately at the payment you enter, not a combined repayment plan. Use Compare cards below for a combined budget.</p>
        </section>
      )}
    </div>
  );
}
