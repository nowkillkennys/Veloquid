"use client";
import { accountSubtitle } from "@/lib/home/tidy";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Card, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EditAccountSheet } from "@/components/accounts/edit-account-sheet";
import { RatesSheet } from "@/components/accounts/rates-sheet";
import { buildAccountRemove, postAccountCommand } from "@/lib/client/account-update";
import { takeRatesProposal, type RatesProposal } from "@/lib/ai/rates-proposal";
import { describeRate, } from "@/lib/domain/account-rates";
import { isDebt, kindLabels, type AccountKind } from "@/lib/domain/accounts";
import { formatMinor, relativeTime } from "@/lib/home/money";
import type { HomeAccount } from "@/lib/home/types";
import { accountTransactions } from "@/lib/spending/list";
import { institutionLogo } from "@/lib/ui/institution-logos";
import { presetSpendingAccount } from "@/components/spending/spending-screen";
import { SYNC_RESULT } from "@/lib/monzo/model";
import { EnduteAccountCard } from "@/components/endute/endute-account-card";
import { checkSession, isSignedOut, postMonzo } from "@/lib/client/monzo";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";
import { focus } from "@/components/settings/frame";

const btn = `inline-flex min-h-[44px] items-center justify-center rounded-xl border border-border px-4 text-sm font-medium cursor-pointer hover:bg-muted ${focus}`;
const signed = (m: string) => (BigInt(m) > 0n ? `+${formatMinor(m)}` : formatMinor(m));
const day = (d: string) => { const x = new Date(/^\d{4}-\d{2}-\d{2}$/.test(d) ? d + "T12:00:00Z" : d); return Number.isNaN(x.getTime()) ? d : x.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }); };
const labelFor = (kind: string) => (kindLabels as Record<string, string>)[kind] ?? kind;
const syncErrors: Record<string, string> = { permission: "Monzo needs you to re-approve access", review_required: "Some Monzo changes need your review", rate_limit: "Monzo asked us to slow down; sync will retry", provider_unavailable: "Monzo is unavailable right now; sync will retry" };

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
  const account = data?.accounts.find((a) => a.id === accountId);
  const parent = account?.parentAccountId ? data?.accounts.find((a) => a.id === account.parentAccountId) : undefined;
  const recent = useMemo(() => (data && account ? accountTransactions(data.transactions, account.id, 20) : []), [data, account]);
  const potRows = useMemo(() => (data && account?.parentAccountId ? data.transactions.filter((t) => t.bankMovement?.potAccountId === account.id).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)) : []), [data, account]);

  const back = <button type="button" onClick={() => onNavigate("#accounts")} className={`inline-flex min-h-[44px] items-center gap-1 self-start rounded-xl px-1 text-sm font-semibold text-primary cursor-pointer ${focus}`}><ChevronLeft className="h-4 w-4" aria-hidden />Accounts</button>;
  if (state === "error") return (
    <div className="p-6 text-center"><p role="alert" className="mb-3 text-sm">{error}</p>
      <button onClick={reload} className={`min-h-[44px] rounded-xl border border-border px-4 py-2 text-sm cursor-pointer ${focus}`}>Try again</button></div>
  );
  if (!data) return <div role="status" aria-label="Loading account" aria-busy="true" className="space-y-3 p-4">{[0, 1, 2].map((i) => <div key={i} className="h-32 animate-pulse rounded-3xl bg-muted motion-reduce:animate-none" />)}</div>;
  if (!account) return <div className="mx-auto flex max-w-3xl flex-col gap-3 p-4">{back}<Card className="text-center"><p role="status" className="text-sm">Account not found — it may have been removed.</p></Card></div>;

  const a: HomeAccount = account;
  const kind = a.kind as AccountKind;
  const debt = isDebt(kind);
  const logo = institutionLogo(a.provider) ?? institutionLogo(a.name) ?? "/assets/account-balance.svg";
  const type = a.displayType ?? labelFor(a.kind);
  const credit = debt && BigInt(a.signedMinor) > 0n;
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
  const conflict = () => setNote("This account changed elsewhere — reloaded the latest details. Check them and try again.");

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
    if (res.status === 409) { setRemoving(false); reload(); setNote(link ? "Couldn't remove — this account is linked to Monzo. Disconnect it in Manage Monzo first, or the account changed elsewhere." : "This account changed elsewhere — reloaded the latest details. Check them and try again."); return; }
    setRemoveError(res.message);
  }
  const viewAll = () => { presetSpendingAccount(a.id); onNavigate("#transactions"); };

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3 p-4">
      {back}
      {stale && <p role="status" className="text-xs text-muted-foreground">Couldn&rsquo;t refresh — showing your last update</p>}
      {note && <p role="status" className="text-sm text-muted-foreground">{note}</p>}
      <Card aria-label="Summary">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logo} alt="" width={40} height={40} className="h-10 w-10 shrink-0 rounded-xl object-contain" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-semibold">{a.name}</h1>
            {(() => { const sub = accountSubtitle(a.name, a.provider, type, parent?.name); return sub ? <p className="truncate text-xs text-muted-foreground">{sub}</p> : null; })()}
          </div>
        </div>
        <p className="tabular mt-3 text-3xl font-semibold">{formatMinor(a.signedMinor)}</p>
        <p className="text-xs text-muted-foreground">
          {credit ? "In credit · " : debt ? "Amount owed · " : ""}{a.balanceObservedAt ? `Updated ${relativeTime(a.balanceObservedAt, new Date())}` : "No balance update time recorded"}
          {a.included === false ? " · Not in totals" : ""}
        </p>
      </Card>

      {details.length > 0 && (
        <Card aria-label="Details"><CardTitle>Details</CardTitle>
          <dl className="m-0 text-sm">{details.map(([k, v]) => <div key={k} className="flex justify-between gap-3 py-1"><dt className="text-muted-foreground">{k}</dt><dd className="tabular m-0 font-medium">{v}</dd></div>)}</dl>
          {a.statementAsOf && <p className="mt-1 text-xs text-muted-foreground">Entries already included in a balance anchor are not counted twice; history-only imports do not post to the balance.</p>}
        </Card>
      )}

      {debt && (
        <Card aria-label="Rates and fees"><CardTitle>Rates &amp; fees</CardTitle>
          {rates.length > 0 ? (<div className="text-sm">
            {rates.map((r, i) => <p key={i} className="py-0.5">{describeRate(r)}</p>)}
            {a.ratesSource && <p className="text-xs text-muted-foreground">From {a.ratesSource}{a.ratesConfirmedAt ? ` · confirmed ${relativeTime(a.ratesConfirmedAt, new Date())}` : ""}</p>}
          </div>) : <p className="text-sm text-muted-foreground">No rates saved — add them from your statement</p>}
          <button type="button" onClick={() => { setNote(""); setRatesOpen(true); }} className={`mt-1 inline-flex min-h-[44px] items-center rounded-xl text-sm font-semibold text-primary cursor-pointer ${focus}`}>Edit rates<span className="sr-only"> for {a.name}</span></button>
        </Card>
      )}

      {link ? (
        <Card aria-label="Monzo"><CardTitle>Monzo</CardTitle>
          <p className="text-sm font-medium">{link.phase === "reconnect" ? "Reconnect needed" : link.phase === "connected" ? "Linked · Live" : "Linked"}</p>
          <p className="text-xs text-muted-foreground">{sync?.lastSuccessAt ? `Last synced ${relativeTime(sync.lastSuccessAt, new Date())}` : "Combined import not yet confirmed"}{sync ? ` · Auto-sync ${sync.enabled ? "on" : "off"}` : ""}</p>
          {sync?.error && <p role="alert" className="mt-1 text-xs text-danger">{syncErrors[sync.error] ?? "Sync needs attention"}</p>}
          <button type="button" onClick={() => onNavigate("#monzodirect")} className={`mt-1 flex min-h-[44px] items-center gap-1 rounded-xl text-sm font-semibold text-primary cursor-pointer ${focus}`}>{sync ? "Manage Monzo" : "Finish Monzo import"}<ChevronRight className="h-4 w-4" aria-hidden /></button>
          {sync && link.phase === "connected" && <button type="button" disabled={syncing} onClick={() => void syncNow()} className={`${btn} mt-1`}>{syncing ? "Syncing…" : "Sync now"}</button>}
        </Card>
      ) : (
        <Card aria-label="Bank feed"><p className="text-sm text-muted-foreground">Manual account · No active bank feed</p>
          <button type="button" onClick={() => onNavigate("#monzodirect")} className={`flex min-h-[44px] items-center gap-1 rounded-xl text-sm font-semibold text-primary cursor-pointer ${focus}`}>Connect a bank account<ChevronRight className="h-4 w-4" aria-hidden /></button></Card>
      )}

      <EnduteAccountCard userId={userId} accountId={a.id} onNavigate={onNavigate} />

      {a.parentAccountId && (
        <Card aria-label="Pot activity"><CardTitle>Pot activity</CardTitle>
          {potRows.length === 0 ? <p className="text-sm text-muted-foreground">No pot movements in the saved Monzo history yet.</p> : (<>
            <p className="mb-1 text-xs text-muted-foreground">Built from {parent?.name ?? "current account"} movements, so nothing is counted twice.</p>
            <ul className="m-0 list-none p-0">{potRows.slice(0, 30).map((t) => { const into = BigInt(t.amountMinor) < 0n; return (
              <li key={t.id} className="flex items-center justify-between gap-3 py-1.5 text-sm"><span className="min-w-0 truncate">{day(t.date)} · {into ? `Added from ${parent?.name ?? "current account"}` : `Moved to ${parent?.name ?? "current account"}`}</span><span className="tabular shrink-0 font-semibold">{into ? "+" : "−"}{formatMinor(into ? -BigInt(t.amountMinor) : BigInt(t.amountMinor))}</span></li>); })}</ul>
            {potRows.length > 30 && <p className="text-xs text-muted-foreground">Showing the latest 30 of {potRows.length}.</p>}
          </>)}
        </Card>
      )}

      <Card aria-label="Recent transactions"><CardTitle>Recent transactions</CardTitle>
        {recent.length === 0 ? <p className="text-sm text-muted-foreground">No transactions for this account yet</p> : (
          <ul className="m-0 list-none p-0">{recent.map((t) => (
            <li key={t.id}><button type="button" onClick={() => onOpenTransaction(t.id)} className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl py-2 text-left cursor-pointer hover:bg-muted ${focus}`}>
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{t.name}</span><span className="block text-xs text-muted-foreground">{day(t.date)}</span></span>
              <span className="tabular shrink-0 text-sm font-semibold">{signed(t.amountMinor)}</span></button></li>))}</ul>)}
        <button type="button" onClick={viewAll} className={`mt-1 inline-flex min-h-[44px] items-center rounded-xl text-sm font-semibold text-primary cursor-pointer ${focus}`}>View in Spending</button>
      </Card>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Account actions">
        <button type="button" onClick={() => { setNote(""); setEditing(true); }} className={btn}>Edit account</button>
        <button type="button" onClick={() => onNavigate("#statementplaceholder")} className={btn}>Statements</button>
        <button type="button" onClick={() => { setRemoveError(""); removeKey.current = null; setRemoving(true); }} className={`${btn} text-danger`}>Remove account</button>
      </div>

      <EditAccountSheet account={a} userId={userId} linked={!!link} open={editing} onOpenChange={setEditing} onSaved={reload} onConflict={conflict} />
      {debt && <RatesSheet account={a} userId={userId} proposal={proposal ?? undefined} open={ratesOpen} onOpenChange={(o) => { setRatesOpen(o); if (!o) setProposal(null); }} onSaved={reload} onConflict={conflict} />}
      <Dialog open={removing} onOpenChange={(o) => { if (!busy) setRemoving(o); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Remove {a.name}?</DialogTitle>
            <DialogDescription>Linked predictions and transactions are kept unassigned, and reviewed statements are kept as history. This cannot be undone.</DialogDescription></DialogHeader>
          <p className="text-xs text-muted-foreground">Removal may be refused for bank-linked accounts until they are disconnected (Manage Monzo).</p>
          {removeError && <p role="alert" className="text-sm text-danger">{removeError}</p>}
          <DialogFooter>
            <button type="button" disabled={busy} onClick={() => setRemoving(false)} className={`min-h-[44px] flex-1 rounded-xl border border-border text-sm cursor-pointer disabled:opacity-60 ${focus}`}>Cancel</button>
            <button type="button" disabled={busy} onClick={remove} className={`min-h-[44px] flex-1 rounded-xl bg-danger text-sm font-semibold text-danger-foreground cursor-pointer disabled:opacity-60 ${focus}`}>{busy ? "Removing…" : "Remove account"}</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
