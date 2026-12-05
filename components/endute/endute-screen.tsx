"use client";
import { useEffect, useRef, useState } from "react";
import { Card, CardTitle } from "@/components/ui/card";
import { Frame, btn, field, primaryBtn } from "@/components/settings/frame";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";
import { cash } from "@/lib/monzo/model";
import { discoverEndute, enduteCommand, stageEndute } from "@/lib/client/endute";
import type { Discovery, Review } from "@/lib/endute/model";
const note = "text-xs text-muted-foreground";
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
    <Frame title="Endute accounts" back="#bankconnections" backLabel="Bank connections" onNavigate={onNavigate}>
      <div aria-live="polite">{busy && <p role="status" className="text-sm">Working…</p>}{msg && <p role="alert" className="text-sm text-danger">{msg}</p>}{done && <p role="status" className="text-sm">{done}</p>}</div>
      {!found && !review && (
        <Card><CardTitle>Read your accounts from Endute</CardTitle>
          <p className="text-sm text-muted-foreground">This reads the connections and accounts Endute already holds. Nothing is saved to your history until you confirm one review.</p>
          <button type="button" className={primaryBtn} disabled={busy} onClick={() => void discover()}>Read accounts from Endute</button></Card>)}
      {found && !review && (
        <Card><CardTitle>Choose what to import</CardTitle>
          {found.accounts.length === 0 && <p className="text-sm text-muted-foreground">Endute has no accounts yet. Link a bank in Endute first.</p>}
          {found.accounts.map((a) => { const c = choices[a.id]; return (
            <div key={a.id} className="mb-2 rounded-xl border border-border p-3 text-sm">
              <strong>{a.institution}</strong> · {a.name} {a.maskedIdentifier ?? ""} <span className={note}>({a.type.replace("_", " ")}{a.sandbox ? ", sandbox" : ""})</span>
              {a.eligible && a.estimatedRows?.["730"] != null && <p className={note}>About {a.estimatedRows["730"]} transactions in 730 days, {a.estimatedRows["90"] ?? "?"} in the last 90.</p>}
              {a.duplicateOfDirect && <p className={note}>Already connected directly. Skipped by default so it is not counted twice.</p>}
              {!a.eligible ? <p className={note}>{a.reason}</p> : (<>
                <label htmlFor={`ea-${a.id}`} className="mt-1 block text-xs font-medium">What to do</label>
                <select id={`ea-${a.id}`} className={field} value={c.action} onChange={(e) => set(a.id, { action: e.target.value as Choice["action"] })}>
                  <option value="create">Create a new Veloquid account</option><option value="match">Match an existing account</option><option value="skip">Skip</option></select>
                {c.action === "create" && <input aria-label={`Name for ${a.name}`} className={field} value={c.name} maxLength={80} onChange={(e) => set(a.id, { name: e.target.value })} />}
                {c.action === "match" && <select aria-label={`Existing account for ${a.name}`} className={field} value={c.accountId} onChange={(e) => set(a.id, { accountId: e.target.value })}><option value="">Choose an account</option>{found.localAccounts.filter((l) => l.kind === a.type).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>}
                {a.duplicateOfDirect && c.action !== "skip" && <label className="mt-1 flex items-center gap-2 text-xs"><input type="checkbox" checked={c.allowDuplicate} onChange={(e) => set(a.id, { allowDuplicate: e.target.checked })} />Count it twice anyway</label>}
              </>)}
            </div>); })}
          <label className="flex items-center gap-2 py-1 text-sm"><input type="checkbox" checked={useCategories} onChange={(e) => setUseCategories(e.target.checked)} />Use Endute&apos;s categories for new transactions</label>
          <p className={note}>Only new imports, only when no merchant rule matches, and only when Endute is confident. Anything else stays Uncategorised.</p>
          <label className="flex items-center gap-2 py-1 text-sm"><input type="checkbox" checked={autoRefresh} onChange={(e) => setAutoRefresh(e.target.checked)} />Refresh automatically</label>
          <button type="button" className={primaryBtn} disabled={busy || !ready} onClick={() => void stage()}>Read history and review</button>
          <p className={note}>Veloquid keeps up to 1,000 transactions in total. It reads up to 730 days and starts with the longest history that fits; you can change it in the review.</p>
        </Card>)}
      {review && (<>
        <Card><CardTitle>Review before saving</CardTitle>
          {review.accounts.map((a) => (<div key={a.endAccountId} className="mb-2 rounded-xl border border-border p-3 text-sm"><strong>{a.name}</strong> · {a.newAccount ? "new account" : "matched account"} · {a.rows} transaction(s)
            {a.balance && <p className={note}>Opening balance from Endute {cash(a.balance.minor)}{a.balance.rounded ? " (rounded to pence)" : ""}{a.balance.asOf ? ` as of ${new Date(a.balance.asOf).toLocaleString("en-GB")}` : ""}</p>}
            {!a.complete && <p role="alert" className="text-sm text-danger">{a.invalid ? `${a.invalid} row(s) could not be read and will be set aside.` : "History is incomplete."} The account is still created with the balance Endute reports now, but the sync checkpoint and refreshed balance are held back until a clean run.</p>}</div>))}
          <label htmlFor="eh-days" className="mt-1 block text-xs font-medium">History to import</label>
          <select id="eh-days" className={field} value={review.historyDays} disabled={busy} onChange={(e) => void stage(Number(e.target.value))}>
            {[...new Set([...review.windows.map((w) => w.days), review.historyDays])].sort((a, b) => b - a).map((d) => { const w = review.windows.find((x) => x.days === d); return <option key={d} value={d}>{d} days{w ? ` · about ${w.rows} transactions` : ""}</option>; })}
          </select>
          <p className={note}>{review.rows.length} transaction(s) in total. Rows marked "transfer" below will be paired and kept out of spending; anything ambiguous is flagged, never paired.</p>
          <label className="flex items-start gap-2 py-1 text-sm"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-1" />I have reviewed these accounts and transactions and want to save them together.</label>
          <div className="flex gap-2"><button type="button" className={btn} disabled={busy} onClick={() => { setReview(null); setAck(false); }}>Back</button>
            <button type="button" className={primaryBtn} disabled={busy || !ack} onClick={() => void confirm()}>Save import</button></div>
        </Card>
        <Card aria-label="Transactions to import"><CardTitle>Transactions</CardTitle>
          <ul className="m-0 max-h-[50vh] list-none overflow-y-auto p-0 text-sm">{review.rows.slice(0, 300).map((r) => <li key={r.rowId} className="flex justify-between gap-2 py-1"><span className="min-w-0 truncate">{r.date} · {r.description}{r.transfer ? " · transfer (kept out of spending)" : ""}</span><span className="tabular">{cash(r.amountMinor)}</span></li>)}</ul>
          {review.rows.length > 300 && <p className={note}>Showing the first 300 of {review.rows.length}.</p>}
        </Card>
      </>)}
    </Frame>
  );
}
