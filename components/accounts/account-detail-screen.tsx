"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EditAccountSheet } from "@/components/accounts/edit-account-sheet";
import { RatesSheet } from "@/components/accounts/rates-sheet";
import { buildAccountRemove, buildAccountUpdate, postAccountCommand } from "@/lib/client/account-update";
import { takeRatesProposal, type RatesProposal } from "@/lib/ai/rates-proposal";
import { describeRate } from "@/lib/domain/account-rates";
import { isDebt, kindLabels, type AccountKind } from "@/lib/domain/accounts";
import { balanceWording } from "@/lib/accounts/tidy";
import { formatMinor, relativeTime } from "@/lib/home/money";
import { categoryOf, tagMap } from "@/lib/home/spending";
import { accountSubtitle, dayHeading, walletLine } from "@/lib/home/tidy";
import type { HomeAccount } from "@/lib/home/types";
import { accountTransactions } from "@/lib/spending/list";
import { presetSpendingAccount } from "@/components/spending/spending-screen";
import { SYNC_RESULT } from "@/lib/monzo/model";
import { EnduteAccountFeed, useEnduteLink } from "@/components/endute/endute-account-card";
import { checkSession, isSignedOut, postMonzo } from "@/lib/client/monzo";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";
import { TxRow } from "@/components/tidy/tx-row";
import { WalletCard } from "@/components/tidy/wallet-card";
import { BackLink, DayHeading, Failed, Loading, pageCls, Section } from "@/components/tidy/section";
import { dangerCls, moreCls, quietCls, TidyLink } from "@/components/tidy/link";
import { cn } from "@/lib/utils";

const day = (d: string) => { const x = new Date(/^\d{4}-\d{2}-\d{2}$/.test(d) ? d + "T12:00:00Z" : d); return Number.isNaN(x.getTime()) ? d : x.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }); };
const labelFor = (kind: string) => (kindLabels as Record<string, string>)[kind] ?? kind;
const syncErrors: Record<string, string> = { permission: "Monzo needs you to re-approve access", review_required: "Some Monzo changes need your review", rate_limit: "Monzo asked us to slow down; sync will retry", provider_unavailable: "Monzo is unavailable right now; sync will retry" };
const today = () => new Date().toLocaleDateString("en-CA");
const action = cn(quietCls, "text-base");

export function AccountDetailScreen({ accountId, data, state, error, stale = false, userId, reload, onNavigate, onOpenTransaction }: { accountId: string | null; userId: string; data?: WorkspaceData; stale?: boolean; state: "loading" | "ready" | "error"; error?: string; reload: () => void; onNavigate: (hash: string) => void; onOpenTransaction: (id: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [ratesOpen, setRatesOpen] = useState(false);
  const [proposal, setProposal] = useState<RatesProposal | null>(null);
  useEffect(() => { const p = accountId ? takeRatesProposal(accountId) : null; if (p) { setProposal(p); setRatesOpen(true); } }, [accountId, data]);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [syncing, setSyncing] = useState(false);
  const removeKey = useRef<string | null>(null);
  const [totalsBusy, setTotalsBusy] = useState(false);
  const totalsKey = useRef<string | null>(null);
  const account = data?.accounts.find((a) => a.id === accountId);
  // A retry key belongs to one account at one version; a different account or a newer version needs a fresh one.
  useEffect(() => { totalsKey.current = null; }, [accountId, account?.version]);
  const parent = account?.parentAccountId ? data?.accounts.find((a) => a.id === account.parentAccountId) : undefined;
  const recent = useMemo(() => (data && account ? accountTransactions(data.transactions, account.id, 20) : []), [data, account]);
  const potRows = useMemo(() => (data && account?.parentAccountId ? data.transactions.filter((t) => t.bankMovement?.potAccountId === account.id).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)) : []), [data, account]);

  const endute = useEnduteLink(userId, accountId ?? "");
  const recentGroups = useMemo(() => {
    if (!data) return [];
    const tags = tagMap(data.customTags), t = today(), out: { heading: string; rows: { id: string; name: string; detail: string; amountMinor: string }[] }[] = [];
    for (const tx of recent) {
      const h = dayHeading(tx.date.slice(0, 10), t), row = { id: tx.id, name: tx.name, detail: tx.transferId ? "Transfer" : categoryOf(tx, tags), amountMinor: tx.amountMinor };
      const g = out.at(-1); if (g && g.heading === h) g.rows.push(row); else out.push({ heading: h, rows: [row] });
    }
    return out;
  }, [data, recent]);

  const back = <BackLink label="Accounts" onClick={() => onNavigate("#accounts")} />;
  if (state === "error") return <Failed message={error} retry={reload} />;
  if (!data) return <Loading label="Loading account" />;
  if (!account) return <div className={pageCls}>{back}<p role="status" className="m-0 text-base">Account not found. It may have been removed.</p></div>;

  const a: HomeAccount = account;
  const kind = a.kind as AccountKind;
  const debt = isDebt(kind);
  const type = a.displayType ?? labelFor(a.kind);
  const link = data.monzo?.connections.find((c) => c.accountIds.includes(a.id) && !["disconnected", "cancelled", "revocation_uncertain"].includes(c.phase));
  const sync = link?.sync;
  const rates = debt ? a.rates ?? [] : [];
  const limitLabel = kind === "current" ? "Overdraft" : "Credit limit";
  const details: [string, string][] = [
    ...(a.limitMinor != null ? [[limitLabel, formatMinor(a.limitMinor)] as [string, string]] : []),
    ...(a.paymentMinor != null ? [["Minimum payment", formatMinor(a.paymentMinor)] as [string, string]] : []),
    ...(a.due ? [["Payment due", day(a.due)] as [string, string]] : []),
    ...(a.statementAsOf ? [["Statement closing anchor", day(a.statementAsOf)] as [string, string]] : []),
  ];
  const conflict = () => setNote("This account changed elsewhere, so you're seeing the latest details. Check them and try again.");

  async function syncNow() {
    if (!link || syncing) return;
    setSyncing(true); setNote("");
    try {
      await checkSession(userId);
      const r = await postMonzo<{ needsReview?: boolean; skipped?: boolean }>(userId, "refresh", { id: link.id, automatic: false });
      setNote(SYNC_RESULT(r)); reload();
    } catch (e) { if (!isSignedOut(e)) { setNote(e instanceof Error && e.message ? e.message : "Monzo request failed. Reload and try again."); if ((e as { status?: number }).status === 409) reload(); } }
    setSyncing(false);
  }

  async function remove() {
    if (busy) return;
    setBusy(true); setRemoveError("");
    const key = removeKey.current ?? crypto.randomUUID();
    removeKey.current = key; // reused on network error/5xx: the first attempt may have committed
    const res = await postAccountCommand(userId, buildAccountRemove(a), key);
    setBusy(false);
    if (res.ok) { removeKey.current = null; setRemoving(false); reload(); onNavigate("#accounts"); return; }
    if (res.status === 400 || res.status === 401 || res.status === 409) removeKey.current = null;
    if (res.status === 409) { setRemoving(false); reload(); setNote(link ? "Couldn't remove: this account is linked to Monzo. Disconnect it in Manage Monzo first, or the account changed elsewhere." : "This account changed elsewhere, so you're seeing the latest details. Check them and try again."); return; }
    setRemoveError(res.message);
  }
  async function toggleTotals() {
    if (totalsBusy) return;
    setTotalsBusy(true); setNote("");
    const key = totalsKey.current ?? crypto.randomUUID();
    totalsKey.current = key; // reused on network error/5xx: the first attempt may have committed
    const included = a.included === false;
    const res = await postAccountCommand(userId, buildAccountUpdate(a, { included }), key);
    setTotalsBusy(false);
    if (res.ok) { totalsKey.current = null; setNote(included ? "Now counted in your totals." : "Now left out of your totals."); reload(); return; }
    if (res.status === 400 || res.status === 401 || res.status === 409) totalsKey.current = null;
    if (res.status === 409) { reload(); conflict(); return; }
    setNote(res.message);
  }
  const viewAll = () => { presetSpendingAccount(a.id); onNavigate("#transactions"); };

  const { line, minor } = walletLine(a, type);
  const sub = accountSubtitle(a.name, a.provider, type, parent?.name);
  const row = (k: string, v: React.ReactNode) => <div key={k} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] items-baseline gap-4 py-1.5"><dt className="text-base text-muted-foreground">{k}</dt><dd className="m-0 min-w-0 break-words text-[17px]">{v}</dd></div>;
  const parentName = parent?.name ?? "current account";
  return (
    <div className={pageCls}>
      {back}
      {stale && <p role="status" className="m-0 mb-2 text-[13px] text-muted-foreground">Couldn&rsquo;t refresh, showing your last update.</p>}
      {note && <p role="status" className="m-0 mb-3 text-base text-muted-foreground">{note}</p>}
      <WalletCard id={a.id} kind={a.kind} provider={a.provider} name={a.name} line={line} minor={minor} label={`${a.name}, ${balanceWording(a).toLowerCase()} ${formatMinor(debt && minor < 0n ? -minor : minor)}`} />
      <div aria-label="Summary" role="group" className="mt-4">
        {sub && <p className="m-0 text-base">{sub}</p>}
        <p className="m-0 text-sm text-muted-foreground">{a.balanceObservedAt ? `Updated ${relativeTime(a.balanceObservedAt, new Date())}` : "No balance update time recorded"}</p>
        <p className="m-0 text-sm text-muted-foreground">{debt ? `${balanceWording(a)}. ` : ""}{a.included === false ? "Not in your totals." : "Counted in your totals."}</p>
      </div>

      {details.length > 0 && (
        <section aria-label="Details" className="mt-8">
          <dl className="m-0 max-w-[560px]">{details.map(([k, v]) => row(k, v))}</dl>
          {a.statementAsOf && <p className="m-0 mt-2 max-w-[60ch] text-sm text-muted-foreground">Entries already included in a balance anchor are not counted twice; history-only imports do not post to the balance.</p>}
        </section>
      )}

      {/* Like Monzo: the account's activity comes straight under its card; rates, feed and settings follow. */}
      {a.parentAccountId && (
        <Section id="acc-pot" title="Pot activity" className="mt-12" lede={potRows.length ? `Built from ${parentName} movements, so nothing is counted twice.` : undefined}>
          {potRows.length === 0 ? <p className="m-0 text-base text-muted-foreground">No pot movements in the saved Monzo history yet.</p> : (<>
            <ul className="m-0 list-none p-0">{potRows.slice(0, 30).map((t) => { const into = BigInt(t.amountMinor) < 0n; return (
              <li key={t.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-4 py-1.5">
                <span className="min-w-0"><span className="block truncate text-[17px]">{into ? `Added from ${parentName}` : `Moved to ${parentName}`}</span><span className="block text-sm text-muted-foreground">{day(t.date)}</span></span>
                <span className={cn("whitespace-nowrap text-[17px]", into && "text-money-in")}>{into ? "+" : "−"}{formatMinor(into ? -BigInt(t.amountMinor) : BigInt(t.amountMinor))}</span></li>); })}</ul>
            {potRows.length > 30 && <p className="m-0 mt-2 text-sm text-muted-foreground">Showing the latest 30 of {potRows.length}.</p>}
          </>)}
        </Section>
      )}

      <Section id="acc-recent" title="Recent activity" className={a.parentAccountId ? undefined : "mt-12"}>
        {recentGroups.length === 0 ? <p className="m-0 text-base text-muted-foreground">No transactions for this account yet.</p> : recentGroups.map((g, gi) => (
          <div key={g.heading}>
            <DayHeading first={gi === 0}>{g.heading}</DayHeading>
            <ul className="m-0 list-none p-0">{g.rows.map((r) => <li key={r.id}><TxRow data-transaction-id={r.id} onClick={() => onOpenTransaction(r.id)} name={r.name} detail={r.detail} amountMinor={r.amountMinor} /></li>)}</ul>
          </div>
        ))}
        <button type="button" onClick={viewAll} className={cn(moreCls, "mt-2")}>View in Spending</button>
      </Section>

      {debt && (
        <Section id="acc-rates" title="Rates">
          {rates.length > 0 ? (<>
            {rates.map((r, i) => <p key={i} className="m-0 py-0.5 text-[17px]">{describeRate(r)}</p>)}
            {a.ratesSource && <p className="m-0 mt-1 text-sm text-muted-foreground">From {a.ratesSource}{a.ratesConfirmedAt ? `, confirmed ${relativeTime(a.ratesConfirmedAt, new Date())}` : ""}</p>}
          </>) : <p className="m-0 text-base text-muted-foreground">No rates saved yet. Add them from your statement.</p>}
          <button type="button" onClick={() => { setNote(""); setRatesOpen(true); }} className={moreCls}>Edit rates<span className="sr-only"> for {a.name}</span></button>
        </Section>
      )}

      <Section id="acc-feed" title="Bank feed">
        {link ? (
          <div aria-label="Monzo" role="group">
            <p className="m-0 text-base">{link.phase === "reconnect" ? "Monzo, reconnect needed" : link.phase === "connected" ? "Linked to Monzo, live" : "Linked to Monzo"}</p>
            <p className="m-0 text-sm text-muted-foreground">{sync?.lastSuccessAt ? `Last synced ${relativeTime(sync.lastSuccessAt, new Date())}` : "Combined import not yet confirmed"}{sync ? `, auto-sync ${sync.enabled ? "on" : "off"}` : ""}</p>
            {sync?.error && <p role="alert" className="m-0 mt-1 text-sm text-danger">{syncErrors[sync.error] ?? "Sync needs attention"}</p>}
            <div className="flex flex-wrap gap-x-6">
              {sync && link.phase === "connected" && <TidyLink disabled={syncing} onClick={() => void syncNow()}>{syncing ? "Syncing…" : "Sync now"}</TidyLink>}
              <button type="button" onClick={() => onNavigate("#monzodirect")} className={action}>{sync ? "Manage Monzo" : "Finish Monzo import"}</button>
            </div>
          </div>
        ) : !endute.account && (
          <div aria-label="Bank feed status" role="group">
            <p className="m-0 text-base text-muted-foreground">Manual account, no active bank feed.</p>
            <button type="button" onClick={() => onNavigate("#bankconnections")} className={action}>Connect a bank account</button>
          </div>
        )}
        <EnduteAccountFeed status={endute.status} account={endute.account} onNavigate={onNavigate} />
      </Section>

      <Section id="acc-settings" title="Settings">
        <div className="flex flex-col items-start" role="group" aria-label="Account actions">
          <button type="button" onClick={() => { setNote(""); setEditing(true); }} className={action}>Edit account</button>
          <button type="button" disabled={totalsBusy} onClick={() => void toggleTotals()} className={action}>{totalsBusy ? "Saving…" : a.included === false ? "Include in totals" : "Leave out of totals"}</button>
          <button type="button" onClick={() => onNavigate("#statementplaceholder")} className={action}>Statements</button>
          <button type="button" onClick={() => { setRemoveError(""); removeKey.current = null; setRemoving(true); }} className={cn(action, "text-danger hover:text-danger")}>Remove account</button>
        </div>
      </Section>

      <EditAccountSheet account={a} userId={userId} linked={!!link} open={editing} onOpenChange={setEditing} onSaved={reload} onConflict={conflict} />
      {debt && <RatesSheet account={a} userId={userId} proposal={proposal ?? undefined} open={ratesOpen} onOpenChange={(o) => { setRatesOpen(o); if (!o) setProposal(null); }} onSaved={reload} onConflict={conflict} />}
      <Dialog open={removing} onOpenChange={(o) => { if (!busy) setRemoving(o); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Remove {a.name}?</DialogTitle>
            <DialogDescription>Linked bills and transactions are kept unassigned, and reviewed statements are kept as history. This cannot be undone.</DialogDescription></DialogHeader>
          <p className="m-0 text-sm text-muted-foreground">Removal may be refused for bank-linked accounts until they are disconnected (Manage Monzo).</p>
          {removeError && <p role="alert" className="text-sm text-danger">{removeError}</p>}
          <DialogFooter>
            <TidyLink tone="muted" className="text-base" disabled={busy} onClick={() => setRemoving(false)}>Cancel</TidyLink>
            <button type="button" disabled={busy} onClick={remove} className={dangerCls}>{busy ? "Removing…" : "Remove account"}</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
