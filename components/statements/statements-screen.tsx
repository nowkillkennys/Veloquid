"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Failed, Frame, Loading, Part, area, btn, fileCls, field, lbl, primaryBtn, tick } from "@/components/settings/frame";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";
import { tagMap } from "@/lib/home/spending";
import { formatMinor } from "@/lib/home/money";
import {
  AI_LABEL, CSV_HEADER, afterCsvEdit, busyBlock, createReadGuard, readStatementFile, DEBT_KINDS, FIGURE_LABELS, MAX_FILE_BYTES, aiSuggestions, appendAiRows, aprOffer, balancePrefillFromAi, buildImportCommand,
  buildImportRows, buildStatementBody, balanceDefaults, needsOcrReview, ocrPagesOf, parseReviewCsv, saveGate, type BalancePrefill, type Extracted, type ReviewRow,
} from "@/lib/statements/review";
import { extractStatement, pendingKey, postStatementCommand, readStatementHistory, resolvePending, type Attempt, type SavedStatement } from "@/lib/client/statements";

const check = "flex min-h-[44px] items-start gap-2.5 py-2 text-base cursor-pointer";
const note = "m-0 text-sm text-muted-foreground";
const todayIso = () => new Date().toLocaleDateString("en-CA");
const h3 = "m-0 mb-1 text-base font-semibold";
type Win = { veloquidOfferAprSuggestion?: (v: unknown) => void; veloquidOfferRatesProposal?: (v: unknown) => boolean };

interface Props { userId: string; data?: WorkspaceData; state: "loading" | "ready" | "error"; error?: string; stale?: boolean; reload: () => void; onNavigate: (hash: string) => void }
interface BalanceState { account: string; asOf: string; balance: string; limit: string; payment: string; due: string; confirmed: boolean; applyCurrent: boolean; ocrConfirmed: boolean }

export function StatementsScreen({ userId, data, state, error, stale = false, reload, onNavigate }: Props) {
  const [history, setHistory] = useState<{ version: number; statements: SavedStatement[] } | null>(null);
  const [historyError, setHistoryError] = useState("");
  const [extracted, setExtracted] = useState<Extracted | null>(null);
  const [csv, setCsv] = useState(CSV_HEADER);
  const [review, setReview] = useState<ReviewRow[]>([]);
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [forceOcr, setForceOcr] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null); // uncontrolled: the password is never in React state
  const fileRef = useRef<HTMLInputElement>(null);
  const generation = useRef(createReadGuard()).current;
  const balanceAttempt = useRef<Attempt>({ current: null }).current;
  const importAttempt = useRef<Attempt>({ current: null }).current;

  const preselect = useMemo(() => { const id = new URLSearchParams(location.search).get("account"); return id && data?.accounts.some((a) => a.id === id) ? id : ""; }, [data]);
  const [bal, setBal] = useState<BalanceState>({ account: "", asOf: todayIso(), balance: "", limit: "", payment: "", due: "", confirmed: false, applyCurrent: false, ocrConfirmed: false });
  const [importAccount, setImportAccount] = useState("");
  const [tagId, setTagId] = useState("uncategorised");
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [excluded, setExcluded] = useState<Set<number>>(new Set());
  const [importConfirmed, setImportConfirmed] = useState(false);
  const [importOcr, setImportOcr] = useState(false);
  const [ratesAccount, setRatesAccount] = useState("");
  const seededAccount = useRef(false);
  useEffect(() => {
    if (seededAccount.current || !preselect) return;
    seededAccount.current = true;
    setBal((b) => (b.account ? b : { ...b, account: preselect }));
    setImportAccount((a) => a || preselect);
  }, [preselect]);

  const loadHistory = useCallback(async () => {
    const res = await readStatementHistory(userId);
    if (res.ok) { setHistory({ version: res.version, statements: res.statements }); setHistoryError(""); } else setHistoryError(res.message);
    return res.ok;
  }, [userId]);
  useEffect(() => {
    let alive = true;
    (async () => {
      // An interrupted earlier save is resolved before another can be made.
      for (const [scope, attempt] of [["statement-review", balanceAttempt], ["statement-import", importAttempt]] as const) {
        const key = pendingKey(scope, userId);
        if (key) { try { if (await resolvePending(userId, scope, attempt, key)) reload(); } catch { /* the reads below report problems */ } }
      }
      if (alive) await loadHistory();
    })();
    return () => { alive = false; };
  }, [userId, loadHistory, balanceAttempt, importAttempt]); // eslint-disable-line react-hooks/exhaustive-deps
  // Hand-offs (APR offer, rates proposal) must survive leaving this screen: Insights and Account details read them next.
  useEffect(() => () => { generation.invalidate(); }, []);

  const ocr = needsOcrReview(extracted);
  const ai = aiSuggestions(extracted);
  const tags = useMemo(() => [...tagMap(data?.customTags ?? []).values()], [data]);
  const debts = useMemo(() => (data?.accounts ?? []).filter((a) => DEBT_KINDS.includes(a.kind)), [data]);
  const defaults = useMemo(() => balanceDefaults(extracted, todayIso()), [extracted]);
  const withDefaults = (x: Extracted | null) => (b: BalanceState): BalanceState => ({ ...b, ...balanceDefaults(x, todayIso()), confirmed: false, ocrConfirmed: false });

  const resetFile = () => { setBal(withDefaults(null)); setExtracted(null); setReview([]); setCsv(CSV_HEADER); setPicked(new Set()); setExcluded(new Set()); setImportConfirmed(false); setImportOcr(false); };
  const showReview = (rows: ReviewRow[]) => { setReview(rows); setPicked(new Set(rows.map((_, i) => i))); setExcluded(new Set()); setImportConfirmed(false); setImportOcr(false); };

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || busy) return;
    const input = e.target;
    const password = String(passwordRef.current?.value ?? "");
    if (passwordRef.current) passwordRef.current.value = ""; // cleared as soon as it is read
    const ocrAll = forceOcr, name = file.name, mine = generation.begin();
    // Never associate a new filename with an earlier file's candidates/rows.
    resetFile();
    const w = window as unknown as Win;
    w.veloquidOfferAprSuggestion?.(null); w.veloquidOfferRatesProposal?.(null);
    setFileName(name); setBusy(true); setMessage("");
    void (async () => {
      const read = await readStatementFile(file, () => extractStatement(userId, file, password, ocrAll));
      const ok = read.ok, failure = read.ok ? "" : read.message;
      const nextCsv = read.ok ? read.csv : CSV_HEADER, nextReview = read.ok ? read.review : [], nextExtracted = read.ok ? read.extracted : null;
      if (!generation.isCurrent(mine)) return;
      setBusy(false);
      if (ok) {
        setCsv(nextCsv); showReview(nextReview); setExtracted(nextExtracted); setBal(withDefaults(nextExtracted));
        w.veloquidOfferAprSuggestion?.(aprOffer(nextExtracted));
        setMessage("File read locally. Review before saving.");
      } else { setFileName(""); setMessage(failure || "File read stopped. Select the file again."); }
      input.value = ""; // allows choosing the same file again to retry
    })();
  }

  function previewRows(e: React.FormEvent) {
    e.preventDefault();
    if (busy) { setMessage(busyBlock(true)!); return; }
    try { showReview(parseReviewCsv(csv)); setMessage(""); } catch (err) { setReview([]); setMessage(err instanceof Error ? err.message : "Check the CSV and try again."); }
  }
  function editCsv(value: string) {
    setCsv(value);
    const r = afterCsvEdit(review.length > 0);
    if (r.message) { setReview(r.review); setMessage(r.message); }
  }

  async function saveBalance(e: React.FormEvent) {
    e.preventDefault();
    if (busy || saving) { if (busy) setMessage(busyBlock(true)!); return; }
    const gate = saveGate(bal.confirmed, bal.ocrConfirmed, ocr);
    if (gate) { setMessage(gate); return; }
    const account = data?.accounts.find((a) => a.id === bal.account);
    if (!history) { setMessage(historyError || "Reviewed statements are still loading. Try again."); return; }
    if (!account || !data) { setMessage("Choose an existing account."); return; }
    setSaving(true);
    const res = await postStatementCommand(userId, "statement-review", "/api/statements",
      buildStatementBody(bal, { statements: history.version, account: account.version, ledger: data.ledgerVersion }, fileName), balanceAttempt);
    setSaving(false);
    setMessage(res.ok ? "Reviewed statement saved. History import remains a separate reviewed action." : res.message);
    if (res.ok) setBal((b) => ({ ...b, confirmed: false, ocrConfirmed: false }));
    if (res.ok || res.kind !== "failed") { await loadHistory(); reload(); }
  }
  async function importHistory(e: React.FormEvent) {
    e.preventDefault();
    if (busy || saving) { if (busy) setMessage(busyBlock(true)!); return; }
    const gate = saveGate(importConfirmed, importOcr, ocr);
    if (gate) { setMessage(gate); return; }
    if (!importAccount || !data) { setMessage("Choose an account."); return; }
    const rows = buildImportRows(review, picked, excluded, importAccount, tagId);
    if (!rows.length) { setMessage("Select at least one row to import."); return; }
    setSaving(true);
    const res = await postStatementCommand(userId, "statement-import", "/api/ledger", buildImportCommand(rows, fileName, data.ledgerVersion), importAttempt);
    setSaving(false);
    if (res.ok) { setReview([]); setCsv(CSV_HEADER); setMessage("History imported. Account balances were kept."); } else setMessage(res.message);
    if (res.ok || res.kind !== "failed") reload();
  }

  function useAi(kind: "balance" | "rows" | "rates") {
    if (!ai || busy) return;
    if (kind === "balance") {
      const p: BalancePrefill = balancePrefillFromAi(ai);
      setBal((b) => ({ ...b, asOf: p.date || defaults.asOf, balance: p.balance || defaults.balance, limit: p.limit || defaults.limit, payment: p.payment || defaults.payment, due: p.due || defaults.due, confirmed: false, ocrConfirmed: false }));
      setMessage("AI figures filled in. Check them against the statement before saving.");
    } else if (kind === "rows") {
      const r = appendAiRows(csv, ai.transactions); // appended below anything typed; never overwrites
      setCsv(r.csv); setReview([]);
      setMessage(r.appended ? "AI rows added below your existing CSV rows. Check them, then choose Preview rows." : "AI rows put in the CSV draft. Check them, then choose Preview rows.");
    } else {
      const id = ratesAccount || debts[0]?.id;
      const ok = id && (window as unknown as Win).veloquidOfferRatesProposal?.({ accountId: id, rates: ai.rates, source: "AI reading of imported statement" });
      if (!ok) { setMessage("These rates could not be prepared. Enter them manually."); return; }
      const u = new URL(location.href);
      u.searchParams.set("account", id);
      u.hash = "accountdetail";
      history_push(u);
    }
  }

  if (state === "error" && !data) return <Frame title="Statements" back="#accounts" backLabel="Accounts" onNavigate={onNavigate}><Failed message={error} retry={reload} /></Frame>;
  if (!data) return <Loading label="Loading statements" />;
  const accounts = data.accounts;
  const figures = Object.entries(extracted?.candidates ?? {}).filter(([, v]) => v.value != null);
  const accountOptions = <>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</>;
  const toggle = (set: Set<number>, i: number, on: boolean) => { const n = new Set(set); if (on) n.add(i); else n.delete(i); return n; };

  return (
    <Frame title="Import a statement" back="#accounts" backLabel="Accounts" onNavigate={onNavigate}>
      {stale && <p role="status" className={note}>Couldn&rsquo;t refresh, showing your last update</p>}
      <section aria-label="Choose a statement file" className="flex max-w-lg flex-col gap-4">
        <p className={note}>PDFs are extracted locally in an isolated worker. Nothing goes to a bank. If automatic AI is on (Settings, Insights &amp; AI), the PDF, or for a password-protected PDF only its locally extracted text, is also sent to Google Gemini to suggest figures; suggestions are never saved without your review. Files are temporary; review and confirm every saved change.</p>
        <div><label htmlFor="statement-password" className={lbl}>PDF password (if required)</label>
          <input id="statement-password" ref={passwordRef} type="password" autoComplete="off" maxLength={256} disabled={busy} aria-describedby="statement-password-help" className={field} />
          <p id="statement-password-help" className={`${note} mt-1`}>Enter the PDF password before choosing the file. It is used only to unlock this upload locally, then cleared. Text PDFs: up to 50 pages; OCR: up to 10 pages. If figures are missing, select OCR for all pages and choose the file again.</p></div>
        <label className={check}><input id="statement-force-ocr" type="checkbox" checked={forceOcr} disabled={busy} onChange={(e) => setForceOcr(e.target.checked)} className={`${tick} mt-0.5`} />Use OCR for all pages (for scanned or partly scanned PDFs)</label>
        <div><label htmlFor="statement-file" className={lbl}>PDF or CSV (up to 5 MiB)</label>
          <input id="statement-file" ref={fileRef} type="file" accept="application/pdf,text/csv,.csv,.pdf" disabled={busy} onChange={onFile} className={fileCls} /></div>
        <p id="statement-message" role="status" className="m-0 text-base">{message || fileName}</p>
      </section>

      {extracted && (
        <Part id="stmt-extracted" title="What the file says" className="gap-4">
          <details><summary className="min-h-[44px] cursor-pointer py-2.5 text-base text-muted-foreground hover:text-foreground">Extracted PDF text, to review against your statement</summary>
            <textarea readOnly rows={12} value={extracted.text} aria-label="Extracted PDF text" className={`${area} mt-2 font-mono text-xs`} /></details>
          <p className={note}>PDF layouts differ. Automatic balance candidates can be missing or ambiguous. For transaction history, enter or paste reviewed CSV rows below; PDF transaction tables are not automatically posted.</p>
          <section aria-label="Suggested statement figures">
            <h3 className={h3}>Suggested figures, check against the original</h3>
            {ocr && <p role="status" className={note}>Local OCR was used on page{ocrPagesOf(extracted).length === 1 ? "" : "s"} {ocrPagesOf(extracted).join(", ")}. Enter the checked figures below; OCR suggestions are not filled into the save form.</p>}
            {(extracted.extraction?.warnings ?? []).map((w, i) => <p key={i} className={note}>{w}</p>)}
            {figures.map(([key, v]) => (
              <div key={key} className="flex justify-between gap-3 py-1 text-base"><span>{FIGURE_LABELS[key] ?? key}<span className="block text-sm text-muted-foreground">{v.confidence === "high" ? "Text match, verify" : "Needs review"}, page {[...new Set((v.provenance ?? []).map((p) => p.page))].join(", ")}</span></span><span className="tabular">{v.value}</span></div>
            ))}
            {figures.length === 0 && <p className="m-0 text-base">No reliable labelled figures were found. Enter the figures manually.</p>}
            <p className={`${note} mt-1`}>Nothing is saved until you confirm. For repayment scenarios, review any suggested APR in <button type="button" onClick={() => onNavigate("#insights")} className="text-accent underline-offset-4 hover:underline cursor-pointer">Money insights</button>.</p>
          </section>
          <AiPanel extracted={extracted} debts={debts.map((a) => ({ id: a.id, name: a.name }))} ratesAccount={ratesAccount || debts[0]?.id || ""} setRatesAccount={setRatesAccount} use={useAi} />
        </Part>
      )}

      <Part id="stmt-balance-title" title="Record a reviewed statement balance">
        <form id="statement-balance-form" onSubmit={saveBalance} noValidate className="flex max-w-lg flex-col gap-4" aria-label="Record a reviewed statement balance">
          <div><label htmlFor="stmt-account" className={lbl}>Existing account</label>
            <select id="stmt-account" required value={bal.account} onChange={(e) => setBal({ ...bal, account: e.target.value })} className={field}><option value="">Choose an account</option>{accountOptions}</select></div>
          <div><label htmlFor="stmt-asof" className={lbl}>Statement closing date</label>
            <input id="stmt-asof" type="date" min="1900-01-01" max={todayIso()} required value={bal.asOf} onChange={(e) => setBal({ ...bal, asOf: e.target.value })} className={field} /></div>
          <div><label htmlFor="stmt-balance" className={lbl}>Closing balance / amount owed (£)</label>
            <input id="stmt-balance" type="number" step="0.01" required value={bal.balance} onChange={(e) => setBal({ ...bal, balance: e.target.value })} className={field} /></div>
          <div><label htmlFor="stmt-limit" className={lbl}>Credit limit or overdraft (£), optional (blank keeps existing value)</label>
            <input id="stmt-limit" type="number" min="0" step="0.01" value={bal.limit} onChange={(e) => setBal({ ...bal, limit: e.target.value })} className={field} /></div>
          <div><label htmlFor="stmt-payment" className={lbl}>Minimum payment (£), optional (blank keeps existing value)</label>
            <input id="stmt-payment" type="number" min="0" step="0.01" value={bal.payment} onChange={(e) => setBal({ ...bal, payment: e.target.value })} className={field} /></div>
          <div><label htmlFor="stmt-due" className={lbl}>Payment due date, optional (blank keeps existing value)</label>
            <input id="stmt-due" type="date" value={bal.due} onChange={(e) => setBal({ ...bal, due: e.target.value })} className={field} /></div>
          <label className={check}><input type="checkbox" required checked={bal.confirmed} onChange={(e) => setBal({ ...bal, confirmed: e.target.checked })} className={`${tick} mt-0.5`} />I checked these figures against the statement and want to save this reviewed statement.</label>
          <label className={check}><input type="checkbox" checked={bal.applyCurrent} onChange={(e) => setBal({ ...bal, applyCurrent: e.target.checked })} className={`${tick} mt-0.5`} />Also rebase the recorded balance from this closing figure, keeping posted transactions dated after the closing date</label>
          <p className={note}>For debts, positive means owed; negative means credit. The default is history only. Rebasing uses an end-of-day closing figure, adds later posted transactions, and does not make a payment. Blank optional fields keep current account metadata.</p>
          {ocr && <label className={check}><input type="checkbox" required checked={bal.ocrConfirmed} onChange={(e) => setBal({ ...bal, ocrConfirmed: e.target.checked })} className={`${tick} mt-0.5`} />I checked every OCR-derived figure against the original PDF.</label>}
          <button type="submit" disabled={saving || busy} className={`${primaryBtn} self-start`}>{saving ? "Saving…" : "Save reviewed balance"}</button>
        </form>
      </Part>

      <Part id="stmt-history-title" title="Import reviewed transaction history">
        <p className={note}>Use Date,Description,Amount,Notes. Dates may be YYYY-MM-DD or DD/MM/YYYY; amounts are signed decimals (negative for outgoing).</p>
        <form id="statement-csv-form" onSubmit={previewRows} className="flex flex-col gap-2">
          <textarea rows={8} maxLength={60000} aria-label="Reviewed CSV" value={csv} onChange={(e) => editCsv(e.target.value)} className={`${area} font-mono text-sm`} />
          <button type="submit" disabled={busy} className={`${btn} self-start`}>Preview rows</button>
        </form>
        {review.length > 0 && (
          <form id="statement-import-form" onSubmit={importHistory} noValidate className="flex flex-col gap-4" aria-label="Import selected history">
            <div><label htmlFor="stmt-import-account" className={lbl}>Account</label>
              <select id="stmt-import-account" required value={importAccount} onChange={(e) => setImportAccount(e.target.value)} className={field}><option value="">Choose an account</option>{accountOptions}</select></div>
            <div><label htmlFor="stmt-import-tag" className={lbl}>Initial tag</label>
              <select id="stmt-import-tag" value={tagId} onChange={(e) => setTagId(e.target.value)} className={field}>{tags.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
            <ul className="m-0 flex list-none flex-col gap-3 p-0" aria-label="Rows to import">
              {review.map((row, i) => (
                <li key={i}>
                  <label className={check}><input type="checkbox" checked={picked.has(i)} onChange={(e) => setPicked(toggle(picked, i, e.target.checked))} className={`${tick} mt-0.5`} /><span className="flex min-w-0 flex-1 justify-between gap-3"><span className="min-w-0">{row.name}<span className="block text-sm text-muted-foreground">{row.date}</span></span><span className="tabular">{row.amount}</span></span></label>
                  <label className="flex min-h-[44px] items-start gap-2.5 pl-[30px] text-sm text-muted-foreground cursor-pointer"><input type="checkbox" checked={excluded.has(i)} onChange={(e) => setExcluded(toggle(excluded, i, e.target.checked))} className={`${tick} mt-0.5`} />This row is an internal movement; exclude it from spending/income reports</label>
                </li>
              ))}
            </ul>
            <label className={check}><input type="checkbox" required checked={importConfirmed} onChange={(e) => setImportConfirmed(e.target.checked)} className={`${tick} mt-0.5`} />I reviewed the selected rows. Import history without changing account balances.</label>
            <p className={note}>Matching saved entries are blocked for duplicate review. At most 200 rows per import; 1,000 saved transactions per workspace.</p>
            {ocr && <label className={check}><input type="checkbox" required checked={importOcr} onChange={(e) => setImportOcr(e.target.checked)} className={`${tick} mt-0.5`} />I checked every OCR-derived figure against the original PDF.</label>}
            <button type="submit" disabled={saving || busy} className={`${primaryBtn} self-start`}>{saving ? "Importing…" : "Import selected history"}</button>
          </form>
        )}
      </Part>

      <Part id="stmt-reviewed-title" title="Reviewed statements">
        {historyError && <p role="alert" className="text-sm text-danger">{historyError}</p>}
        {history && history.statements.length === 0 && <p className={note}>No reviewed statements yet.</p>}
        <ul className="m-0 list-none p-0">
          {history?.statements.slice().reverse().map((s) => (
            <li key={s.id} className="flex justify-between gap-3 py-1.5 text-base"><span className="min-w-0"><span className="block truncate">{s.accountName}, {s.asOf}</span><span className="block text-sm text-muted-foreground">{s.source}, {s.applied ? "balance anchor applied" : "history only"}</span></span><span className="tabular">{formatMinor(s.balanceMinor)}</span></li>
          ))}
        </ul>
      </Part>
    </Frame>
  );
}

function history_push(u: URL) {
  history.pushState(null, "", u);
  dispatchEvent(new HashChangeEvent("hashchange"));
}

function AiPanel({ extracted, debts, ratesAccount, setRatesAccount, use }: { extracted: Extracted; debts: { id: string; name: string }[]; ratesAccount: string; setRatesAccount: (id: string) => void; use: (k: "balance" | "rows" | "rates") => void }) {
  const a = extracted.ai;
  if (!a || a.status === "off") return null;
  if (a.status === "skipped") return <p role="status" className={note}>AI reading skipped: {a.reason}</p>;
  if (a.status === "failed") return <p role="status" className={note}>AI could not read this statement right now. The local extraction above is unaffected.</p>;
  const s = a.suggestions, c = s.closing;
  const lines = ([["Closing date", c.date], ["Closing balance / amount owed (£)", c.balance], ["Credit limit (£)", c.limit], ["Minimum payment (£)", c.minimumPayment], ["Payment due date", c.dueDate]] as [string, string | null][]).filter(([, v]) => v != null);
  const pct = (bps: number) => (bps / 100).toFixed(2);
  return (
    <section aria-label="AI suggestions" className="flex flex-col gap-2">
      <h3 className={h3}>{AI_LABEL}</h3>
      <p className={note}>{a.mode === "text" ? "This PDF is protected, so only the locally extracted text was sent to AI, never the file or password." : "The PDF was sent to AI to read."} Suggestions are never saved automatically: they only fill the forms below, which you check and confirm.</p>
      {lines.length > 0 ? <>
        <h4 className="m-0 mt-2 text-sm text-muted-foreground font-normal">Statement figures</h4>
        {lines.map(([k, v]) => <div key={k} className="flex justify-between gap-3 text-base"><span>{k}</span><span className="tabular">{v}</span></div>)}
        <button type="button" onClick={() => use("balance")} className={`${btn} self-start`}>Use these figures in the balance form</button>
      </> : <p className="m-0 text-base">No statement figures were found.</p>}
      {s.transactions.length > 0 && <>
        <h4 className="m-0 mt-2 text-sm text-muted-foreground font-normal">{s.transactions.length} transaction row{s.transactions.length === 1 ? "" : "s"}</h4>
        <p className={note}>{s.transactions.slice(0, 3).map((t) => `${t.date} ${t.description} ${t.amount}`).join("; ")}{s.transactions.length > 3 ? " …" : ""}</p>
        <button type="button" onClick={() => use("rows")} className={`${btn} self-start`}>Put these rows in the CSV draft</button>
      </>}
      {s.rates.length > 0 && <>
        <h4 className="m-0 mt-2 text-sm text-muted-foreground font-normal">Rates &amp; fees</h4>
        {s.rates.map((r, i) => <div key={i} className="flex justify-between gap-3 text-base"><span>{r.kind.replace("_", " ")}{r.label ? `, ${r.label}` : ""}</span><span className="tabular text-right">{[r.annualRateBps != null ? `${pct(r.annualRateBps)}% APR` : "", r.promoRateBps != null ? `promo ${pct(r.promoRateBps)}% to ${r.promoEndsOn}` : "", r.feeBps != null ? `fee ${pct(r.feeBps)}%` : ""].filter(Boolean).join(", ")}</span></div>)}
        {debts.length > 0 ? <>
          <label htmlFor="stmt-ai-rates-account" className={lbl}>Account for these rates</label>
          <select id="stmt-ai-rates-account" value={ratesAccount} onChange={(e) => setRatesAccount(e.target.value)} className={field}>{debts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
          <button type="button" onClick={() => use("rates")} className={`${btn} self-start`}>Apply to account rates (opens the rates sheet to review)</button>
        </> : <p className={note}>Add a credit account to apply rates.</p>}
      </>}
    </section>
  );
}
