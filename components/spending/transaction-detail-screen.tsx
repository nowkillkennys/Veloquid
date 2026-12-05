"use client";
import { displayName } from "@/lib/ui/display-name";
import { useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EditTransactionSheet } from "@/components/spending/edit-transaction-sheet";
import { buildTransactionRemove, buildTransactionTags, paidFrom, postLedgerCommand, potFor } from "@/lib/client/ledger-command";
import { formatMinor } from "@/lib/home/money";
import { categoryOf, tagMap } from "@/lib/home/spending";
import { presetRuleDraft } from "@/lib/tags/rule-draft";
import { setSpendingNote } from "@/components/spending/spending-screen";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";
import { Money } from "@/components/tidy/money";
import { MerchantTile } from "@/components/tidy/tx-row";
import { BackLink, Failed, h2Cls, Loading, pageCls } from "@/components/tidy/section";
import { dangerCls, quietCls, TidyLink } from "@/components/tidy/link";
import { cn } from "@/lib/utils";

const day = (d: string) => { const x = new Date(/^\d{4}-\d{2}-\d{2}$/.test(d) ? d + "T12:00:00Z" : d); return Number.isNaN(x.getTime()) ? d : x.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }); };
/** Time of day when the stored date carries one ("14:05"), else null. */
const time = (d: string) => { if (!/T\d{2}:\d{2}/.test(d)) return null; const x = new Date(d); return Number.isNaN(x.getTime()) ? null : x.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }); };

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

  const back = <BackLink label="Spending" onClick={() => onNavigate("#transactions")} />;
  if (state === "error") return <Failed message={error} retry={reload} />;
  if (!data) return <Loading label="Loading transaction" />;
  if (!tx) return <div className={pageCls}>{back}<p role="status" className="m-0 text-base text-muted-foreground">This transaction wasn&rsquo;t found. It may have been removed.</p></div>;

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
  const conflict = () => setNote("This transaction changed elsewhere, so the latest details are showing. Check them and try again.");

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

  const amount = BigInt(t.amountMinor), at = time(t.date);
  const row = (k: string, v: React.ReactNode) => <div key={k} className="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)] items-baseline gap-4 py-1.5"><dt className="text-base text-muted-foreground">{k}</dt><dd className="m-0 min-w-0 break-words text-[17px]">{v}</dd></div>;
  return (
    <div className={pageCls}>
      {back}
      {stale && <p role="status" className="m-0 mb-2 text-[13px] text-muted-foreground">Couldn&rsquo;t refresh, showing your last update.</p>}
      {note && <p role="status" className="m-0 mb-2 text-base text-muted-foreground">{note}</p>}
      <header aria-label="Summary" className="flex items-center gap-4">
        <MerchantTile name={t.name} size={48} />
        <div className="min-w-0">
          <h1 className="m-0 truncate text-[22px] font-semibold leading-tight tracking-[-0.015em]">{displayName(t.name)}</h1>
          <p className="m-0 mt-0.5 flex items-center gap-2 text-base text-muted-foreground"><i aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: colour }} />{category}</p>
        </div>
      </header>
      <p className={cn("m-0 mt-5 text-[40px] font-semibold leading-none tracking-[-0.03em]", incoming && "text-money-in")}><Money minor={amount} sign pence={incoming ? "font-normal opacity-70" : undefined} /></p>
      {chips.length > 0 && <p className="m-0 mt-3 text-base text-muted-foreground">{chips.join(", ")}</p>}
      {pot && <p data-paid-from className="m-0 mt-2 text-base text-muted-foreground">Paid from your {pot} pot (moved to the current account the same day).</p>}
      {funded && <p className="m-0 mt-2 text-base text-muted-foreground">Funds a purchase: {funded.name}.</p>}

      <section aria-label="Details" className="mt-8">
        <dl className="m-0 max-w-[560px]">
          {row("Date", day(t.date))}
          {at && row("Time", at)}
          {row("Account", account?.name ?? "Unassigned (account removed)")}
          {row("Category", category)}
          {row("Notes", t.notes?.trim() ? t.notes : <span className="text-muted-foreground">No notes</span>)}
        </dl>
        <p className="m-0 mt-3 max-w-[60ch] text-sm text-muted-foreground">{posts ? `This entry updates the recorded balance of ${account?.name ?? "its account"} unless it is already included in a balance anchor.` : "History only. This entry does not change a recorded balance."}</p>
        {isTransfer && <p id="tx-edit-reason" className="m-0 mt-1 max-w-[60ch] text-sm text-muted-foreground">Internal transfer: both sides are linked and excluded from spending reports. Delete the pair and recreate it to change its details.</p>}
        {!isTransfer && isPot && <p id="tx-edit-reason" className="m-0 mt-1 max-w-[60ch] text-sm text-muted-foreground">Pot movements come from your bank and can&rsquo;t be edited; you can change their tag or remove them.</p>}
      </section>
      <div className="mt-4 flex flex-wrap gap-x-6" role="group" aria-label="Transaction actions">
        <TidyLink onClick={() => { setNote(""); setDialogError(""); tagKey.current = null; setTagging(true); }}>Change tag</TidyLink>
        <TidyLink disabled={isTransfer || isPot} aria-describedby={isTransfer || isPot ? "tx-edit-reason" : undefined} onClick={() => { setNote(""); setEditing(true); }}>Edit transaction</TidyLink>
        <button type="button" onClick={() => { setNote(""); setDialogError(""); removeKey.current = null; setRemoving(true); }} className={cn(quietCls, "text-base text-danger hover:text-danger")}>{isTransfer ? "Delete both sides of transfer" : "Remove transaction"}</button>
      </div>
      {ruleEligible && (
        <section aria-labelledby="tx-auto" className="mt-12">
          <h2 id="tx-auto" className={h2Cls}>Automatic tagging</h2>
          <p className="m-0 text-base text-muted-foreground">Merchant: <span className="text-foreground">{t.name}</span></p>
          <TidyLink onClick={() => { presetRuleDraft({ merchant: t.name, tagId: t.tagId }); onNavigate("#tagrules"); }}>Always tag this merchant…</TidyLink>
        </section>
      )}

      <EditTransactionSheet tx={t} ledgerVersion={data.ledgerVersion} userId={userId} accounts={data.accounts} tags={tagList} open={editing} onOpenChange={setEditing} onSaved={reload} onConflict={conflict} />
      <Dialog open={tagging} onOpenChange={(o) => { if (!busy) setTagging(o); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Change tag</DialogTitle><DialogDescription>Choose a tag for {t.name}. This marks it as manually tagged.</DialogDescription></DialogHeader>
          <ul className="m-0 flex max-h-[50vh] list-none flex-col overflow-y-auto p-0">{tagList.map((g) => (
            <li key={g.id}><button type="button" aria-pressed={g.id === t.tagId} disabled={busy} onClick={() => chooseTag(g.id)} className="flex min-h-[44px] w-full items-center gap-3 rounded px-1 text-left text-base cursor-pointer hover:text-accent disabled:opacity-60">
              <i aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: g.color }} /><span className="flex-1 truncate">{g.name}</span>{g.id === t.tagId && <span className="text-sm text-muted-foreground">Current</span>}</button></li>))}</ul>
          {dialogError && <p role="alert" className="text-sm text-danger">{dialogError}</p>}
          <DialogFooter><TidyLink tone="muted" className="text-base" disabled={busy} onClick={() => setTagging(false)}>Cancel</TidyLink></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={removing} onOpenChange={(o) => { if (!busy) setRemoving(o); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>{isTransfer ? "Delete both sides of this transfer?" : `Remove ${t.name}?`}</DialogTitle>
            <DialogDescription>Permanently delete this transaction? Its posted balance effect, if any, will be reversed.</DialogDescription></DialogHeader>
          {dialogError && <p role="alert" className="text-sm text-danger">{dialogError}</p>}
          <DialogFooter>
            <TidyLink tone="muted" className="text-base" disabled={busy} onClick={() => setRemoving(false)}>Cancel</TidyLink>
            <button type="button" disabled={busy} onClick={remove} className={dangerCls}>{busy ? "Removing…" : isTransfer ? "Delete both sides" : "Remove transaction"}</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
