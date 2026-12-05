"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { insightsRequest } from "@/lib/client/insights-api";
import { formatMinor } from "@/lib/home/money";
import { getAprSuggestion, subscribeAprSuggestion } from "@/lib/insights/apr-suggestion";
import type { InsightSnapshot } from "@/lib/insights/contracts";
import {
  SCENARIO_LABELS, blankDraft, blankSplit, buildTerm, currentMonth, isDebtCandidate, MAX_SPLITS, scenarioBody,
  type CardDraft, type Common, type Confirmation, type DebtAccount, type Mode, type ScenarioOut, type SplitDraft,
} from "@/lib/insights/model";
import { CardTerms } from "./card-terms";
import { InsightsAi, type AiResult } from "./insights-ai";
import { btn, fieldCls, lbl, primaryBtn } from "./insights-ui";
import { Toggle } from "@/components/tidy/link";
import { h2Cls, ledeCls } from "@/components/tidy/section";
import { cn } from "@/lib/utils";

type Snapshot = InsightSnapshot & { preview: unknown };
interface Calculation { snapshotId: string; kind: string; results: Record<string, ScenarioOut>; preview: unknown }
const MODES: { value: Mode; label: string; heading: string }[] = [
  { value: "debt", label: "One card", heading: "Repay a card or catalogue account" },
  { value: "portfolio", label: "Compare cards", heading: "Compare repayment strategies" },
  { value: "savings", label: "Savings target", heading: "Plan a savings target" },
];

function Results({ calculation }: { calculation: Calculation }) {
  const entries = Object.entries(calculation.results);
  const assumptions = [...new Set(entries.flatMap(([, r]) => r.assumptions))];
  return (
    <section aria-label="Calculated scenarios" className="mt-6">
      <h3 className="m-0 text-[17px] font-semibold">Calculated scenarios</h3>
      {entries.map(([key, r]) => (
        <div key={key} className="py-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3"><span className="text-base">{SCENARIO_LABELS[key] ?? key}</span>
            <span className="text-base">{r.status === "paid" ? `${r.months} months, ${r.endMonth}, ${formatMinor(r.interestMinor)} interest` : "No payoff date: " + r.status.replaceAll("_", " ")}</span></div>
          {(r.promotions ?? []).map((p, i) => <p key={i} className="m-0 mt-1 text-sm text-muted-foreground">Promotion ends {p.endsOn}: projected balance at the end of {p.measuredMonth} is {formatMinor(p.remainingAtMonthEndMinor)}; the standard annual rate after expiry is {(p.revertsToBps / 100).toFixed(2)}%.</p>)}
        </div>
      ))}
      <ul className="m-0 mt-2 list-disc pl-5 text-sm text-muted-foreground">{assumptions.map((a) => <li key={a}>{a}</li>)}</ul>
    </section>
  );
}

export function MoneyInsights({ userId }: { userId: string }) {
  const [period, setPeriod] = useState(currentMonth());
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [mode, setMode] = useState<Mode>("debt");
  const [drafts, setDrafts] = useState<Record<string, CardDraft>>({});
  const [common, setCommon] = useState<Common>({ startMonth: currentMonth(), budget: "", account: "", savingsAccount: "", target: "", contribution: "" });
  const [confirmations, setConfirmations] = useState<Record<string, Confirmation>>({});
  const [changed, setChanged] = useState<Record<string, boolean>>({});
  const [calculation, setCalculation] = useState<Calculation | null>(null);
  const [scenario, setScenario] = useState<unknown>(null);
  const [preview, setPreview] = useState<unknown>(null);
  const [ai, setAi] = useState<AiResult | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  const alive = useRef(true);
  const busyRef = useRef(false);
  const generation = useRef(0);
  const suggestion = useSyncExternalStore(subscribeAprSuggestion, getAprSuggestion, () => null);

  const invalidate = useCallback(() => { generation.current++; setCalculation(null); setScenario(null); setAi(null); setPreview(null); setConsent(false); }, []);
  const task = useCallback(async (action: (signal: AbortSignal) => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setError("");
    const c = new AbortController(); controller.current = c;
    try { await action(c.signal); }
    catch (e) { if (alive.current && controller.current === c) setError(e instanceof DOMException && e.name === "AbortError" ? "Request cancelled." : e instanceof Error ? e.message || "Unable to complete insights." : "Unable to complete insights."); }
    finally { if (controller.current === c) { busyRef.current = false; controller.current = null; if (alive.current) setBusy(false); } }
  }, []);
  const refresh = useCallback((month: string) => task(async (signal) => {
    const value = await insightsRequest<Snapshot>(userId, "/api/insights?period=" + encodeURIComponent(month), { signal });
    if (!alive.current) return;
    setSnapshot(value); setPeriod(value.period); setConfirmations({}); setChanged({}); invalidate();
  }), [task, userId, invalidate]);
  useEffect(() => {
    alive.current = true;
    void refresh(currentMonth());
    return () => { alive.current = false; controller.current?.abort(); controller.current = null; busyRef.current = false; };
  }, [refresh]);

  const draftOf = (id: string) => drafts[id] ?? blankDraft();
  const forget = (id: string) => {
    setConfirmations((c) => { if (!c[id]) return c; const { [id]: _gone, ...rest } = c; return rest; });
    setChanged((c) => (confirmations[id] ? { ...c, [id]: true } : c));
  };
  const patchDraft = (id: string, patch: Partial<CardDraft>, keep = false) => { setDrafts((d) => ({ ...d, [id]: { ...(d[id] ?? blankDraft()), ...patch } })); if (!keep) forget(id); invalidate(); };
  const patchSplit = (id: string, index: number, patch: Partial<SplitDraft>) => { setDrafts((d) => { const cur = d[id] ?? blankDraft(); return { ...d, [id]: { ...cur, splits: cur.splits.map((s, i) => (i === index ? { ...s, ...patch } : s)) } }; }); forget(id); invalidate(); };
  const resize = (id: string, delta: 1 | -1) => { setDrafts((d) => { const cur = d[id] ?? blankDraft(); const n = Math.max(1, Math.min(MAX_SPLITS, cur.splits.length + delta)); return { ...d, [id]: { ...cur, splits: delta > 0 ? [...cur.splits, ...(n > cur.splits.length ? [blankSplit(cur.splits.length)] : [])] : cur.splits.slice(0, n) } }; }); forget(id); invalidate(); };
  const patchCommon = (patch: Partial<Common>) => { setCommon((c) => ({ ...c, ...patch })); invalidate(); };

  const accounts = (snapshot?.accounts ?? []) as DebtAccount[];
  const cards = accounts.filter(isDebtCandidate);
  const savings = accounts.filter((a) => a.kind === "savings");
  const single = cards.find((a) => a.id === common.account) ?? cards[0];
  const chosen = mode === "debt" ? (single ? [single] : []) : cards.filter((a) => draftOf(a.id).select);

  const confirm = (account: DebtAccount) => void task(async (signal) => {
    const term = buildTerm(account, draftOf(account.id));
    const value = await insightsRequest<Confirmation>(userId, "/api/insights", { method: "POST", signal, body: { action: "confirm", period: snapshot!.period, snapshotId: snapshot!.snapshotId, term } });
    if (!alive.current) return;
    setConfirmations((c) => ({ ...c, [account.id]: value })); setChanged((c) => ({ ...c, [account.id]: false }));
  });
  const calculate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!snapshot) return;
    const gen = generation.current;
    void task(async (signal) => {
      const body = scenarioBody({ mode, snapshotId: snapshot.snapshotId, period: snapshot.period, common, chosen, savingsFallback: savings[0]?.id ?? "", draftOf, confirmations });
      const value = await insightsRequest<Calculation>(userId, "/api/insights", { method: "POST", signal, body });
      if (!alive.current || gen !== generation.current) return;
      setScenario(body); setCalculation(value); setPreview(value.preview); setAi(null); setConsent(false);
    });
  };
  const ask = () => {
    if (!snapshot) return;
    if (!consent) { setError("Review the Google data summary and tick consent first."); return; }
    const gen = generation.current;
    void task(async (signal) => {
      const value = await insightsRequest<AiResult>(userId, "/api/insights/explain", { method: "POST", signal, body: { period: snapshot.period, snapshotId: snapshot.snapshotId, scenario, consent: true } });
      if (alive.current && gen === generation.current) setAi(value);
    });
  };
  const useSuggestion = () => {
    const account = chosen[0];
    if (!suggestion) return;
    if (!account) { setError("Select a card first."); return; }
    patchDraft(account.id, { advanced: false, apr: suggestion.value, source: suggestion.source ?? "User-reviewed statement", date: suggestion.date ?? "", page: suggestion.page ? String(suggestion.page) : "" });
    setError("");
  };
  const switchMode = (m: Mode) => { if (busy) return; setMode(m); invalidate(); setError(""); };

  if (!snapshot) return (
    <section aria-label="Money insights" className="mt-12 min-w-0"><h2 className={h2Cls}>Money insights</h2>
      <p role="status" aria-live="polite" className="m-0 text-base">{busy ? "Loading saved records…" : ""}</p>
      <p role="alert" className="m-0 text-sm text-danger">{!busy ? error : ""}</p>
      {!busy && error && <button type="button" className={btn} onClick={() => void refresh(period)}>Refresh insights</button>}
    </section>
  );
  const heading = MODES.find((m) => m.value === mode)?.heading;
  const eligible = mode === "savings" ? savings.length : cards.length;
  return (
    <div className="min-w-0">
      <section aria-label="Money insights" className="mt-12 min-w-0">
        <h2 className={h2Cls}>Money insights</h2>
        <p className={cn(ledeCls, "mb-3")}>Explore ways to save and repay debt using your recorded information. These are estimates for you to review.</p>
        <form className="flex flex-wrap items-end gap-x-6 gap-y-2" onSubmit={(e) => { e.preventDefault(); void refresh(period); }}>
          <div><label htmlFor="ins-period" className={lbl}>Recorded month</label><input id="ins-period" type="month" required value={period} onChange={(e) => setPeriod(e.target.value)} className={fieldCls} disabled={busy} /></div>
          <button type="submit" className={btn} disabled={busy}>Refresh insights</button>
        </form>
        <p className="m-0 mt-3 text-sm text-muted-foreground">Observed {snapshot.observedAt}. Transfers and report-excluded transactions are omitted. Money in can include refunds.</p>
        <dl className="m-0 mt-3">{snapshot.facts.map((f) => <div key={f.id} className="flex justify-between gap-3 py-1.5 text-base"><dt>{f.label}</dt><dd className="m-0 whitespace-nowrap">{formatMinor(f.amountMinor)}</dd></div>)}</dl>
        <details className="mt-2"><summary className="min-h-[44px] cursor-pointer py-2 text-base text-muted-foreground">Recorded entries behind these totals (kept local)</summary>
          {(snapshot.evidenceRows ?? []).map((t) => <div key={t.id} className="flex justify-between gap-3 py-1 text-sm"><span className="min-w-0 truncate">{t.date}, {t.name}</span><span className="shrink-0 whitespace-nowrap">{formatMinor(t.amountMinor)}</span></div>)}
          {(snapshot.evidenceRows ?? []).length === 0 && <p className="m-0 text-sm text-muted-foreground">No matching recorded entries.</p>}
        </details>
      </section>

      <section aria-label="Repayment and savings scenarios" className="mt-12 min-w-0">
        <h2 className={h2Cls}>Scenarios</h2>
        <Toggle label="Scenario type" value={mode} options={MODES.map((m) => [m.value, m.label] as const)} onChange={switchMode} />
        <h3 className="m-0 mt-3 text-[17px] font-semibold">{heading}</h3>
        {suggestion && mode !== "savings" && (
          <p className="m-0 mt-2 text-base">Unconfirmed statement suggestion: {suggestion.value}% purchase APR{suggestion.page ? `, page ${suggestion.page}` : ""}. Check which balance this rate applies to.{" "}
            <button type="button" className="min-h-[44px] text-accent underline-offset-4 hover:underline cursor-pointer" onClick={useSuggestion}>Use as an editable suggestion</button></p>
        )}
        <form onSubmit={calculate} className="mt-3" noValidate>
          <fieldset disabled={busy} className="m-0 min-w-0 border-0 p-0">
          <div className="max-w-xs"><label htmlFor="ins-start" className={lbl}>First contribution/payment month</label><input id="ins-start" type="month" required value={common.startMonth} onChange={(e) => patchCommon({ startMonth: e.target.value })} className={fieldCls} /></div>
          {mode === "debt" && cards.length > 0 && single && <>
            <div className="mt-3 max-w-xs"><label htmlFor="ins-account" className={lbl}>Account</label>
              <select id="ins-account" value={single.id} onChange={(e) => { patchCommon({ account: e.target.value }); }} className={fieldCls}>{cards.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
            <CardTerms account={single} draft={draftOf(single.id)} mode={mode} confirmation={confirmations[single.id]} changed={!!changed[single.id]} busy={busy}
              onPatch={(p, keep) => patchDraft(single.id, p, keep)} onSplit={(i, p) => patchSplit(single.id, i, p)} onCount={(d) => resize(single.id, d)} onConfirm={() => confirm(single)} />
          </>}
          {mode === "portfolio" && cards.length > 0 && <>
            <div className="mt-3 max-w-xs"><label htmlFor="ins-budget" className={lbl}>Total fixed monthly payment budget (£)</label><input id="ins-budget" type="number" min="0" step="0.01" required value={common.budget} onChange={(e) => patchCommon({ budget: e.target.value })} className={fieldCls} /></div>
            {cards.map((a) => <CardTerms key={a.id} account={a} draft={draftOf(a.id)} mode={mode} confirmation={confirmations[a.id]} changed={!!changed[a.id]} busy={busy}
              onPatch={(p, keep) => patchDraft(a.id, p, keep)} onSplit={(i, p) => patchSplit(a.id, i, p)} onCount={(d) => resize(a.id, d)} onConfirm={() => confirm(a)} />)}
          </>}
          {mode === "savings" && savings.length > 0 && (
            <div className="mt-3 flex max-w-xs flex-col gap-3">
              <div><label htmlFor="ins-savings" className={lbl}>Savings account</label>
                <select id="ins-savings" value={common.savingsAccount || savings[0].id} onChange={(e) => patchCommon({ savingsAccount: e.target.value })} className={fieldCls}>{savings.map((a) => <option key={a.id} value={a.id}>{a.name} — {formatMinor(a.balanceMinor)}</option>)}</select></div>
              <div><label htmlFor="ins-target" className={lbl}>Target total (£)</label><input id="ins-target" type="number" min="0" step="0.01" required value={common.target} onChange={(e) => patchCommon({ target: e.target.value })} className={fieldCls} /></div>
              <div><label htmlFor="ins-contrib" className={lbl}>Proposed monthly contribution (£)</label><input id="ins-contrib" type="number" min="0" step="0.01" required value={common.contribution} onChange={(e) => patchCommon({ contribution: e.target.value })} className={fieldCls} /></div>
            </div>
          )}
          {eligible === 0 && <p className="m-0 mt-3 text-base">No eligible {mode === "savings" ? "savings" : "card/catalogue debt"} accounts. <a href="#bankstart" className="text-accent underline-offset-4 hover:underline">Add an account</a>.</p>}
          </fieldset>
          <div className="mt-6 flex flex-wrap items-center gap-6">
            <button type="submit" className={primaryBtn} disabled={busy || eligible === 0}>Calculate locally</button>
            {busy && <button type="button" className={btn} onClick={() => controller.current?.abort()}>Cancel request</button>}
          </div>
        </form>
        <p role="status" aria-live="polite" className="m-0 mt-2 text-sm text-muted-foreground">{busy ? "Working…" : ""}</p>
        <p role="alert" className="m-0 text-sm text-danger">{error}</p>
        {calculation && <Results calculation={calculation} />}
      </section>

      <InsightsAi enabled={snapshot.ai.enabled} payload={preview ?? snapshot.preview} consent={consent} onConsent={setConsent} busy={busy} ai={ai} onAsk={ask} />
    </div>
  );
}
