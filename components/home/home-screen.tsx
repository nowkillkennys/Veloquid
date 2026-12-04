"use client";
import { useMemo } from "react";
import { ChevronRight, CalendarClock, Tags } from "lucide-react";
import { Card, CardTitle } from "@/components/ui/card";
import { formatMinor, relativeTime } from "@/lib/home/money";
import { spendingForMonth, tagMap, uncategorisedCount } from "@/lib/home/spending";
import { detectRecurring } from "@/lib/home/recurring";
import { effectivePayday } from "@/lib/bills/payday";
import { addDays, balanceAfterBills, daysBetween, nextPayday, upcomingBills } from "@/lib/home/bills";
import type { HomeData } from "@/lib/home/types";
import { sixMonthSpend } from "@/lib/home/average";
import { budgetProgress, budgetTotals, budgetWindow } from "@/lib/budgets/model";
import type { BudgetSet } from "@/lib/budgets/model";
import { CompactSpendingChart } from "@/components/spending/smart-chart";
import { buildSpendChart } from "@/lib/spending/chart";
import { presetSpendingCategory } from "@/components/spending/spending-screen";
import { AiCards } from "./ai-cards";

const today = () => new Date().toLocaleDateString("en-CA"); // local YYYY-MM-DD
const monthOf = (d: string) => d.slice(0, 7);
const prevMonth = (m: string) => { const [y, mo] = m.split("-").map(Number); return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`; };
const shortDate = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const greeting = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; };

function Link({ label, onClick }: { label: string; onClick: () => void }) {
  return <button onClick={onClick} className="mt-2 flex w-full items-center justify-between rounded-xl py-1 text-sm font-semibold text-primary cursor-pointer">{label}<ChevronRight className="h-4 w-4" aria-hidden /></button>;
}

export function HomeScreen({ userId, data, state, error, stale = false, reload, onNavigate }: { userId: string; data?: HomeData & { budgets?: BudgetSet | null }; stale?: boolean; state: "loading" | "ready" | "error"; error?: string; reload: () => void; onNavigate: (hash: string) => void }) {
  const view = useMemo(() => {
    if (!data) return null;
    const t = today(), tags = tagMap(data.customTags);
    const month = spendingForMonth({ transactions: data.transactions, tags, dashboardTagIds: data.dashboardTagIds, month: monthOf(t) });
    const last = spendingForMonth({ transactions: data.transactions, tags, dashboardTagIds: data.dashboardTagIds, month: prevMonth(monthOf(t)) });
    const recurring = detectRecurring(data.transactions, data.events.map((e) => e.name));
    const payday = effectivePayday(nextPayday({ today: t, events: data.events, recurring }), data.payday ?? null, t);
    const windowPayday = effectivePayday(nextPayday({ today: t, events: data.events, recurring, after: "tomorrow" }), data.payday ?? null, t, "tomorrow");
    const until = windowPayday?.date ?? addDays(t, 30);
    const six = sixMonthSpend(data.transactions, tags, monthOf(t));
    const set = data.budgets ?? null;
    const budgets = set && set.budgets.length > 0 ? budgetTotals(set.budgets, set.budgets.map((b) => budgetProgress(b, data.transactions, tags, budgetWindow(set.duration, set.start, t)))) : null;
    const sixTop = six.months.reduce((a, b) => (b.minor > a ? b.minor : a), 1n);
    return {
      six, sixTop, budgets,
      chart: buildSpendChart({ transactions: data.transactions, tags, dashboardTagIds: data.dashboardTagIds, month: monthOf(t), today: t }),
      t, month, last, payday, windowPayday, until,
      balance: balanceAfterBills({ accounts: data.accounts, events: data.events, today: t, until }),
      bills: upcomingBills(data.events, t, 3),
      toSort: uncategorisedCount(data.transactions),
      toPlan: recurring.length,
      fresh: data.accounts.filter((a) => a.kind === "current" && a.included !== false && !a.parentAccountId && a.balanceObservedAt).map((a) => a.balanceObservedAt as string).sort().pop(),
      accountName: (id: string | null) => data.accounts.find((a) => a.id === id)?.name,
    };
  }, [data]);

  if (state === "error") return (
    <div className="p-6 text-center"><p role="alert" className="mb-3 text-sm">{error}</p>
      <button onClick={reload} className="rounded-xl border border-border px-4 py-2 text-sm cursor-pointer">Try again</button></div>
  );
  if (!view) return <div role="status" aria-label="Loading your money summary" className="space-y-3 p-4" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="h-32 animate-pulse rounded-3xl bg-muted motion-reduce:animate-none" />)}</div>;

  const { balance, payday, windowPayday, month, last } = view;
  const days = payday ? daysBetween(view.t, payday.date) : null;
  const ratio = balance.availableMinor > 0n ? Math.max(0, Math.min(100, Number((balance.afterMinor * 100n) / balance.availableMinor))) : 0;
  const diff = month.totalMinor - last.totalMinor;
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3 p-4 xl:grid xl:grid-cols-2 xl:items-start">
      <p className="text-lg font-semibold xl:col-span-2">{greeting()}</p>
      {stale && <p role="status" className="text-xs text-muted-foreground xl:col-span-2">Couldn&rsquo;t refresh — showing your last update</p>}
      <section aria-label="Balance after bills" className="rounded-3xl bg-hero p-5 text-hero-foreground xl:col-span-2">
        <p className="text-xs font-semibold uppercase tracking-wide">Balance after bills</p>
        <p className="tabular my-1 text-4xl font-bold">{formatMinor(balance.afterMinor)}</p>
        <div className="flex flex-wrap justify-between gap-2 text-sm font-medium">
          <span>{balance.billsCount === 0
            ? (windowPayday ? "No bills due before payday" : "No bills due in the next 30 days")
            : `${formatMinor(-balance.billsMinor)} in ${balance.billsCount} bill${balance.billsCount === 1 ? "" : "s"} ${windowPayday ? "before payday" : "in the next 30 days"}${balance.overdueCount > 0 ? `, including ${balance.overdueCount} overdue` : ""}`}</span>
          <span>{payday ? (days === 0 ? `Payday today · ${payday.name}` : `Payday in ${days} day${days === 1 ? "" : "s"} · ${payday.name}`) : "No payday found yet"}</span>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-black/20"><i className="block h-full rounded-full bg-hero-foreground" style={{ width: `${ratio}%` }} /></div>
        <p className="mt-2 text-xs">From {formatMinor(balance.availableMinor)} in your included current accounts.</p>
        {view.fresh && <p className="text-xs">Balances updated {relativeTime(view.fresh, new Date())}</p>}
      </section>

      <Card aria-label="Spending this month">
        <CardTitle>Spending this month</CardTitle>
        <p className="tabular text-2xl font-semibold">{formatMinor(month.totalMinor)}</p>
        <p className="text-xs text-muted-foreground">{diff === 0n ? "Same as last month" : `${formatMinor(diff < 0n ? -diff : diff)} ${diff < 0n ? "less" : "more"} than all of last month`}</p>
        {month.categories.length > 0 && <CompactSpendingChart chart={view.chart} onCategory={(name) => { presetSpendingCategory(name, view.t.slice(0, 7)); onNavigate("#transactions"); }} />}
        <ul className="m-0 list-none p-0 text-sm">
          {month.categories.slice(0, 4).map((c) => (
            <li key={c.name} className="flex justify-between py-1"><span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} />{c.name}</span><span className="tabular">{formatMinor(c.minor)}</span></li>
          ))}
          {month.categories.length === 0 && <li className="py-1 text-muted-foreground">No spending recorded this month yet.</li>}
        </ul>
        <Link label="All spending" onClick={() => onNavigate("#transactions")} />
        <button onClick={() => onNavigate("#dashboardoptions")} className="mt-1 text-sm text-muted-foreground underline-offset-2 hover:underline cursor-pointer">Choose categories</button>
      </Card>

      <Card aria-label="Next bills">
        <CardTitle>Next bills</CardTitle>
        <ul className="m-0 list-none p-0 text-sm">
          {view.bills.map((b) => (
            <li key={b.id} className="flex justify-between gap-2 py-1.5"><span className="min-w-0"><span className="block truncate">{b.name}</span><span className="text-xs text-muted-foreground">{b.date < view.t ? <><span className="font-medium text-danger">Overdue</span> · </> : null}{shortDate(b.date)}{view.accountName(b.account) ? ` · ${view.accountName(b.account)}` : ""}</span></span><span className="tabular shrink-0">{formatMinor(b.amountMinor)}</span></li>
          ))}
          {view.bills.length === 0 && <li className="py-1 text-muted-foreground">No unpaid bills in your planner.</li>}
        </ul>
        <Link label="All bills & budgets" onClick={() => onNavigate("#planner")} />
      </Card>

      <Card aria-label="Last six months">
        <CardTitle>Last six months</CardTitle>
        <p className="tabular text-2xl font-semibold">{formatMinor(view.six.meanMinor)}<span className="ml-1 text-sm font-normal text-muted-foreground">average a month</span></p>
        <div className="my-3 flex h-[72px] items-end gap-1.5" role="img" aria-label={`Spending by month, ${view.six.months.map((m) => `${m.month} ${formatMinor(m.minor)}`).join(", ")}`}>
          {view.six.months.map((m) => { return <i key={m.month} title={m.month} className="flex-1 rounded-t bg-primary" style={{ height: `${Math.max(2, Number((m.minor > 0n ? m.minor : 0n) * 72n / view.sixTop))}px` }} />; })}
        </div>
        <p className="text-xs text-muted-foreground">Recorded months only ({view.six.months[0].month} to {view.six.months[5].month}); missing transactions are not estimated.</p>
        <Link label="Spend report" onClick={() => onNavigate("#reports")} />
        {view.budgets && <p className="mt-2 text-sm">Budgets: <span className="tabular">{formatMinor(view.budgets.spentMinor)}</span> spent of <span className="tabular">{formatMinor(view.budgets.limitMinor)}</span> in targets. Budgets may overlap.</p>}
        {view.budgets && <Link label="Budgets" onClick={() => onNavigate("#budgets")} />}
      </Card>

      {(view.toSort > 0 || view.toPlan > 0) && (
        <Card aria-label="Tidy up" className="xl:col-span-2">
          <CardTitle>Tidy up</CardTitle>
          {view.toSort > 0 && <button onClick={() => onNavigate("#quicktag")} className="flex w-full items-center gap-3 py-2 text-left text-sm cursor-pointer"><Tags className="h-5 w-5 text-primary" aria-hidden /><span className="flex-1">{view.toSort} transaction{view.toSort === 1 ? "" : "s"} to sort</span><ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden /></button>}
          {view.toPlan > 0 && <button onClick={() => onNavigate("#suggestions")} className="flex w-full items-center gap-3 py-2 text-left text-sm cursor-pointer"><CalendarClock className="h-5 w-5 text-primary" aria-hidden /><span className="flex-1">{view.toPlan} repeating payment{view.toPlan === 1 ? "" : "s"} to plan</span><ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden /></button>}
        </Card>
      )}
      <AiCards userId={userId} onNavigate={onNavigate} />
    </div>
  );
}
