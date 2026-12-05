"use client";
import { useMemo, useState } from "react";
import { accountTotals, groupAccounts } from "@/lib/accounts/groups";
import { accountStatusLine, debtFacts } from "@/lib/accounts/tidy";
import { kindLabels } from "@/lib/domain/accounts";
import { formatMinor, relativeTime } from "@/lib/home/money";
import { accountSubtitle } from "@/lib/home/tidy";
import type { HomeAccount } from "@/lib/home/types";
import { describeRate } from "@/lib/domain/account-rates";
import { RatesSheet } from "@/components/accounts/rates-sheet";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";
import { Money } from "@/components/tidy/money";
import { BankTile } from "@/components/tidy/wallet-card";
import { Failed, h1Cls, h2Cls, Loading, pageCls, selectedRowCls } from "@/components/tidy/section";
import { moreCls, quietCls } from "@/components/tidy/link";
import { cn } from "@/lib/utils";

const labelFor = (kind: string) => (kindLabels as Record<string, string>)[kind] ?? kind;
const syncErrors: Record<string, string> = { permission: "Monzo needs you to re-approve access", review_required: "Some Monzo changes need your review", rate_limit: "Monzo asked us to slow down; sync will retry", provider_unavailable: "Monzo is unavailable right now; sync will retry" };

/** One account: bank tile, name, what the name doesn't say, when it was updated, balance on the right (owed is negative). */
function AccountRow({ account: a, parentName, pot = false, now, onOpen, selected = false }: { account: HomeAccount; parentName?: string; pot?: boolean; now: Date; onOpen: (id: string) => void; selected?: boolean }) {
  const type = a.displayType ?? labelFor(a.kind);
  const sub = pot ? ["Pot", accountSubtitle(a.name, a.provider, "", null)].filter(Boolean).join(", ") : accountSubtitle(a.name, a.provider, type, parentName);
  const status = accountStatusLine(a, now);
  return (
    <button type="button" data-account-id={a.id} aria-current={selected ? "true" : undefined} onClick={() => onOpen(a.id)}
      className={cn("grid w-full items-center gap-3.5 rounded py-2.5 text-left cursor-pointer", selected && selectedRowCls, pot ? "grid-cols-[32px_minmax(0,1fr)_auto] pl-[54px]" : "grid-cols-[40px_minmax(0,1fr)_auto]")}>
      <BankTile kind={a.kind} provider={a.provider} name={a.name} size={pot ? 32 : 40} />
      <span className="min-w-0">
        <span className="block truncate text-[17px] leading-tight">{a.name}</span>
        {sub && <span className="block truncate text-sm text-muted-foreground">{sub}</span>}
        {status && <span className="block truncate text-[13px] text-muted-foreground">{status}</span>}
      </span>
      <span className="whitespace-nowrap text-right text-[17px]"><Money minor={BigInt(a.signedMinor)} /></span>
    </button>
  );
}

/** Under a card or loan: limit/minimum/due, saved rates and a quiet amber "Edit rates". */
function DebtNotes({ account: a, onEditRates }: { account: HomeAccount; onEditRates: (a: HomeAccount) => void }) {
  const facts = debtFacts(a), rates = a.rates ?? [];
  return (
    <div className="pb-2 pl-[54px] text-sm text-muted-foreground">
      {facts && <p className="m-0">{facts}</p>}
      {rates.length > 0 ? (<>
        {rates.slice(0, 3).map((r, i) => <p key={i} className="m-0">{describeRate(r)}</p>)}
        {rates.length > 3 && <p className="m-0">and {rates.length - 3} more</p>}
        {a.ratesSource && <p className="m-0">From {a.ratesSource}{a.ratesConfirmedAt ? `, confirmed ${relativeTime(a.ratesConfirmedAt, new Date())}` : ""}</p>}
      </>) : <p className="m-0">No rates saved yet. Add them from your statement.</p>}
      <button type="button" onClick={() => onEditRates(a)} className={cn(moreCls, "min-h-[44px] text-sm")}>{rates.length ? "Edit rates" : "Add rates"}<span className="sr-only"> for {a.name}</span></button>
    </div>
  );
}

export function AccountsScreen({ data, state, error, stale = false, userId, reload, onNavigate, onOpenAccount, selectedId }: { selectedId?: string | null; userId: string; data?: WorkspaceData; stale?: boolean; state: "loading" | "ready" | "error"; error?: string; reload: () => void; onNavigate: (hash: string) => void; onOpenAccount: (id: string) => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const view = useMemo(() => (data ? { groups: groupAccounts(data.accounts), totals: accountTotals(data.accounts) } : null), [data]);
  if (state === "error") return <Failed message={error} retry={reload} />;
  if (!data || !view) return <Loading label="Loading your accounts" />;

  const { groups, totals } = view;
  const now = new Date();
  const monzo = data.monzo?.connections.find((c) => !["disconnected", "cancelled", "revocation_uncertain"].includes(c.phase));
  const sync = monzo?.phase === "connected" ? monzo.sync : undefined;
  const open = onOpenAccount;
  const editRates = (x: HomeAccount) => { setConflict(false); setEditing(x.id); };
  const editingAccount = editing ? data.accounts.find((a) => a.id === editing) : undefined;
  const group = (id: string, title: string, children: React.ReactNode) => (
    <section aria-labelledby={id} className="mt-10 min-w-0">
      <h2 id={id} className={h2Cls}>{title}</h2>
      <ul className="m-0 list-none p-0">{children}</ul>
    </section>
  );
  return (
    <div className={pageCls}>
      <header className="flex items-center justify-between gap-4">
        <h1 className={h1Cls}>Accounts</h1>
        <button type="button" onClick={() => onNavigate("#bankstart")} className={cn(moreCls, "font-medium")}>Add<span className="sr-only"> an account</span></button>
      </header>
      <nav aria-label="Account tools" className="mt-1 flex flex-wrap items-center gap-x-5">
        <button type="button" onClick={() => onNavigate("#bankconnections")} className={quietCls}>Bank connections</button>
        <button type="button" onClick={() => onNavigate("#statementplaceholder")} className={quietCls}>Import statement</button>
      </nav>
      {conflict && <p role="status" className="m-0 mt-2 text-base text-muted-foreground">Rates changed elsewhere. Reopen them to see the latest.</p>}
      {stale && <p role="status" className="m-0 mt-2 text-[13px] text-muted-foreground">Couldn&rsquo;t refresh, showing your last update.</p>}

      {data.accounts.length === 0 ? (
        <div className="mt-8">
          <p className="m-0 text-base text-muted-foreground">No accounts yet. Add your first one to get started.</p>
          <button type="button" onClick={() => onNavigate("#bankstart")} className={moreCls}>Add an account</button>
        </div>
      ) : (<>
        <dl aria-label="Totals" className="m-0 mt-5 flex flex-wrap gap-x-7 gap-y-2 text-[15px] text-muted-foreground">
          <div><dt>You have</dt><dd className="m-0 text-[17px] font-medium text-foreground">{formatMinor(totals.positiveMinor)}</dd></div>
          <div><dt>You owe</dt><dd className="m-0 text-[17px] font-medium text-foreground">{formatMinor(-totals.negativeMinor)}</dd></div>
          <div><dt>Net</dt><dd className="m-0 text-[17px] font-medium text-foreground">{formatMinor(totals.netMinor)}</dd></div>
        </dl>
        <p className="m-0 mt-1.5 text-[13px] text-muted-foreground">Accounts marked not in totals are left out.</p>

        {monzo && (
          <div aria-label="Monzo" role="group" className="mt-6">
            <p className="m-0 text-base">{monzo.phase === "reconnect" ? "Monzo needs reconnecting" : "Monzo is live"}{sync ? `, auto-sync ${sync.enabled ? "on" : "off"}` : ""}</p>
            {sync?.lastSuccessAt && <p className="m-0 text-sm text-muted-foreground">Last synced {relativeTime(sync.lastSuccessAt, now)}</p>}
            {sync?.error && <p role="alert" className="m-0 mt-1 text-sm text-danger">{syncErrors[sync.error] ?? "Sync needs attention"}</p>}
            <button type="button" onClick={() => onNavigate("#monzodirect")} className={quietCls}>Manage Monzo</button>
          </div>
        )}

        {groups.current.length > 0 && group("acc-current", "Current accounts", groups.current.map((g) => (
          <li key={g.account.id}>
            <AccountRow account={g.account} now={now} onOpen={open} selected={g.account.id === selectedId} />
            {g.pots.length > 0 && <ul className="m-0 list-none p-0">{g.pots.map((p) => <li key={p.id}><AccountRow account={p} pot now={now} onOpen={open} selected={p.id === selectedId} /></li>)}</ul>}
            {g.pots.length > 0 && <p className="m-0 pb-2 pl-[54px] text-sm text-muted-foreground">With {g.pots.length} pot{g.pots.length === 1 ? "" : "s"}, {formatMinor(BigInt(g.account.signedMinor) + g.potsMinor)} in total</p>}
          </li>
        )))}
        {groups.savings.length > 0 && group("acc-savings", "Savings", groups.savings.map((a) => {
          const parent = a.parentAccountId ? data.accounts.find((x) => x.id === a.parentAccountId)?.name : undefined;
          return <li key={a.id}><AccountRow account={a} parentName={parent} now={now} onOpen={open} selected={a.id === selectedId} /></li>;
        }))}
        {groups.debts.length > 0 && group("acc-debts", "Cards and loans", groups.debts.map((a) => (
          <li key={a.id}><AccountRow account={a} now={now} onOpen={open} selected={a.id === selectedId} /><DebtNotes account={a} onEditRates={editRates} /></li>
        )))}
        {groups.other.length > 0 && group("acc-other", "Other", groups.other.map((a) => <li key={a.id}><AccountRow account={a} now={now} onOpen={open} selected={a.id === selectedId} /></li>))}
      </>)}
      {editingAccount && <RatesSheet account={editingAccount} userId={userId} open onOpenChange={(o) => { if (!o) setEditing(null); }} onSaved={reload} onConflict={() => setConflict(true)} />}
    </div>
  );
}
