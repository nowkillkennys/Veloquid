"use client";
import { useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Card, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EditTransactionSheet } from "@/components/spending/edit-transaction-sheet";
import { buildTransactionRemove, buildTransactionTags, paidFrom, postLedgerCommand, potFor } from "@/lib/client/ledger-command";
import { formatMinor } from "@/lib/home/money";
import { categoryOf, tagMap } from "@/lib/home/spending";
import { setSpendingNote } from "@/components/spending/spending-screen";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";

const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator";
const btn = `inline-flex min-h-[44px] items-center justify-center rounded-xl border border-border px-4 text-sm font-medium cursor-pointer hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50 ${focus}`;
const day = (d: string) => { const x = new Date(/^\d{4}-\d{2}-\d{2}$/.test(d) ? d + "T12:00:00Z" : d); return Number.isNaN(x.getTime()) ? d : x.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }); };

export function TransactionDetailScreen({ transactionId, data, state, error, stale = false, userId, reload, onNavigate }: { transactionId: string | null; userId: string; data?: WorkspaceData; stale?: boolean; state: "loading" | "ready" | "error"; error?: string; reload: () => void; onNavigate: (hash: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [tagging, setTagging] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState("");
  const [note, setNote] = useState("");
  const tagKey = useRef<{ tagId: string; key: string } | null>(null);
  const removeKey = useRef<string | null>(null);
  const tx = data?.transactions.find((t) => t.id === transactionId);
  const tags = useMemo(() => (data ? tagMap(data.customTags) : new Map()), [data]);
  const tagList = useMemo(() => [...tags.values()], [tags]);

  const back = <button type="button" onClick={() => onNavigate("#transactions")} className={`inline-flex min-h-[44px] items-center gap-1 self-start rounded-xl px-1 text-sm font-semibold text-primary cursor-pointer ${focus}`}><ChevronLeft className="h-4 w-4" aria-hidden />Spending</button>;
  if (state === "error") return (
    <div className="p-6 text-center"><p role="alert" className="mb-3 text-sm">{error}</p>
      <button onClick={reload} className={`min-h-[44px] rounded-xl border border-border px-4 py-2 text-sm cursor-pointer ${focus}`}>Try again</button></div>
  );
  if (!data) return <div role="status" aria-label="Loading transaction" aria-busy="true" className="space-y-3 p-4">{[0, 1, 2].map((i) => <div key={i} className="h-32 animate-pulse rounded-3xl bg-muted motion-reduce:animate-none" />)}</div>;
  if (!tx) return <div className="mx-auto flex max-w-3xl flex-col gap-3 p-4">{back}<Card className="text-center"><p role="status" className="text-sm">Transaction not found — it may have been removed.</p></Card></div>;

  const t = tx;
  const account = data.accounts.find((a) => a.id === t.account);
  const category = categoryOf(t, tags);
  const colour = tags.get(t.tagId)?.color ?? "#999999";
  const pot = potFor(t, data.transactions);
  const funded = paidFrom(t, data.transactions);
  const isTransfer = !!t.transferId;
  const isPot = !!t.bankMovement;
  const incoming = BigInt(t.amountMinor) > 0n;
  const posts = t.affectsBalance === true && !!t.account;
  const chips = [isTransfer && "Transfer", t.excludeFromReports && "Not in reports", isPot && "Pot"].filter(Boolean) as string[];
  const ruleEligible = !isTransfer && !isPot;
  const conflict = () => setNote("This transaction changed elsewhere — reloaded the latest details. Check them and try again.");

  async function chooseTag(tagId: string) {
    if (busy || tagId === t.tagId) { if (tagId === t.tagId) setTagging(false); return; }
    setBusy(true); setDialogError("");
    const key = tagKey.current?.tagId === tagId ? tagKey.current.key : crypto.randomUUID();
    tagKey.current = { tagId, key };
    const res = await postLedgerCommand(userId, buildTransactionTags([t.id], tagId, data!.ledgerVersion), key);
    setBusy(false);
    if (res.ok) { tagKey.current = null; setTagging(false); setNote(`Tag changed to ${tags.get(tagId)?.name ?? "the new tag"}.`); reload(); return; }
    if (res.status === 400 || res.status === 401 || res.status === 409) tagKey.current = null;
    if (res.status === 409) { setTagging(false); reload(); conflict(); return; }
    setDialogError(res.message);
  }
  async function remove() {
    if (busy) return;
    setBusy(true); setDialogError("");
    const key = removeKey.current ?? crypto.randomUUID();
    removeKey.current = key; // reused on network error/5xx: the first attempt may have committed
    const res = await postLedgerCommand(userId, buildTransactionRemove(t.id, data!.ledgerVersion), key);
    setBusy(false);
    if (res.ok) { removeKey.current = null; setRemoving(false); reload(); onNavigate("#transactions"); return; }
    if (res.status === 404) { removeKey.current = null; setRemoving(false); setSpendingNote("This transaction was already removed"); reload(); onNavigate("#transactions"); return; }
    if (res.status === 400 || res.status === 401 || res.status === 409) removeKey.current = null;
    if (res.status === 409) { setRemoving(false); reload(); conflict(); return; }
    setDialogError(res.message);
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3 p-4">
      {back}
      {stale && <p role="status" className="text-xs text-muted-foreground">Couldn&rsquo;t refresh — showing your last update</p>}
      {note && <p role="status" className="text-sm text-muted-foreground">{note}</p>}
      <Card aria-label="Summary">
        <h1 className="truncate text-lg font-semibold">{t.name}</h1>
        <p className="mt-0.5 flex items-center gap-2 text-sm text-muted-foreground"><i aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: colour }} />{category}</p>
        <p className="tabular mt-3 text-3xl font-semibold">{incoming ? "+" : ""}{formatMinor(t.amountMinor)}</p>
        {chips.length > 0 && <ul className="m-0 mt-2 flex list-none flex-wrap gap-1.5 p-0">{chips.map((c) => <li key={c} className="rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">{c}</li>)}</ul>}
        {pot && <p data-paid-from className="mt-2 text-sm text-muted-foreground">Paid from your {pot} pot (moved to the current account the same day).</p>}
        {funded && <p className="mt-2 text-sm text-muted-foreground">Funds a purchase: {funded.name}.</p>}
      </Card>
      <Card aria-label="Details"><CardTitle>Details</CardTitle>
        <dl className="m-0 text-sm">
          {([["Date", day(t.date)], ["Account", account?.name ?? "Unassigned (account removed)"], ["Notes", t.notes?.trim() ? t.notes : "No notes"]] as const).map(([k, v]) => <div key={k} className="flex justify-between gap-3 py-1"><dt className="text-muted-foreground">{k}</dt><dd className="m-0 min-w-0 break-words text-right font-medium">{v}</dd></div>)}
        </dl>
        <p className="mt-1 text-xs text-muted-foreground">{posts ? `This entry updates the recorded balance of ${account?.name ?? "its account"} unless it is already included in a balance anchor.` : "History only — this entry does not change a recorded balance."}</p>
        {isTransfer && <p id="tx-edit-reason" className="mt-1 text-xs text-muted-foreground">Internal transfer: both sides are linked and excluded from spending reports. Delete the pair and recreate it to change its details.</p>}
        {!isTransfer && isPot && <p id="tx-edit-reason" className="mt-1 text-xs text-muted-foreground">Pot movements come from your bank and can&rsquo;t be edited; you can change their tag or remove them.</p>}
      </Card>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Transaction actions">
        <button type="button" onClick={() => { setNote(""); setDialogError(""); tagKey.current = null; setTagging(true); }} className={btn}>Change tag</button>
        <button type="button" disabled={isTransfer || isPot} aria-describedby={isTransfer || isPot ? "tx-edit-reason" : undefined} onClick={() => { setNote(""); setEditing(true); }} className={btn}>Edit transaction</button>
        <button type="button" onClick={() => { setNote(""); setDialogError(""); removeKey.current = null; setRemoving(true); }} className={`${btn} text-danger`}>{isTransfer ? "Delete both sides of transfer" : "Remove transaction"}</button>
      </div>
      {ruleEligible && (
        <Card aria-label="Automatic tagging"><CardTitle>Automatic tagging</CardTitle>
          <p className="text-sm text-muted-foreground">Merchant: <span className="font-medium text-foreground">{t.name}</span></p>
          {/* data-auto-tag-transaction lets the legacy rule screen pre-fill this merchant. */}
          <button type="button" data-auto-tag-transaction={t.id} data-merchant={t.name} data-tag-id={t.tagId} onClick={() => onNavigate("#tagrules")} className={`flex min-h-[44px] items-center gap-1 rounded-xl text-sm font-semibold text-primary cursor-pointer ${focus}`}>Always tag this merchant…<ChevronRight className="h-4 w-4" aria-hidden /></button>
        </Card>
      )}

      <EditTransactionSheet tx={t} ledgerVersion={data.ledgerVersion} userId={userId} accounts={data.accounts} tags={tagList} open={editing} onOpenChange={setEditing} onSaved={reload} onConflict={conflict} />
      <Dialog open={tagging} onOpenChange={(o) => { if (!busy) setTagging(o); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Change tag</DialogTitle><DialogDescription>Choose a tag for {t.name}. This marks it as manually tagged.</DialogDescription></DialogHeader>
          <ul className="m-0 flex max-h-[50vh] list-none flex-col overflow-y-auto p-0">{tagList.map((g) => (
            <li key={g.id}><button type="button" aria-pressed={g.id === t.tagId} disabled={busy} onClick={() => chooseTag(g.id)} className={`flex min-h-[44px] w-full items-center gap-2 rounded-xl px-2 text-left text-sm cursor-pointer hover:bg-muted disabled:opacity-60 ${focus}`}>
              <i aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: g.color }} /><span className="flex-1 truncate">{g.name}</span>{g.id === t.tagId && <span className="text-xs text-muted-foreground">Current</span>}</button></li>))}</ul>
          {dialogError && <p role="alert" className="text-sm text-danger">{dialogError}</p>}
          <DialogFooter><button type="button" disabled={busy} onClick={() => setTagging(false)} className={`min-h-[44px] flex-1 rounded-xl border border-border text-sm cursor-pointer disabled:opacity-60 ${focus}`}>Cancel</button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={removing} onOpenChange={(o) => { if (!busy) setRemoving(o); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>{isTransfer ? "Delete both sides of this transfer?" : `Remove ${t.name}?`}</DialogTitle>
            <DialogDescription>Permanently delete this transaction? Its posted balance effect, if any, will be reversed.</DialogDescription></DialogHeader>
          {dialogError && <p role="alert" className="text-sm text-danger">{dialogError}</p>}
          <DialogFooter>
            <button type="button" disabled={busy} onClick={() => setRemoving(false)} className={`min-h-[44px] flex-1 rounded-xl border border-border text-sm cursor-pointer disabled:opacity-60 ${focus}`}>Cancel</button>
            <button type="button" disabled={busy} onClick={remove} className={`min-h-[44px] flex-1 rounded-xl bg-danger text-sm font-semibold text-danger-foreground cursor-pointer disabled:opacity-60 ${focus}`}>{busy ? "Removing…" : isTransfer ? "Delete both sides" : "Remove transaction"}</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
