"use client";
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { presetSpendingCategory, presetSpendingSearch } from "@/components/spending/spending-screen";
import { Callouts, SpendLineChart } from "@/components/spending/smart-chart";
import { saveReportGrouping } from "@/lib/client/tag-rules";
import { formatMinor } from "@/lib/home/money";
import { tagMap } from "@/lib/home/spending";
import { sixMonthSpend } from "@/lib/home/average";
import { ringSlices } from "@/lib/home/tidy";
import { monthLabel, shiftMonth } from "@/lib/spending/list";
import { buildSpendChart } from "@/lib/spending/chart";
import { buildReport, GROUPINGS, isGrouping, SPAN, type Grouping } from "@/lib/spending/report";
import { signedText, sixMonthAverageText } from "@/lib/spending/tidy";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";
import { Money } from "@/components/tidy/money";
import { Ring } from "@/components/tidy/ring";
import { BackLink, Failed, h1Cls, Loading, pageCls, Section } from "@/components/tidy/section";
import { fieldCls, labelCls, Toggle } from "@/components/tidy/link";
import { cn } from "@/lib/utils";

const MERCHANT_VIEWS = [["merchants", "By spend"], ["frequency", "By visits"]] as const;
type MerchantView = (typeof MERCHANT_VIEWS)[number][0];
const today = () => new Date().toLocaleDateString("en-CA");
const percent = (permille: number) => `${(permille / 10).toFixed(1)}%`;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const shortMonth = (m: string) => new Date(m + "-01T12:00:00Z").toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" });
const monthBtn = "inline-flex h-11 w-11 items-center justify-center rounded text-muted-foreground cursor-pointer hover:text-foreground disabled:cursor-not-allowed disabled:opacity-30";
const rowBtn = "grid w-full grid-cols-[14px_minmax(0,1fr)_auto_auto] items-center gap-3 rounded py-2 text-left text-[17px] cursor-pointer";

export function ReportScreen({ data, state, error, stale = false, userId, reload, onNavigate }: { userId: string; data?: WorkspaceData; stale?: boolean; state: "loading" | "ready" | "error"; error?: string; reload: () => void; onNavigate: (hash: string) => void }) {
  const current = today().slice(0, 7);
  const [month, setMonth] = useState(current);
  const [merchantView, setMerchantView] = useState<MerchantView>("merchants");
  const [picked, setPicked] = useState<Grouping | null>(null);
  const [note, setNote] = useState("");
  const grouping: Grouping = picked ?? (isGrouping(data?.reportGrouping) ? data.reportGrouping : "Monthly");
  const span = SPAN[grouping];
  const view = useMemo(() => {
    if (!data) return null;
    const tags = tagMap(data.customTags);
    const six = sixMonthSpend(data.transactions, tags, month);
    return {
      report: buildReport({ transactions: data.transactions, tags, month, span }),
      six, sixTop: six.months.reduce((m, v) => (v.minor > m ? v.minor : m), 1n),
      chart: buildSpendChart({ transactions: data.transactions, tags, dashboardTagIds: data.dashboardTagIds, month, today: today() }),
    };
  }, [data, month, span]);

  if (state === "error") return <Failed message={error} retry={reload} />;
  if (!data || !view) return <Loading label="Loading your spend report" />;

  const { report, six } = view;
  const range = report.startMonth === report.endMonth ? monthLabel(month) : `${monthLabel(report.startMonth)} to ${monthLabel(report.endMonth)}`;
  const merchants = merchantView === "merchants" ? report.merchants : report.frequency;
  const changePeriod = async (g: Grouping) => {
    setPicked(g); setNote("");
    const res = await saveReportGrouping(userId, g);
    if (res.ok || res.status === 409) reload();
    if (!res.ok) setNote(`${res.message}. Showing it for now only.`);
  };
  const openCategory = (name: string) => { presetSpendingCategory(name, span === 1 ? month : undefined); onNavigate("#transactions"); };
  const openMerchant = (name: string) => { presetSpendingSearch(name, span === 1 ? month : undefined); onNavigate("#transactions"); };
  const move = (n: number) => setMonth(shiftMonth(month, n));

  return (
    <div className={pageCls}>
      <BackLink label="Spending" onClick={() => onNavigate("#transactions")} />
      <h1 className={h1Cls}>Spend report</h1>
      {stale && <p role="status" className="m-0 mt-2 text-[13px] text-muted-foreground">Couldn&rsquo;t refresh, showing your last update.</p>}
      {note && <p role="alert" className="m-0 mt-2 text-base">{note}</p>}

      <div className="mt-5 flex items-center gap-1">
        <button type="button" aria-label="Previous month" onClick={() => move(-1)} className={monthBtn}><ChevronLeft aria-hidden className="h-5 w-5" /></button>
        <p aria-live="polite" className="m-0 min-w-0 text-center text-[17px] font-medium">{range}</p>
        <button type="button" aria-label="Next month" disabled={month >= current} onClick={() => move(1)} className={monthBtn}><ChevronRight aria-hidden className="h-5 w-5" /></button>
      </div>
      <div className="mt-3 max-w-[260px]">
        <label htmlFor="rp-period" className={labelCls}>Period</label>
        <select id="rp-period" value={grouping} onChange={(e) => { if (isGrouping(e.target.value)) void changePeriod(e.target.value); }} className={fieldCls}>{GROUPINGS.map((g) => <option key={g} value={g}>{g}</option>)}</select>
      </div>
      <p className="m-0 mb-10 mt-2 text-sm text-muted-foreground">Ends at the month shown. These are period totals, not averages.</p>

      {report.rowCount === 0 ? (
        <p role="status" className="m-0 mb-14 text-base text-muted-foreground">No saved transactions in {range}.</p>
      ) : (<>
        <Section id="rp-where" title="Where it went" lede={range}>
          {report.categories.length === 0 ? <p className="m-0 text-base text-muted-foreground">No spending in this period.</p> : (<>
            <Ring slices={ringSlices(report.categories.map((c) => c.minor))} cats={report.categories} label={`Spent ${formatMinor(report.outMinor)} in ${range}: ${report.categories.map((c) => `${c.name} ${formatMinor(c.minor)}`).join(", ")}`}>
              <p className="m-0 text-sm text-muted-foreground">Spent</p>
              <p className="m-0 text-[26px] font-semibold leading-tight tracking-[-0.02em]"><Money minor={report.outMinor} /></p>
            </Ring>
            <ul className="m-0 list-none p-0">
              {report.categories.map((c) => (
                <li key={c.name}>
                  <button type="button" onClick={() => openCategory(c.name)} className={rowBtn}>
                    <i aria-hidden className="h-[3px] w-3.5 rounded-sm" style={{ background: c.color }} />
                    <span className="truncate">{c.name}<span className="sr-only">, {plural(c.count, "transaction", "transactions")}, view in Spending</span></span>
                    <span className="text-sm text-muted-foreground">{percent(c.permille)}</span>
                    <span>{formatMinor(c.minor)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>)}
        </Section>

        <Section id="rp-inout" title="In and out" lede={range}>
          <dl className="m-0 flex flex-wrap gap-x-8 gap-y-3 text-[15px] text-muted-foreground">
            <div><dt>In</dt><dd className={cn("m-0 text-[17px] font-medium", report.inMinor > 0n ? "text-money-in" : "text-foreground")}><Money minor={report.inMinor} sign /></dd></div>
            <div><dt>Out</dt><dd className="m-0 text-[17px] font-medium text-foreground"><Money minor={-report.outMinor} /></dd></div>
            <div><dt>Difference</dt><dd className={cn("m-0 text-[17px] font-medium", report.netMinor > 0n ? "text-money-in" : "text-foreground")}>{signedText(report.netMinor)}</dd></div>
          </dl>
          {report.refundsMinor > 0n && <p className="m-0 mt-3 text-sm text-muted-foreground">Out is after {formatMinor(report.refundsMinor)} of refunds into spending categories.</p>}
        </Section>

        <Section id="rp-merchants" title="Merchants" lede={range}>
          <Toggle label="Sort merchants" value={merchantView} options={MERCHANT_VIEWS} onChange={setMerchantView} />
          {merchants.length === 0 ? <p className="m-0 mt-2 text-base text-muted-foreground">No merchants in this period.</p> : (
            <ol aria-label={merchantView === "merchants" ? "Top merchants by spend" : "Most visited merchants"} className="m-0 mt-2 list-none p-0">
              {merchants.map((m, i) => (
                <li key={m.name}>
                  <button type="button" onClick={() => openMerchant(m.name)} className="grid w-full grid-cols-[22px_minmax(0,1fr)_auto] items-center gap-3 rounded py-2 text-left cursor-pointer">
                    <span className="text-sm text-muted-foreground">{i + 1}</span>
                    <span className="min-w-0"><span className="block truncate text-[17px] leading-tight">{m.name}</span><span className="block text-sm text-muted-foreground">{plural(m.count, "transaction", "transactions")}</span></span>
                    <span className="text-right text-[17px]">{merchantView === "merchants" ? formatMinor(m.minor) : plural(m.count, "visit", "visits")}</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </Section>
      </>)}

      <Section id="rp-six" title="Six months" lede={sixMonthAverageText(six.meanMinor)}>
        <div role="img" aria-label={`Spending by month: ${six.months.map((m) => `${monthLabel(m.month)} ${formatMinor(m.minor)}`).join(", ")}`} className="max-w-[480px]">
          <div aria-hidden className="flex h-[96px] items-end gap-2">
            {six.months.map((m) => <i key={m.month} className="flex-1 rounded-t-md" style={{ height: `${Math.max(3, Number(((m.minor > 0n ? m.minor : 0n) * 96n) / view.sixTop))}px`, background: m.month === month ? "var(--accent)" : "color-mix(in srgb, var(--foreground) 22%, transparent)" }} />)}
          </div>
          <div aria-hidden className="mt-1.5 flex gap-2 text-center text-[13px] text-muted-foreground">{six.months.map((m) => <span key={m.month} className="flex-1">{shortMonth(m.month)}</span>)}</div>
        </div>
        <p className="m-0 mt-3 text-sm text-muted-foreground">Recorded months only, {monthLabel(six.months[0].month)} to {monthLabel(six.months[5].month)}. Missing transactions are not estimated.</p>
      </Section>

      <Section id="rp-days" title="Day by day" lede={`${monthLabel(month)}, spending so far against last month`}>
        <SpendLineChart chart={view.chart} />
        <div className="mt-4"><Callouts chart={view.chart} /></div>
      </Section>

      <p className="m-0 text-sm text-muted-foreground">{plural(report.rowCount, "saved record", "saved records")} in {range}. Transfers and entries marked &lsquo;not in reports&rsquo; are left out.</p>
    </div>
  );
}
