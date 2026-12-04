"use client";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { formatMinor } from "@/lib/home/money";
import { chartDayLabel, chartSummary, type SpendChart } from "@/lib/spending/chart";
import { cn } from "@/lib/utils";

const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background";
const n = (v: bigint) => Number(v);
const short = (v: number) => { const p = v / 100; return p >= 1000 ? `£${(p / 1000).toFixed(p >= 10000 ? 0 : 1)}k` : `£${Math.round(p)}`; };

function useWidth(): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(320);
  useEffect(() => {
    const el = ref.current; if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setW(Math.max(160, Math.round(el.clientWidth))));
    ro.observe(el); setW(Math.max(160, Math.round(el.clientWidth)));
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

export function SpendLineChart({ chart, compact = false }: { chart: SpendChart; compact?: boolean }) {
  const [ref, width] = useWidth();
  const [sel, setSel] = useState<number | null>(null);
  const dim = chart.daysInMonth, height = compact ? 96 : 200;
  const ml = compact ? 4 : 36, mr = 8, mt = 8, mb = compact ? 4 : 22;
  const pw = width - ml - mr, ph = height - mt - mb;
  const max = Math.max(1, n(chart.totalMinor), ...chart.last.map(n), ...(chart.usual ?? []).map(n), ...(chart.projection ?? []).map(n));
  const x = (d: number) => ml + (dim === 1 ? 0 : ((d - 1) / (dim - 1)) * pw);
  const y = (v: number) => mt + ph - (v / max) * ph;
  const line = (vals: (bigint | null)[], from = 1) => vals.map((v, i) => (v === null ? "" : `${i === 0 ? "M" : "L"}${x(from + i).toFixed(1)},${y(n(v)).toFixed(1)}`)).join("");
  const spent = chart.days.filter((d) => d.cumMinor !== null);
  const thisPath = line(spent.map((d) => d.cumMinor));
  const lastDay = spent.length;
  const area = lastDay > 0 ? `${thisPath}L${x(lastDay).toFixed(1)},${y(0)}L${x(1)},${y(0)}Z` : "";
  const ticks = [1, 8, 15, 22, dim].filter((d, i, a) => a.indexOf(d) === i && (d === dim || dim - d >= 3));
  const shown = sel === null ? null : chart.days[sel - 1];
  const projIdx = shown && chart.projection && chart.todayDay !== null && shown.day >= chart.todayDay ? shown.day - chart.todayDay : null;

  const dayFromX = (clientX: number) => { const r = ref.current!.getBoundingClientRect(); return Math.min(dim, Math.max(1, Math.round(((clientX - r.left - ml) / pw) * (dim - 1)) + 1)); };
  const onPointer = (e: PointerEvent) => setSel(dayFromX(e.clientX));
  const onKey = (e: KeyboardEvent) => {
    const cur = sel ?? chart.todayDay ?? dim;
    const next = e.key === "ArrowLeft" ? cur - 1 : e.key === "ArrowRight" ? cur + 1 : e.key === "Home" ? 1 : e.key === "End" ? dim : null;
    if (e.key === "Escape") { setSel(null); return; }
    if (next === null) return;
    e.preventDefault(); setSel(Math.min(dim, Math.max(1, next)));
  };
  const tipLeft = shown ? Math.min(Math.max(x(shown.day), 70), width - 70) : 0;
  const label = chartSummary(chart);

  return (
    <div>
      <div ref={ref} tabIndex={0} role="group" aria-label="Spending chart. Use the left and right arrow keys to inspect each day." onKeyDown={onKey}
        onFocus={() => setSel((s) => s ?? chart.todayDay ?? dim)} onBlur={() => setSel(null)}
        onPointerDown={onPointer} onPointerMove={(e) => { if (e.pointerType !== "touch" || e.buttons) onPointer(e); }} onPointerLeave={(e) => { if (e.pointerType === "mouse") setSel(null); }}
        className={cn("relative select-none rounded-xl [touch-action:pan-y]", focusRing)}>
        <svg role="img" aria-label={label} width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block overflow-visible">
          <defs><linearGradient id="vq-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style={{ stopColor: "var(--primary)", stopOpacity: 0.28 }} /><stop offset="1" style={{ stopColor: "var(--primary)", stopOpacity: 0 }} /></linearGradient></defs>
          {!compact && [0, 0.5, 1].map((f) => (
            <g key={f}><line x1={ml} x2={width - mr} y1={y(max * f)} y2={y(max * f)} className="stroke-border" strokeWidth={1} />
              <text x={ml - 6} y={y(max * f) + 4} textAnchor="end" className="fill-muted-foreground text-[10px]">{short(max * f)}</text></g>
          ))}
          {!compact && ticks.map((d) => <text key={d} x={x(d)} y={height - 6} textAnchor={d === 1 ? "start" : d === dim ? "end" : "middle"} className="fill-muted-foreground text-[10px]">{d}</text>)}
          <path d={line(chart.last)} fill="none" className="stroke-muted-foreground vq-chart-fade" strokeOpacity={0.55} strokeWidth={1.5} />
          {chart.usual && <path d={line(chart.usual)} fill="none" className="stroke-foreground vq-chart-fade" strokeOpacity={0.4} strokeWidth={1.5} strokeDasharray="1 4" strokeLinecap="round" />}
          {area && <path d={area} fill="url(#vq-area)" className="vq-chart-fade" />}
          {chart.projection && chart.todayDay !== null && <path d={line(chart.projection, chart.todayDay)} fill="none" className="stroke-primary vq-chart-fade" strokeWidth={2} strokeDasharray="5 5" strokeLinecap="round" />}
          {thisPath && <path d={thisPath} pathLength={1} fill="none" className="stroke-primary vq-chart-draw" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />}
          {chart.todayDay !== null && <g><line x1={x(chart.todayDay)} x2={x(chart.todayDay)} y1={mt} y2={mt + ph} className="stroke-muted-foreground" strokeWidth={1} strokeDasharray="2 3" />
            {!compact && <text x={x(chart.todayDay)} y={mt - 1} textAnchor={chart.todayDay > dim - 4 ? "end" : "middle"} className="fill-muted-foreground text-[10px]">Today</text>}</g>}
          {shown && <g>
            <line x1={x(shown.day)} x2={x(shown.day)} y1={mt} y2={mt + ph} className="stroke-foreground" strokeOpacity={0.5} strokeWidth={1} />
            {shown.cumMinor !== null ? <circle cx={x(shown.day)} cy={y(n(shown.cumMinor))} r={4.5} className="fill-primary stroke-card" strokeWidth={2} />
              : projIdx !== null && chart.projection && <circle cx={x(shown.day)} cy={y(n(chart.projection[projIdx]))} r={4} className="fill-card stroke-primary" strokeWidth={2} />}
          </g>}
        </svg>
        {shown && (
          <div aria-hidden className="pointer-events-none absolute top-0 z-10 w-36 -translate-x-1/2 rounded-xl border border-border bg-card px-2.5 py-1.5 text-xs shadow-lg" style={{ left: tipLeft }}>
            <p className="font-semibold">{chartDayLabel(shown.date)}</p>
            {shown.cumMinor !== null ? <>
              <p className="tabular flex justify-between gap-2"><span className="text-muted-foreground">Spent so far</span>{formatMinor(shown.cumMinor)}</p>
              <p className="tabular flex justify-between gap-2"><span className="text-muted-foreground">That day</span>{formatMinor(shown.dailyMinor)}</p>
            </> : projIdx !== null && chart.projection ? <p className="tabular flex justify-between gap-2"><span className="text-muted-foreground">Projected</span>{formatMinor(chart.projection[projIdx])}</p> : <p className="text-muted-foreground">No data</p>}
            {chart.usual && <p className="tabular flex justify-between gap-2"><span className="text-muted-foreground">Usual</span>{formatMinor(chart.usual[shown.day - 1])}</p>}
            <p className="tabular flex justify-between gap-2"><span className="text-muted-foreground">Last month</span>{formatMinor(chart.last[shown.day - 1])}</p>
          </div>
        )}
      </div>
      <p role="status" aria-live="polite" className="sr-only">{shown ? `${chartDayLabel(shown.date)}: ${shown.cumMinor !== null ? `${formatMinor(shown.cumMinor)} spent so far, ${formatMinor(shown.dailyMinor)} that day` : "no spending recorded yet"}` : ""}</p>
      {!compact && (
        <ul className="m-0 mt-1 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-xs text-muted-foreground">
          <li className="flex items-center gap-1.5"><i aria-hidden className="h-0.5 w-4 bg-primary" />This month</li>
          <li className="flex items-center gap-1.5"><i aria-hidden className="h-0.5 w-4 bg-muted-foreground/60" />Last month</li>
          {chart.usual && <li className="flex items-center gap-1.5"><i aria-hidden className="w-4 border-t-2 border-dotted border-foreground/40" />Usual ({chart.usualMonths}-month avg)</li>}
          {chart.projection && <li className="flex items-center gap-1.5"><i aria-hidden className="w-4 border-t-2 border-dashed border-primary" />Projected</li>}
        </ul>
      )}
      <table className="sr-only"><caption>Spending by day, {chart.month}</caption>
        <thead><tr><th scope="col">Day</th><th scope="col">Spent that day</th><th scope="col">Spent so far</th></tr></thead>
        <tbody>{chart.days.map((d) => <tr key={d.day}><th scope="row">{chartDayLabel(d.date)}</th><td>{d.cumMinor === null ? "—" : formatMinor(d.dailyMinor)}</td><td>{d.cumMinor === null ? "—" : formatMinor(d.cumMinor)}</td></tr>)}</tbody></table>
    </div>
  );
}

export function CategoryBar({ chart, onCategory, selected, limit = 5, legend = true }: { chart: SpendChart; onCategory: (name: string) => void; selected?: string; limit?: number; legend?: boolean }) {
  const top = chart.categories.slice(0, limit), rest = chart.categories.slice(limit);
  const restMinor = rest.reduce((s, c) => s + c.minor, 0n), total = chart.categories.reduce((s, c) => s + c.minor, 0n);
  if (total <= 0n) return <p className="text-sm text-muted-foreground">No spending in this month</p>;
  const pct = (m: bigint) => `${Number((m * 100n) / total)}%`;
  return (
    <div>
      <div role="group" aria-label="Spending split by category" className="flex h-3 gap-0.5 overflow-hidden rounded-full">
        {top.map((c) => (
          <button key={c.name} type="button" aria-label={`${c.name} ${formatMinor(c.minor)}, ${pct(c.minor)}. Show in Spending`} aria-pressed={selected === c.name} title={`${c.name} ${formatMinor(c.minor)}`}
            onClick={() => onCategory(c.name)} className={cn("min-w-1 cursor-pointer transition-[flex-grow,opacity] duration-500 motion-reduce:transition-none", selected && selected !== c.name && "opacity-40", focusRing)} style={{ flexGrow: n(c.minor), background: c.color }} />
        ))}
        {restMinor > 0n && <i aria-hidden title={`Other ${formatMinor(restMinor)}`} className="min-w-1 bg-muted-foreground/50" style={{ flexGrow: n(restMinor) }} />}
      </div>
      {legend && (
        <ul className="m-0 mt-2 list-none p-0 text-sm">
          {chart.categories.slice(0, 6).map((c) => (
            <li key={c.name}>
              <button type="button" aria-pressed={selected === c.name} onClick={() => onCategory(c.name)} className={cn("flex min-h-[44px] w-full items-center gap-2 rounded-xl px-1 text-left cursor-pointer hover:bg-muted", focusRing)}>
                <i aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c.color }} />
                <span className="flex-1 truncate">{c.name}</span>
                <span className="tabular text-xs text-muted-foreground">{pct(c.minor)}</span>
                <span className="tabular font-semibold">{formatMinor(c.minor)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Callouts({ chart, max = 3 }: { chart: SpendChart; max?: number }) {
  if (chart.callouts.length === 0) return null;
  return (
    <ul aria-label="Spending insights" className="m-0 flex list-none flex-col gap-1.5 p-0">
      {chart.callouts.slice(0, max).map((c) => (
        <li key={c.id} className="flex items-start gap-2 rounded-xl bg-muted px-3 py-2 text-sm">
          <i aria-hidden className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", c.tone === "up" ? "bg-danger" : c.tone === "down" ? "bg-primary" : "bg-muted-foreground")} />
          <span>{c.text}</span>
        </li>
      ))}
    </ul>
  );
}

/** Full chart for the Spending screen: line chart + insights + category bar. */
export function SmartSpendingChart({ chart, selectedCategory, onCategory }: { chart: SpendChart; selectedCategory?: string; onCategory: (name: string) => void }) {
  return (
    <div className="flex flex-col gap-3">
      <SpendLineChart chart={chart} />
      <Callouts chart={chart} />
      <CategoryBar chart={chart} onCategory={onCategory} selected={selectedCategory} />
    </div>
  );
}

/** Compact variant for Home: sparkline-style chart, one insight and a category bar. */
export function CompactSpendingChart({ chart, onCategory }: { chart: SpendChart; onCategory: (name: string) => void }) {
  return (
    <div className="my-3 flex flex-col gap-2">
      <SpendLineChart chart={chart} compact />
      <Callouts chart={chart} max={1} />
      <CategoryBar chart={chart} onCategory={onCategory} legend={false} />
    </div>
  );
}
