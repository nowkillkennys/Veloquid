"use client";
import { useMemo, useRef, useState } from "react";
import { Car, House, PiggyBank, Receipt, ShoppingBag, ShoppingBasket, Tag, Utensils, type LucideIcon } from "lucide-react";
import { formatMinor, relativeTime } from "@/lib/home/money";
import { categoryOf, spendingBetween, spendingByDay, spendingForMonth, tagMap, uncategorisedCount } from "@/lib/home/spending";
import { detectRecurring } from "@/lib/home/recurring";
import { effectivePayday } from "@/lib/bills/payday";
import { addDays, balanceAfterBills, nextPayday, upcomingBills } from "@/lib/home/bills";
import type { HomeAccount, HomeData } from "@/lib/home/types";
import { budgetProgress, budgetWindow, type BudgetSet, type Progress } from "@/lib/budgets/model";
import { accountTotals } from "@/lib/accounts/groups";
import { kindLabels } from "@/lib/domain/accounts";
import { billsCoverage, cadenceText, calendarMonth, dayHeading, gaugeState, lastPayday, litSegments, merchantTile, perDayAllowance, ringSlices, splitMoney, walletAccounts, walletLine, type CalendarDay, type GaugeTone, type RingSlice } from "@/lib/home/tidy";
import { bankGradient, walletStyle } from "@/lib/ui/bank-style";
import { institutionLogo } from "@/lib/ui/institution-logos";
import { presetSpendingCategory } from "@/components/spending/spending-screen";
import { cn } from "@/lib/utils";
import { AiCards } from "./ai-cards";

const today = () => new Date().toLocaleDateString("en-CA"); // local YYYY-MM-DD
const prevMonth = (m: string) => { const [y, mo] = m.split("-").map(Number); return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`; };
const monthName = (m: string) => new Date(m + "-01T12:00:00Z").toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
const dayMonth = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
/** Whole pounds, rounded to the nearest pound, for compact labels. */
const pounds = (minor: bigint) => { const abs = minor < 0n ? -minor : minor; return `${minor < 0n ? "−" : ""}£${((abs + 50n) / 100n).toLocaleString("en-GB")}`; };
const kindLabel = (kind: string) => (kindLabels as Record<string, string>)[kind] ?? kind;
const CATEGORY_ICONS: Record<string, LucideIcon> = { Bills: Receipt, Groceries: ShoppingBasket, "Eating out": Utensils, Home: House, Transport: Car, Shopping: ShoppingBag, Income: PiggyBank };
const iconFor = (name: string) => CATEGORY_ICONS[name] ?? Tag;

const h2 = "m-0 mb-1.5 text-[22px] font-semibold tracking-[-0.015em]";
const lede = "m-0 mb-5 text-base text-muted-foreground";
const more = "mt-3.5 inline-block rounded text-base text-accent cursor-pointer hover:underline underline-offset-4";
const quiet = "rounded text-sm text-muted-foreground cursor-pointer hover:text-foreground underline-offset-4 hover:underline";

function Money({ minor, pence = "text-muted-foreground font-normal" }: { minor: bigint; pence?: string }) {
  const m = splitMoney(minor);
  return <>{m.whole}<span className={pence}>{m.pence}</span></>;
}

/* ---------- Safe-to-spend gauge ---------- */
const SEGMENTS = 28, R = 104, SW = 10, SWEEP = 240;
const polar = (deg: number, r = R) => { const a = ((deg - 90) * Math.PI) / 180; return [120 + r * Math.cos(a), 120 + r * Math.sin(a)] as const; };
const arc = (from: number, to: number, r = R) => { const [x1, y1] = polar(from, r), [x2, y2] = polar(to, r); return `M${x1.toFixed(2)} ${y1.toFixed(2)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`; };
function Gauge({ afterMinor, fraction, tone, label }: { afterMinor: bigint; fraction: number; tone: GaugeTone; label: string }) {
  const lit = tone === "negative" ? 0 : litSegments(fraction, SEGMENTS);
  const pitch = SWEEP / SEGMENTS, pad = ((SW + 5) / (2 * Math.PI * R)) * 360;
  const colour = tone === "low" ? "var(--accent)" : "var(--money-in)";
  return (
    <div role="img" aria-label={label} className="relative mx-auto w-[240px] max-w-full shrink-0">
      <svg viewBox="0 0 240 212" className="block w-full" aria-hidden>
        {Array.from({ length: SEGMENTS }, (_, i) => {
          const start = -SWEEP / 2 + i * pitch + pad / 2, end = -SWEEP / 2 + (i + 1) * pitch - pad / 2;
          const on = i < lit;
          return <path key={i} d={arc(start, Math.max(start + 0.01, end))} fill="none" strokeWidth={SW} strokeLinecap="round"
            className={on ? "vq-seg" : undefined} style={{ stroke: on ? colour : "var(--faint)", ["--i" as string]: i }} />;
        })}
      </svg>
      <div className="pointer-events-none absolute inset-x-0 top-[30%] text-center">
        <p className="m-0 text-sm text-muted-foreground">Left to spend</p>
        <p className={cn("m-0 mt-0.5 text-[34px] font-semibold leading-none tracking-[-0.03em]", tone === "negative" && "text-danger")}><Money minor={afterMinor} /></p>
      </div>
    </div>
  );
}

/* ---------- Wallet ---------- */
function Wallet({ accounts, onOpen }: { accounts: HomeAccount[]; onOpen: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const n = accounts.length;
  const step = n > 1 ? Math.max(28, Math.min(62, Math.round(186 / (n - 1)))) : 0;
  if (n === 0) return <p className="m-0 text-base text-muted-foreground">No accounts in your totals yet.</p>;
  return (
    <div onKeyDown={(e) => { if (e.key === "Escape" && open) { setOpen(false); toggle.current?.focus(); } }}>
      <button ref={toggle} type="button" aria-expanded={open} aria-controls="vq-wallet" onClick={() => setOpen(!open)} className={cn(lede, "cursor-pointer rounded text-left hover:text-foreground")}>
        {open ? "Tap here to stack them back up" : "Tap the stack to spread it out"}
      </button>
      <div id="vq-wallet" className={cn("vq-wallet", open && "open")} style={{ ["--n" as string]: n, ["--step-c" as string]: `${step}px` }}
        onClick={() => { if (!open) setOpen(true); }}>
        {accounts.map((a, i) => {
          const { line, minor } = walletLine(a, kindLabel(a.kind)), style = walletStyle(a.kind, a.provider, a.name), logo = institutionLogo(a.provider) ?? institutionLogo(a.name);
          return (
            <button key={a.id} type="button" tabIndex={open ? 0 : -1} data-account-id={a.id} aria-label={`${a.name}, ${line}, ${formatMinor(minor)}${open ? "" : ". Spread the stack to open"}`}
              onClick={(e) => { if (!open) return; e.stopPropagation(); onOpen(a.id); }}
              className="vq-wallet-card cursor-pointer" style={{ ["--i" as string]: i, background: bankGradient(style) }}>
              <span className="flex min-w-0 items-center gap-3">
                {logo && <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white p-1.5 shadow-sm"><img src={logo} alt="" className="h-full w-full object-contain" /></span>}
                <span className="min-w-0"><span className="block truncate text-lg font-[650] tracking-[-0.01em] sm:text-xl">{a.name}</span><span className="mt-0.5 block text-[13px] opacity-85">{line}</span></span>
              </span>
              <span className="shrink-0 text-[22px] font-semibold tracking-[-0.02em] sm:text-[26px]"><Money minor={minor} pence="text-[15px] font-medium opacity-85" /></span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- Calendar ---------- */
function Calendar({ days, label }: { days: (CalendarDay | null)[]; label: string }) {
  return (
    <div className="max-w-[560px]">
      <div aria-hidden className="grid grid-cols-[repeat(7,minmax(0,1fr))] gap-x-[5px] pb-1.5 text-center text-[13px] text-muted-foreground">{["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i}>{d}</span>)}</div>
      <ol aria-label={label} className="m-0 grid list-none grid-cols-[repeat(7,minmax(0,1fr))] gap-x-[5px] gap-y-1 p-0">
        {days.map((d, i) => {
          if (!d) return <li key={`b${i}`} aria-hidden />;
          const spent = d.spentMinor > 0n, bill = d.future && d.billMinor > 0n;
          const text = `${dayMonth(d.date)}${d.today ? ", today" : ""}${spent ? `, spent ${formatMinor(d.spentMinor)}` : d.future ? "" : ", nothing spent"}${d.billMinor > 0n ? `, bills ${formatMinor(d.billMinor)} due` : ""}`;
          return (
            <li key={d.date} className={cn("flex min-h-[48px] min-w-0 flex-col justify-between overflow-hidden rounded-[10px] px-1 py-1 text-[11px] text-muted-foreground sm:aspect-[1/0.82] sm:px-[7px] sm:py-1.5 sm:text-xs", d.today && "outline-2 -outline-offset-2 outline-accent outline-solid")}
              style={{ ...(spent ? { background: `color-mix(in srgb, var(--foreground) ${Math.round(8 + d.level * 24)}%, transparent)` } : {}), ...(bill && !d.today ? { boxShadow: "inset 0 0 0 1.5px var(--accent)" } : {}) }}>
              <span className="sr-only">{text}</span>
              <span aria-hidden>{d.day}</span>
              <span aria-hidden className={cn("truncate text-right text-[12px] leading-tight sm:text-sm", bill ? "text-accent" : "text-foreground")}>{spent ? pounds(d.spentMinor) : bill ? pounds(d.billMinor) : ""}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/* ---------- Where it went ring ---------- */
const RR = 78, RSW = 14, RGAP = 3.5;
function Ring({ slices, cats, totalMinor, label }: { slices: RingSlice[]; cats: { name: string; color: string }[]; totalMinor: bigint; label: string }) {
  return (
    <div role="img" aria-label={label} className="relative mx-auto mb-6 w-[220px] max-w-full">
      <svg viewBox="0 0 220 220" className="block w-full" aria-hidden>
        <g transform="translate(-10 -10)">
          {slices.length === 1
            ? <circle cx={120} cy={120} r={RR} fill="none" strokeWidth={RSW} stroke={cats[0].color} />
            : slices.map((s, i) => {
              const from = s.start + RGAP / 2, to = Math.max(from + 0.01, s.end - RGAP / 2);
              return <path key={cats[i].name} d={arc(from, to, RR)} fill="none" strokeWidth={RSW} strokeLinecap="round" stroke={cats[i].color} />;
            })}
          {slices.map((s, i) => {
            if (!s.icon) return null;
            const [x, y] = polar(s.mid, RR), Icon = iconFor(cats[i].name);
            return <g key={`i${cats[i].name}`}><circle cx={x} cy={y} r={12} fill={cats[i].color} stroke="var(--background)" strokeWidth={2.5} /><Icon x={x - 7} y={y - 7} width={14} height={14} color="#151a2e" strokeWidth={2.2} /></g>;
          })}
        </g>
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <p className="m-0 text-sm text-muted-foreground">Spent</p>
        <p className="m-0 text-[26px] font-semibold leading-tight tracking-[-0.02em]"><Money minor={totalMinor} /></p>
      </div>
    </div>
  );
}

type Data = HomeData & { budgets?: BudgetSet | null };
export function HomeScreen({ userId, data, state, error, stale = false, reload, onNavigate, onOpenAccount, onOpenTransaction }: { userId: string; data?: Data; stale?: boolean; state: "loading" | "ready" | "error"; error?: string; reload: () => void; onNavigate: (hash: string) => void; onOpenAccount: (id: string) => void; onOpenTransaction: (id: string) => void }) {
  const view = useMemo(() => {
    if (!data) return null;
    const t = today(), tags = tagMap(data.customTags), thisMonth = t.slice(0, 7);
    const base = { transactions: data.transactions, tags, dashboardTagIds: data.dashboardTagIds };
    const month = spendingForMonth({ ...base, month: thisMonth });
    const last = spendingForMonth({ ...base, month: prevMonth(thisMonth) });
    const recurring = detectRecurring(data.transactions, data.events.map((e) => e.name));
    const windowPayday = effectivePayday(nextPayday({ today: t, events: data.events, recurring, after: "tomorrow" }), data.payday ?? null, t, "tomorrow");
    const until = windowPayday?.date ?? addDays(t, 30);
    const balance = balanceAfterBills({ accounts: data.accounts, events: data.events, today: t, until });
    const since = lastPayday({ today: t, transactions: data.transactions, recurring, nextPayday: windowPayday?.date });
    const spentSince = spendingBetween({ ...base, startDate: since, endDate: t }).totalMinor;
    const set = data.budgets ?? null;
    const budgetFor = new Map<string, { limitMinor: bigint; progress: Progress }>();
    if (set) for (const b of set.budgets) {
      const names = [...new Set(b.tagIds.map((id) => tags.get(id)?.name).filter((x): x is string => !!x))];
      if (names.length === 1 && !budgetFor.has(names[0])) budgetFor.set(names[0], { limitMinor: BigInt(b.limitMinor), progress: budgetProgress(b, data.transactions, tags, budgetWindow(set.duration, set.start, t)) });
    }
    const recent = [...data.transactions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
    return {
      t, thisMonth, month, last, windowPayday, until, balance, spentSince, budgetFor, recent, tags,
      gauge: gaugeState(balance.afterMinor, spentSince),
      perDay: perDayAllowance(balance.afterMinor, t, windowPayday?.date),
      wallet: walletAccounts(data.accounts),
      totals: accountTotals(data.accounts),
      calendar: calendarMonth({ month: thisMonth, today: t, spend: spendingByDay({ ...base, month: thisMonth }), events: data.events }),
      coverage: billsCoverage({ accounts: data.accounts, events: data.events, today: t, until }),
      bills: upcomingBills(data.events, t, 3),
      slices: ringSlices(month.categories.map((c) => c.minor)),
      toSort: uncategorisedCount(data.transactions),
      toPlan: recurring.length,
      fresh: data.accounts.filter((a) => a.kind === "current" && a.included !== false && !a.parentAccountId && a.balanceObservedAt).map((a) => a.balanceObservedAt as string).sort().pop(),
      accountName: (id: string | null) => data.accounts.find((a) => a.id === id)?.name,
    };
  }, [data]);

  if (state === "error") return (
    <div className="p-6 text-center"><p role="alert" className="mb-3 text-base">{error}</p>
      <button onClick={reload} className="rounded text-base text-accent cursor-pointer hover:underline underline-offset-4">Try again</button></div>
  );
  if (!view) return <div role="status" aria-label="Loading your money summary" className="space-y-6 px-5 py-10 lg:px-16" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="h-24 max-w-xl animate-pulse rounded-2xl bg-muted motion-reduce:animate-none" />)}</div>;

  const { balance, windowPayday, month, last, gauge, perDay, coverage, totals } = view;
  const diff = month.totalMinor - last.totalMinor, abs = (v: bigint) => (v < 0n ? -v : v);
  const before = windowPayday ? "before payday" : "in the next 30 days";
  const gaugeLabel = `Left to spend after bills: ${formatMinor(balance.afterMinor)}.${gauge.tone === "negative" ? " Bills are more than you have." : ` About ${Math.round(gauge.fraction * 100)}% of your money since payday is left.`}${perDay !== null ? ` ${pounds(perDay)} a day is safe to spend.` : ""}${windowPayday ? ` Payday ${dayMonth(windowPayday.date)}.` : ""}`;
  const groups: { heading: string; rows: typeof view.recent }[] = [];
  for (const tx of view.recent) { const h = dayHeading(tx.date.slice(0, 10), view.t); const g = groups.at(-1); if (g && g.heading === h) g.rows.push(tx); else groups.push({ heading: h, rows: [tx] }); }

  return (
    <div className="mx-auto grid max-w-[1240px] grid-cols-1 gap-x-[88px] px-5 pb-16 pt-8 lg:grid-cols-2 lg:px-16 lg:pt-14">
      {/* 1. Hero: safe-to-spend gauge with the sentence beside it */}
      <header className="mb-14 flex flex-col items-center gap-6 sm:flex-row sm:items-center sm:gap-12 lg:col-span-2">
        <div className="flex flex-col items-center">
          <Gauge afterMinor={balance.afterMinor} fraction={gauge.fraction} tone={gauge.tone} label={gaugeLabel} />
          {perDay !== null && <p aria-hidden className="m-0 -mt-6 text-base">{pounds(perDay)} a day is safe to spend</p>}
          {windowPayday && <p aria-hidden className="m-0 mt-0.5 text-sm text-muted-foreground">Payday {dayMonth(windowPayday.date)}</p>}
        </div>
        <div className="min-w-0 text-center sm:text-left">
          {/* The gauge carries the amount; this is one calm line, not a second headline. */}
          <h1 className={`m-0 max-w-[30ch] text-[22px] font-semibold leading-snug tracking-[-0.015em] ${balance.afterMinor >= 0n ? "" : "text-danger"}`}>
            {balance.afterMinor >= 0n
              ? <>Your bills {windowPayday ? "before payday" : "in the next 30 days"} are covered.</>
              : <>Bills {windowPayday ? "before payday" : "in the next 30 days"} are {formatMinor(-balance.afterMinor)} more than you have.</>}
          </h1>
          <p className="m-0 mt-3 text-[13px] text-muted-foreground">
            {stale && <span role="status">Couldn&rsquo;t refresh, showing your last update. </span>}
            {view.fresh && <>Balances updated {relativeTime(view.fresh, new Date())}</>}
          </p>
        </div>
      </header>

      {/* 2. Accounts */}
      <section aria-labelledby="home-accounts" className="mb-14 min-w-0 lg:mb-16">
        <h2 id="home-accounts" className={h2}>Your accounts</h2>
        <Wallet accounts={view.wallet} onOpen={onOpenAccount} />
        <dl className="m-0 mt-1.5 flex flex-wrap gap-x-7 gap-y-2 text-[15px] text-muted-foreground">
          <div><dt>You have</dt><dd className="m-0 text-[17px] font-medium text-foreground">{formatMinor(totals.positiveMinor)}</dd></div>
          <div><dt>You owe</dt><dd className="m-0 text-[17px] font-medium text-foreground">{formatMinor(-totals.negativeMinor)}</dd></div>
          <div><dt>Net</dt><dd className="m-0 text-[17px] font-medium text-foreground">{formatMinor(totals.netMinor)}</dd></div>
        </dl>
      </section>

      {/* 3. Calendar */}
      <section aria-labelledby="home-month" className="mb-14 min-w-0 lg:mb-16">
        <h2 id="home-month" className={h2}>{monthName(view.thisMonth)}</h2>
        <p className={lede}>What each day cost. Outlined days have a bill due.</p>
        <Calendar days={view.calendar} label={`${monthName(view.thisMonth)} spending by day`} />
        <p className="m-0 mt-4 text-[17px]">Spent <b className="font-semibold">{formatMinor(month.totalMinor)}</b> so far{diff === 0n ? ", the same as last month." : `, ${formatMinor(abs(diff))} ${diff < 0n ? "less" : "more"} than last month.`}</p>
      </section>

      {/* 4. Coming up */}
      <section aria-labelledby="home-bills" className="mb-14 min-w-0 lg:mb-16">
        <h2 id="home-bills" className={h2}>Coming up</h2>
        {coverage.count === 0
          ? <p className="m-0 mb-3.5 mt-3 flex items-baseline gap-2.5 text-base"><i aria-hidden className="h-2 w-2 shrink-0 -translate-y-px rounded-full bg-money-in" />Nothing due {before}</p>
          : coverage.covered
            ? <p className="m-0 mb-3.5 mt-3 flex items-baseline gap-2.5 text-base"><i aria-hidden className="h-2 w-2 shrink-0 -translate-y-px rounded-full bg-money-in" />All covered by {coverage.payer ?? "your current accounts"}, {splitMoney(coverage.availableMinor).whole} available</p>
            : <p className="m-0 mb-3.5 mt-3 flex items-baseline gap-2.5 text-base text-danger"><i aria-hidden className="h-2 w-2 shrink-0 -translate-y-px rounded-full bg-danger" />Short by {formatMinor(coverage.shortMinor)} {before}</p>}
        <ul className="m-0 list-none p-0">
          {view.bills.map((b) => {
            const tile = merchantTile(b.name), overdue = b.date < view.t;
            return (
              <li key={b.id} className="grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3.5 py-2.5">
                <span aria-hidden className="grid h-10 w-10 place-items-center rounded-xl text-[13px] font-bold tracking-[-0.02em] text-white" style={{ background: tile.color }}>{tile.initials}</span>
                <span className="min-w-0"><span className="block truncate text-[17px] leading-tight">{b.name}</span>
                  <span className={cn("block truncate text-sm", overdue ? "text-danger" : "text-muted-foreground")}>{overdue ? `Overdue since ${dayMonth(b.date)}` : cadenceText(b)}{view.accountName(b.account) ? `, ${view.accountName(b.account)}` : ""}</span></span>
                <span className="text-right text-[17px]">{formatMinor(-BigInt(b.amountMinor))}</span>
              </li>
            );
          })}
          {view.bills.length === 0 && <li className="py-1 text-base text-muted-foreground">No unpaid bills in your planner.</li>}
        </ul>
        <button type="button" onClick={() => onNavigate("#planner")} className={more}>All bills</button>
        {view.toPlan > 0 && <p className="m-0 mt-2"><button type="button" onClick={() => onNavigate("#suggestions")} className={quiet}>{view.toPlan} repeating payment{view.toPlan === 1 ? "" : "s"} to plan</button></p>}
      </section>

      {/* 5. Where it went */}
      <section aria-labelledby="home-where" className="mb-14 min-w-0 lg:mb-16">
        <h2 id="home-where" className={h2}>Where it went</h2>
        <p className={lede}>{monthName(view.thisMonth)} so far</p>
        {month.categories.length > 0
          ? <Ring slices={view.slices} cats={month.categories} totalMinor={month.totalMinor} label={`Spent ${formatMinor(month.totalMinor)} in ${monthName(view.thisMonth)}: ${month.categories.map((c) => `${c.name} ${formatMinor(c.minor)}`).join(", ")}`} />
          : <p className="m-0 text-base text-muted-foreground">No spending recorded this month yet.</p>}
        <ul className="m-0 list-none p-0">
          {month.categories.map((c) => {
            const b = view.budgetFor.get(c.name);
            return (
              <li key={c.name}>
                <button type="button" onClick={() => { presetSpendingCategory(c.name, view.thisMonth); onNavigate("#transactions"); }} className="grid w-full grid-cols-[14px_minmax(0,1fr)_auto] items-center gap-3 rounded py-2 text-left text-[17px] cursor-pointer">
                  <i aria-hidden className="h-[3px] w-3.5 rounded-sm" style={{ background: c.color }} />
                  <span className="truncate">{c.name}</span><span>{formatMinor(c.minor)}</span>
                </button>
                {b && (
                  <div className="pb-2 pl-[26px]">
                    <div aria-hidden className="h-1 overflow-hidden rounded-full bg-faint"><i className="block h-full rounded-full" style={{ width: `${b.progress.barPercent}%`, background: b.progress.over ? "var(--danger)" : c.color }} /></div>
                    <p className={cn("m-0 mt-1 text-sm", b.progress.over ? "text-danger" : "text-muted-foreground")}>{b.progress.over ? `${formatMinor(-b.progress.remainingMinor)} over` : `${formatMinor(b.progress.remainingMinor)} remaining of ${formatMinor(b.limitMinor)}`}</p>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <button type="button" onClick={() => onNavigate("#transactions")} className={more}>All spending</button>
        <p className="m-0 mt-2 flex flex-wrap gap-x-5">
          {view.toSort > 0 && <button type="button" onClick={() => onNavigate("#quicktag")} className={quiet}>To sort {view.toSort}</button>}
          <button type="button" onClick={() => onNavigate("#dashboardoptions")} className={quiet}>Choose categories</button>
        </p>
      </section>

      {/* 6. Recent */}
      <section aria-labelledby="home-recent" className="mb-14 min-w-0 lg:mb-16">
        <h2 id="home-recent" className={h2}>Recent</h2>
        <p className={lede}>Across all your accounts</p>
        {groups.length === 0 && <p className="m-0 text-base text-muted-foreground">No transactions yet.</p>}
        {groups.map((g, gi) => (
          <div key={g.heading}>
            <h3 className={cn("m-0 mb-0.5 text-sm font-normal text-muted-foreground", gi > 0 && "mt-6")}>{g.heading}</h3>
            <ul className="m-0 list-none p-0">
              {g.rows.map((tx) => {
                const tile = merchantTile(tx.name), amount = BigInt(tx.amountMinor), acct = view.accountName(tx.account);
                const what = [tx.transferId ? "Transfer" : categoryOf(tx, view.tags), acct].filter(Boolean).join(", ");
                return (
                  <li key={tx.id}>
                    <button type="button" data-transaction-id={tx.id} onClick={() => onOpenTransaction(tx.id)} className="grid w-full grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3.5 rounded py-2.5 text-left cursor-pointer">
                      <span aria-hidden className="grid h-10 w-10 place-items-center rounded-xl text-[13px] font-bold tracking-[-0.02em] text-white" style={{ background: tile.color }}>{tile.initials}</span>
                      <span className="min-w-0"><span className="block truncate text-[17px] leading-tight">{tx.name}</span><span className="block truncate text-sm text-muted-foreground">{what}</span></span>
                      <span className={cn("text-right text-[17px]", amount > 0n && "text-money-in")}>{amount > 0n ? `+${formatMinor(amount)}` : formatMinor(amount)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        <button type="button" onClick={() => onNavigate("#transactions")} className={more}>All transactions</button>
      </section>

      {/* 7. AI insights */}
      <AiCards userId={userId} onNavigate={onNavigate} />
    </div>
  );
}
