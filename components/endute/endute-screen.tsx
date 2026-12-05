"use client";
import { useEffect, useRef, useState } from "react";
import { checkCls, fieldCls as field, labelCls as lbl, quietCls, solidCls } from "@/components/tidy/link";
import { BackLink, h1Cls, h2Cls, pageCls } from "@/components/tidy/section";
import { cn } from "@/lib/utils";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";
import { formatMinor } from "@/lib/home/money";
import { discoverEndute, enduteCommand, stageEndute } from "@/lib/client/endute";
import type { Discovery, Review } from "@/lib/endute/model";
const note = "m-0 text-sm text-muted-foreground";
const box = "mt-0.5 h-5 w-5 shrink-0 accent-[var(--accent)]";
interface Props { userId: string; data?: WorkspaceData; state: "loading" | "ready" | "error"; error?: string; stale?: boolean; reload: () => void; onNavigate: (hash: string) => void }
type Choice = { action: "create" | "match" | "skip"; accountId: string; name: string; allowDuplicate: boolean };

/** Endute discovery and the ONE combined review: create new / match existing / skip, then a single explicit confirmation. */
export function EnduteScreen({ userId, reload, onNavigate }: Props) {
  const [found, setFound] = useState<Discovery | null>(null);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [review, setReview] = useState<Review | null>(null);
  const [useCategories, setUseCategories] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [done, setDone] = useState("");
  const key = useRef<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  async function work(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setMsg("");
    try { await fn(); } catch (e) { if (mounted.current) setMsg(e instanceof Error && e.message ? e.message : "Endute request failed."); } finally { if (mounted.current) setBusy(false); }
  }
  const discover = () => work(async () => {
    const d = await discoverEndute(userId);
    setFound(d); setReview(null); setDone(""); setAck(false);
    setChoices(Object.fromEntries(d.accounts.map((a) => [a.id, { action: a.defaultAction, accountId: "", name: a.name, allowDuplicate: false }])));
  });
  const stage = (days?: number) => work(async () => {
    if (!found) return;
    const selections = found.accounts.filter((a) => a.eligible).map((a) => {
      const c = choices[a.id]; const local = found.localAccounts.find((l) => l.id === c.accountId);
      return { endAccountId: a.id, action: c.action, ...(c.action === "match" ? { accountId: c.accountId || null, accountVersion: local?.version ?? null } : {}), ...(c.action === "create" ? { name: c.name } : {}), ...(c.allowDuplicate ? { allowDuplicate: true } : {}) };
    });
    key.current = crypto.randomUUID();
    const r = await stageEndute(userId, { selections, useCategories, autoRefresh, ...(days ? { historyDays: days } : {}) });
    setReview(r); setAck(false);
  });
  const confirm = () => work(async () => {
    if (!review || !ack) return;
    key.current ??= crypto.randomUUID();
    const r = await enduteCommand<{ accounts: number; imported: number; transfers: number; incomplete: number; flagged: number }>(userId, "confirm", { previewId: review.previewId, digest: review.digest, acknowledgeCombined: true, autoRefresh, useCategories }, key.current);
    key.current = null; setReview(null); setFound(null); reload();
    setDone(`Imported ${r.imported} transaction(s) from ${r.accounts} account(s). ${r.transfers} transfer pair(s) recognised.${r.incomplete ? ` ${r.incomplete} account(s) had an incomplete run; balances and checkpoints were held back.` : ""}${r.flagged ? ` ${r.flagged} possible transfer(s) were flagged, not paired.` : ""}`);
  });
  const set = (id: string, patch: Partial<Choice>) => setChoices((c) => ({ ...c, [id]: { ...c[id], ...patch } }));
  const picked = found ? found.accounts.filter((a) => a.eligible && choices[a.id]?.action !== "skip") : [];
  const ready = picked.length > 0 && picked.every((a) => choices[a.id].action !== "match" || choices[a.id].accountId);
  return (
    <div className={pageCls}>
      <BackLink label="Bank connections" onClick={() => onNavigate("#bankconnections")} />
      <h1 className={h1Cls}>Endute accounts</h1>
      <div aria-live="polite" className="mt-2">{busy && <p role="status" className="m-0 text-base">Working…</p>}{msg && <p role="alert" className="m-0 text-base text-danger">{msg}</p>}{done && <p role="status" className="m-0 text-base">{done}</p>}</div>
      {!found && !review && (
        <section aria-labelledby="en-read" className="mt-6">
          <h2 id="en-read" className={h2Cls}>Read your accounts from Endute</h2>
          <p className="m-0 mb-3 max-w-[60ch] text-base text-muted-foreground">This reads the connections and accounts Endute already holds. Nothing is saved to your history until you confirm one review.</p>
          <button type="button" className={solidCls} disabled={busy} onClick={() => void discover()}>Read accounts from Endute</button>
        </section>)}
      {found && !review && (
        <section aria-labelledby="en-choose" className="mt-6">
          <h2 id="en-choose" className={h2Cls}>Choose what to import</h2>
          {found.accounts.length === 0 && <p className="m-0 text-base text-muted-foreground">Endute has no accounts yet. Link a bank in Endute first.</p>}
          <ul className="m-0 list-none p-0">{found.accounts.map((a) => { const c = choices[a.id]; return (
            <li key={a.id} className="mt-6 max-w-[560px]">
              <p className="m-0 text-[17px] font-medium">{a.institution}, {a.name} {a.maskedIdentifier ?? ""}</p>
              <p className={note}>{a.type.replace("_", " ")}{a.sandbox ? ", sandbox (synthetic test data)" : ""}</p>
              {a.eligible && a.estimatedRows?.["730"] != null && <p className={note}>About {a.estimatedRows["730"]} transactions in 730 days, {a.estimatedRows["90"] ?? "?"} in the last 90.</p>}
              {a.duplicateOfDirect && <p className={note}>Already connected directly. Skipped by default so it is not counted twice.</p>}
              {!a.eligible ? <p className={note}>{a.reason}</p> : (<div className="mt-2 flex flex-col gap-3">
                <div><label htmlFor={`ea-${a.id}`} className={lbl}>What to do</label>
                  <select id={`ea-${a.id}`} className={field} value={c.action} onChange={(e) => set(a.id, { action: e.target.value as Choice["action"] })}>
                    <option value="create">Create a new Veloquid account</option><option value="match">Match an existing account</option><option value="skip">Skip</option></select></div>
                {c.action === "create" && <input aria-label={`Name for ${a.name}`} className={field} value={c.name} maxLength={80} onChange={(e) => set(a.id, { name: e.target.value })} />}
                {c.action === "match" && <select aria-label={`Existing account for ${a.name}`} className={field} value={c.accountId} onChange={(e) => set(a.id, { accountId: e.target.value })}><option value="">Choose an account</option>{found.localAccounts.filter((l) => l.kind === a.type).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>}
                {a.duplicateOfDirect && c.action !== "skip" && <label className={checkCls}><input type="checkbox" className={box} checked={c.allowDuplicate} onChange={(e) => set(a.id, { allowDuplicate: e.target.checked })} /><span>Count it twice anyway</span></label>}
              </div>)}
            </li>); })}</ul>
          <div className="mt-8 flex max-w-[560px] flex-col gap-1">
            <label className={checkCls}><input type="checkbox" className={box} checked={useCategories} onChange={(e) => setUseCategories(e.target.checked)} /><span>Use Endute&apos;s categories for new transactions</span></label>
            <p className={note}>Only new imports, only when no merchant rule matches, and only when Endute is confident. Anything else stays Uncategorised.</p>
            <label className={checkCls}><input type="checkbox" className={box} checked={autoRefresh} onChange={(e) => setAutoRefresh(e.target.checked)} /><span>Refresh automatically</span></label>
            <div className="mt-2"><button type="button" className={solidCls} disabled={busy || !ready} onClick={() => void stage()}>Read history and review</button></div>
            <p className={cn(note, "mt-1")}>Veloquid keeps up to 1,000 transactions in total. It reads up to 730 days and starts with the longest history that fits; you can change it in the review.</p>
          </div>
        </section>)}
      {review && (<>
        <section aria-labelledby="en-review" className="mt-6">
          <h2 id="en-review" className={h2Cls}>Review before saving</h2>
          <ul className="m-0 list-none p-0">{review.accounts.map((a) => (<li key={a.endAccountId} className="py-2">
            <p className="m-0 text-[17px]">{a.name}</p>
            <p className={note}>{a.newAccount ? "New account" : "Matched account"}, {a.rows} transaction(s)</p>
            {a.balance && <p className={note}>Opening balance from Endute {formatMinor(a.balance.minor)}{a.balance.rounded ? " (rounded to pence)" : ""}{a.balance.asOf ? ` as of ${new Date(a.balance.asOf).toLocaleString("en-GB")}` : ""}</p>}
            {!a.complete && <p role="alert" className="m-0 mt-1 text-sm text-danger">{a.invalid ? `${a.invalid} row(s) could not be read and will be set aside.` : "History is incomplete."} The account is still created with the balance Endute reports now, but the sync checkpoint and refreshed balance are held back until a clean run.</p>}</li>))}</ul>
          <div className="mt-4 flex max-w-[560px] flex-col gap-2">
            <div><label htmlFor="eh-days" className={lbl}>History to import</label>
              <select id="eh-days" className={field} value={review.historyDays} disabled={busy} onChange={(e) => void stage(Number(e.target.value))}>
                {[...new Set([...review.windows.map((w) => w.days), review.historyDays])].sort((a, b) => b - a).map((d) => { const w = review.windows.find((x) => x.days === d); return <option key={d} value={d}>{d} days{w ? `, about ${w.rows} transactions` : ""}</option>; })}
              </select></div>
            <p className={note}>{review.rows.length} transaction(s) in total. Rows marked &ldquo;transfer&rdquo; below will be paired and kept out of spending; anything ambiguous is flagged, never paired.</p>
            <label className={checkCls}><input type="checkbox" className={box} checked={ack} onChange={(e) => setAck(e.target.checked)} /><span>I have reviewed these accounts and transactions and want to save them together.</span></label>
            <div className="flex items-center gap-6"><button type="button" className={cn(quietCls, "text-base")} disabled={busy} onClick={() => { setReview(null); setAck(false); }}>Back</button>
              <button type="button" className={solidCls} disabled={busy || !ack} onClick={() => void confirm()}>Save import</button></div>
          </div>
        </section>
        <section aria-label="Transactions to import" className="mt-12">
          <h2 className={h2Cls}>Transactions</h2>
          <ul className="m-0 max-h-[50vh] list-none overflow-y-auto p-0">{review.rows.slice(0, 300).map((r) => (
            <li key={r.rowId} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-4 py-1.5">
              <span className="min-w-0"><span className="block truncate text-base">{r.description}</span><span className="block text-sm text-muted-foreground">{r.date}{r.transfer ? ", transfer (kept out of spending)" : ""}</span></span>
              <span className={cn("whitespace-nowrap text-base", BigInt(r.amountMinor) > 0n && "text-money-in")}>{BigInt(r.amountMinor) > 0n ? "+" : ""}{formatMinor(r.amountMinor)}</span></li>))}</ul>
          {review.rows.length > 300 && <p className={cn(note, "mt-2")}>Showing the first 300 of {review.rows.length}.</p>}
        </section>
      </>)}
    </div>
  );
}
