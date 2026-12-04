"use client";
import { useMemo, useState } from "react";
import { ChevronRight, Plus } from "lucide-react";
import { Card, CardTitle } from "@/components/ui/card";
import { accountTotals, groupAccounts } from "@/lib/accounts/groups";
import { kindLabels } from "@/lib/domain/accounts";
import { formatMinor, relativeTime } from "@/lib/home/money";
import type { HomeAccount } from "@/lib/home/types";
import { describeRate } from "@/lib/domain/account-rates";
import { RatesSheet } from "@/components/accounts/rates-sheet";
import { institutionLogo } from "@/lib/ui/institution-logos";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";

const labelFor = (kind: string) => (kindLabels as Record<string, string>)[kind] ?? kind;
const syncErrors: Record<string, string> = { permission: "Monzo needs you to re-approve access", review_required: "Some Monzo changes need your review", rate_limit: "Monzo asked us to slow down; sync will retry", provider_unavailable: "Monzo is unavailable right now; sync will retry" };
const shortDate = (d: string) => { const x = new Date(/^\d{4}-\d{2}-\d{2}$/.test(d) ? d + "T12:00:00Z" : d); return Number.isNaN(x.getTime()) ? d : x.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }); };

function AccountRow({ account: a, pot = false, debt = false, onOpen, onEditRates }: { account: HomeAccount; pot?: boolean; debt?: boolean; onOpen: (id: string) => void; onEditRates?: (a: HomeAccount) => void }) {
  const logo = institutionLogo(a.provider) ?? institutionLogo(a.name) ?? "/assets/account-balance.svg";
  const type = a.displayType ?? labelFor(a.kind);
  const debtBits = debt ? [a.limitMinor != null ? `limit ${formatMinor(a.limitMinor)}` : null, a.paymentMinor != null ? `min ${formatMinor(a.paymentMinor)}` : null, a.due ? `due ${shortDate(a.due)}` : null].filter(Boolean) : [];
  const credit = debt && BigInt(a.signedMinor) > 0n;
  const rates = debt ? a.rates ?? [] : [];
  const main = (
    <button type="button" data-account-id={a.id} onClick={() => onOpen(a.id)}
      className={"flex min-h-[44px] w-full items-center gap-3 rounded-xl py-2 text-left cursor-pointer hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator " + (pot ? "pl-6" : "")}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={logo} alt="" width={32} height={32} className="h-8 w-8 shrink-0 rounded-lg object-contain" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-sm font-medium"><span className="truncate">{a.name}</span>
          {pot && <span className="shrink-0 rounded-md bg-muted px-1.5 text-[11px] text-muted-foreground">Pot</span>}
          {credit && <span className="shrink-0 rounded-md bg-muted px-1.5 text-[11px] text-muted-foreground">In credit</span>}
          {a.included === false && <span className="shrink-0 rounded-md bg-muted px-1.5 text-[11px] text-muted-foreground">Not in totals</span>}</span>
        <span className="block truncate text-xs text-muted-foreground">{type}{a.balanceObservedAt ? ` · Updated ${relativeTime(a.balanceObservedAt, new Date())}` : ""}</span>
        {debtBits.length > 0 && <span className="block truncate text-xs text-muted-foreground">{debtBits.join(" · ")}</span>}
      </span>
      <span className="tabular shrink-0 text-sm font-semibold">{formatMinor(a.signedMinor)}</span>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
    </button>
  );
  if (!debt) return main;
  return (
    <div>
      {main}
      <div className="pb-1 pl-11 text-xs text-muted-foreground">
        {rates.length > 0 ? (<>
          {rates.slice(0, 3).map((r, i) => <p key={i}>{describeRate(r)}</p>)}
          {rates.length > 3 && <p>+{rates.length - 3} more</p>}
          {a.ratesSource && <p>From {a.ratesSource}{a.ratesConfirmedAt ? ` · confirmed ${relativeTime(a.ratesConfirmedAt, new Date())}` : ""}</p>}
        </>) : <p>No rates saved — add them from your statement</p>}
        {onEditRates && <button type="button" onClick={() => onEditRates(a)} className="inline-flex min-h-[44px] items-center rounded-xl text-sm font-semibold text-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator">Edit rates<span className="sr-only"> for {a.name}</span></button>}
      </div>
    </div>
  );
}

export function AccountsScreen({ data, state, error, stale = false, userId, reload, onNavigate, onOpenAccount }: { userId: string; data?: WorkspaceData; stale?: boolean; state: "loading" | "ready" | "error"; error?: string; reload: () => void; onNavigate: (hash: string) => void; onOpenAccount: (id: string) => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const view = useMemo(() => (data ? { groups: groupAccounts(data.accounts), totals: accountTotals(data.accounts) } : null), [data]);
  if (state === "error") return (
    <div className="p-6 text-center"><p role="alert" className="mb-3 text-sm">{error}</p>
      <button onClick={reload} className="min-h-[44px] rounded-xl border border-border px-4 py-2 text-sm cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator">Try again</button></div>
  );
  if (!data || !view) return <div role="status" aria-label="Loading your accounts" aria-busy="true" className="space-y-3 p-4">{[0, 1, 2].map((i) => <div key={i} className="h-32 animate-pulse rounded-3xl bg-muted motion-reduce:animate-none" />)}</div>;

  const { groups, totals } = view;
  const addBtn = <button type="button" onClick={() => onNavigate("#bankstart")} className="inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator"><Plus className="h-4 w-4" aria-hidden />Add account</button>;
  const monzo = data.monzo?.connections.find((c) => !["disconnected", "cancelled", "revocation_uncertain"].includes(c.phase));
  const sync = monzo?.phase === "connected" ? monzo.sync : undefined;
  const open = onOpenAccount;
  const editingAccount = editing ? data.accounts.find((a) => a.id === editing) : undefined;
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3 p-4 xl:grid xl:grid-cols-2 xl:items-start">
      <div className="flex items-center justify-between xl:col-span-2"><h1 className="text-lg font-semibold">Accounts</h1>{addBtn}</div>
      {conflict && <p role="status" className="text-xs text-muted-foreground xl:col-span-2">Rates changed elsewhere — reopen to see the latest</p>}
      {stale && <p role="status" className="text-xs text-muted-foreground xl:col-span-2">Couldn&rsquo;t refresh — showing your last update</p>}
      {data.accounts.length === 0 ? (
        <Card className="text-center xl:col-span-2"><p className="mb-3 text-sm">No accounts yet — add your first account</p>{addBtn}</Card>
      ) : (<>
        <Card aria-label="Totals" className="xl:col-span-2">
          <div className="grid grid-cols-3 gap-2">
            <div><p className="text-xs text-muted-foreground">You have</p><p className="tabular text-lg font-semibold">{formatMinor(totals.positiveMinor)}</p></div>
            <div><p className="text-xs text-muted-foreground">You owe</p><p className="tabular text-lg font-semibold">{totals.negativeMinor < 0n ? `−${formatMinor(-totals.negativeMinor)}` : formatMinor(0n)}</p></div>
            <div><p className="text-xs text-muted-foreground">Net</p><p className="tabular text-lg font-semibold">{formatMinor(totals.netMinor)}</p></div>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Accounts marked &lsquo;not in totals&rsquo; are excluded</p>
        </Card>
        {monzo && (
          <Card aria-label="Monzo" className="xl:col-span-2">
            <div className="flex items-center justify-between"><p className="text-sm font-semibold">{monzo.phase === "reconnect" ? "Monzo · Reconnect needed" : "Monzo · Live"}</p>
              {sync && <p className="text-xs text-muted-foreground">Auto-sync {sync.enabled ? "on" : "off"}</p>}</div>
            {sync?.lastSuccessAt && <p className="text-xs text-muted-foreground">Last synced {relativeTime(sync.lastSuccessAt, new Date())}</p>}
            {sync?.error && <p role="alert" className="mt-1 text-xs text-danger">{syncErrors[sync.error] ?? "Sync needs attention"}</p>}
            <button type="button" onClick={() => onNavigate("#monzodirect")} className="mt-2 flex min-h-[44px] items-center gap-1 rounded-xl text-sm font-semibold text-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator">Manage Monzo<ChevronRight className="h-4 w-4" aria-hidden /></button>
          </Card>
        )}
        {groups.current.length > 0 && (
          <Card aria-label="Current accounts">
            <CardTitle>Current accounts</CardTitle>
            {groups.current.map((g) => (
              <div key={g.account.id}>
                <AccountRow account={g.account} onOpen={open} />
                {g.pots.map((p) => <AccountRow key={p.id} account={p} pot onOpen={open} />)}
                {g.pots.length > 0 && <p className="pl-6 text-xs text-muted-foreground">With {g.pots.length} pot{g.pots.length === 1 ? "" : "s"}: <span className="tabular">{formatMinor(BigInt(g.account.signedMinor) + g.potsMinor)}</span> in total</p>}
              </div>
            ))}
          </Card>
        )}
        {groups.savings.length > 0 && <Card aria-label="Savings"><CardTitle>Savings</CardTitle>{groups.savings.map((a) => <AccountRow key={a.id} account={a} onOpen={open} />)}</Card>}
        {groups.debts.length > 0 && <Card aria-label="Cards and loans"><CardTitle>Cards &amp; loans</CardTitle>{groups.debts.map((a) => <AccountRow key={a.id} account={a} debt onOpen={open} onEditRates={(x) => { setConflict(false); setEditing(x.id); }} />)}</Card>}
        {groups.other.length > 0 && <Card aria-label="Other"><CardTitle>Other</CardTitle>{groups.other.map((a) => <AccountRow key={a.id} account={a} onOpen={open} />)}</Card>}
      </>)}
      {editingAccount && <RatesSheet account={editingAccount} userId={userId} open onOpenChange={(o) => { if (!o) setEditing(null); }} onSaved={reload} onConflict={() => setConflict(true)} />}
    </div>
  );
}
