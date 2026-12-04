"use client";
import { useMemo, useState } from "react";
import { Card, CardTitle } from "@/components/ui/card";
import { describeRate } from "@/lib/domain/account-rates";
import { cheapestId, debtAccounts, estimateDebt, monthLabel, poundsToMinor, STATUS_TEXT, type DebtEstimate } from "@/lib/insights/debt";
import { currentMonth } from "@/lib/insights/model";
import { formatMinor } from "@/lib/home/money";
import type { HomeAccount } from "@/lib/home/types";
import { ESTIMATE_NOTE, checkCls, fieldCls, lbl } from "./insights-ui";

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

  return (
    <div className="flex flex-col gap-3">
      <Card aria-label="Debt planner">
        <CardTitle>Debt planner</CardTitle>
        <p className="text-sm text-muted-foreground">Cards, loans and catalogue credit you owe on, with the rates and fees you saved on each account. Choose a monthly payment to estimate how long it takes to clear and the interest it costs. Nothing is sent anywhere and no AI is used.</p>
        <p className="mt-2 text-xs text-muted-foreground">{ESTIMATE_NOTE} Monthly interest is balance × annual rate ÷ 12, rounded to the penny, with the payment made at month end from {monthLabel(start)}. Saved fees, new spending and missed payments are not included. A saved promotional rate applies to months that end on or before its end date.</p>
      </Card>
      {debts.length === 0 && <Card className="text-center"><p className="text-sm">No card, loan or catalogue accounts with an amount owed yet. Add one from Accounts.</p>
        <button type="button" onClick={() => onNavigate("#bankstart")} className="mt-2 min-h-[44px] rounded-xl px-2 text-sm font-semibold text-primary cursor-pointer">Add an account</button></Card>}
      {rows.map(({ a, text, minor, est }) => (
        <Card key={a.id} aria-label={`${a.name} debt`}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold">{a.name}</h3>
            <span className="tabular text-sm font-semibold">{formatMinor(a.balanceMinor)} owed</span>
          </div>
          <p className="text-xs text-muted-foreground">Minimum payment: {a.paymentMinor ? formatMinor(a.paymentMinor) : "not saved"}{a.due ? ` · due ${a.due}` : ""}</p>
          {(a.rates?.length ?? 0) > 0 ? (
            <ul className="m-0 mt-1 list-none p-0 text-xs text-muted-foreground">{a.rates?.map((r, i) => <li key={i}>{describeRate(r)}</li>)}</ul>
          ) : <p className="mt-1 text-xs text-muted-foreground">No saved rates or fees.</p>}
          {a.ratesSource && <p className="text-xs text-muted-foreground">Rates source: {a.ratesSource}</p>}
          {(a.rates?.length ?? 0) > 1 && <p className="mt-1 text-xs text-muted-foreground">Uses one rate for the whole balance; other saved rates and mixed balances are ignored — use Money insights below for splits.</p>}
          {est.rate && <p className="mt-1 text-xs">Estimate uses: {est.rate.label}{est.rate.promoRateBps !== undefined ? " (promotional rate applied until its end date)" : ""}.{est.interestNowMinor !== null && ` Interest this month at the current rate: about ${formatMinor(est.interestNowMinor)}.`}</p>}
          <div className="mt-2 max-w-xs">
            <label htmlFor={`pay-${a.id}`} className={lbl}>Monthly payment (£)</label>
            <input id={`pay-${a.id}`} type="text" inputMode="decimal" value={text} onChange={(e) => setPayments((p) => ({ ...p, [a.id]: e.target.value }))} placeholder="e.g. 150" aria-invalid={text !== "" && minor === null} className={fieldCls} />
            {text !== "" && minor === null && <p role="alert" className="mt-1 text-xs text-danger">Enter a GBP amount with at most two decimal places.</p>}
          </div>
          <p role="status" className="mt-2 text-sm">{outcome(est, minor !== null && text !== "")}</p>
          {est.rate === null && <button type="button" onClick={() => onNavigate("#accounts")} className="min-h-[44px] rounded-xl px-1 text-sm font-semibold text-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator">Open Accounts to add rates</button>}
        </Card>
      ))}
      {debts.length > 1 && (
        <Card aria-label="Which card is cheaper">
          <CardTitle>Which is cheaper?</CardTitle>
          <p className="text-sm text-muted-foreground">Compare the same monthly payment on each account, using its saved purchase rate. The lowest estimated interest is marked; it is an estimate, not a recommendation.</p>
          <div className="mt-2 max-w-xs">
            <label htmlFor="compare-pay" className={lbl}>Monthly payment on each (£)</label>
            <input id="compare-pay" type="text" inputMode="decimal" value={shared} onChange={(e) => setShared(e.target.value)} placeholder="e.g. 100" aria-invalid={shared !== "" && compare.minor === null} className={fieldCls} />
          </div>
          <ul className="m-0 mt-2 list-none p-0">
            {debts.map((a) => {
              const item = compare.items.find((i) => i.a.id === a.id);
              const included = !excluded[a.id];
              return (
                <li key={a.id} className="border-t border-border py-2 first:border-t-0">
                  <label className={checkCls}><input type="checkbox" className="mt-0.5 h-5 w-5" checked={included} onChange={(e) => setExcluded((x) => ({ ...x, [a.id]: !e.target.checked }))} /><span>Include {a.name}</span></label>
                  {included && item && (
                    <p className="text-sm">
                      <span className="text-muted-foreground">{item.est.rate ? `${item.est.rate.label} rate saved · ` : ""}</span>
                      {compare.cheapest === a.id && <strong className="mr-1 rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground">Lowest estimated interest</strong>}
                      {compare.minor === null ? "Enter a monthly payment." : !item.est.rate ? "No saved rate to compare." : outcome(item.est, true)}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">Different balances and rates mean different totals; this compares each account separately at the payment you enter, not a combined repayment plan. Use Compare cards below for a combined budget.</p>
        </Card>
      )}
    </div>
  );
}
