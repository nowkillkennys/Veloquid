"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fieldCls as field, labelCls as lbl, moreCls, quietCls, solidCls, TidyLink } from "@/components/tidy/link";
import { BackLink, h1Cls, h2Cls, pageCls } from "@/components/tidy/section";
import { BankTile } from "@/components/tidy/wallet-card";
import { cn } from "@/lib/utils";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";
import { ago, phaseLabel } from "@/lib/monzo/model";
import { formatMinor } from "@/lib/home/money";
import {
  BALANCE_CONFIRM, DISCONNECT_BANK_CONFIRM, attemptText, buildMapChoices, providerHandoff, providersEnabled, startDestination, statusText, validStatus,
  type BankAttempt, type BankConnectionRow, type BankDetail, type BankingStatusView,
} from "@/lib/banking/hub";
import { EnduteCard } from "@/components/endute/endute-card";
import { bankCommand, checkBankSession, readBankConnection, readBankConnections, readBankingStatus } from "@/lib/client/banking";

interface Props { userId: string; data?: WorkspaceData; state: "loading" | "ready" | "error"; error?: string; stale?: boolean; reload: () => void; onNavigate: (hash: string) => void }
const note = "m-0 text-sm text-muted-foreground";
const btn = cn(quietCls, "text-base"), primaryBtn = solidCls;
type Ask = { title: string; body: string; label: string; run: () => Promise<void> } | null;

export function BankConnectionsScreen({ userId, data, reload, onNavigate }: Props) {
  const [status, setStatus] = useState<BankingStatusView | null>(null);
  const [statusState, setStatusState] = useState<"loading" | "ready" | "unavailable">("loading");
  const [rows, setRows] = useState<BankConnectionRow[]>([]);
  const [attempts, setAttempts] = useState<BankAttempt[]>([]);
  const [detail, setDetail] = useState<BankDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [match, setMatch] = useState<Record<string, string>>({});
  const [ask, setAsk] = useState<Ask>(null);
  const mounted = useRef(true);
  const busyRef = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const enabled = providersEnabled(status);

  const refresh = useCallback(async (id?: string) => {
    const list = await readBankConnections<{ connections: BankConnectionRow[]; attempts?: BankAttempt[] }>(userId);
    if (!mounted.current) return;
    setRows(list.connections); setAttempts(list.attempts ?? []);
    if (id) { const d = await readBankConnection<BankDetail>(userId, id); if (mounted.current) { setDetail(d); setMatch({}); } }
  }, [userId]);

  useEffect(() => {
    void (async () => {
      try {
        const s = validStatus(await readBankingStatus(userId)); // fail closed on any unexpected shape
        if (!mounted.current) return;
        if (!s) throw new Error("Unexpected provider status");
        setStatus(s); setStatusState("ready");
        if (providersEnabled(s)) await refresh();
      } catch { if (mounted.current) setStatusState("unavailable"); }
    })();
  }, [userId, refresh]);

  async function working(work: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setMsg("");
    try { await checkBankSession(userId); await work(); }
    catch (e) { if (mounted.current) setMsg(e instanceof Error && e.message ? e.message : "Bank connection needs review."); }
    finally { busyRef.current = false; if (mounted.current) setBusy(false); }
  }
  const ledger = async () => { reload(); };
  const start = (provider: string) => working(async () => {
    const environment = status?.environment;
    if (environment !== "sandbox" && environment !== "production") throw new Error("Provider environment is not configured.");
    const result = await bankCommand<{ provider?: string; hostedLinkUrl?: string; authorizationUrl?: string }>(userId, { action: "start", provider, environment });
    location.assign(startDestination(result));
  });
  const discover = (id: string) => working(async () => { await bankCommand(userId, { action: "discover", id }); await refresh(id); });
  const sync = (id: string, kind: "sync" | "disconnect") => working(async () => { await bankCommand(userId, { action: kind, id }); await bankCommand(userId, { action: "work", id }); await ledger(); await refresh(id); });
  const work = (id: string) => working(async () => { await bankCommand(userId, { action: "work", id }); await ledger(); await refresh(id); });
  const applyBalance = (choiceId: string) => working(async () => {
    const a = detail?.accounts.find((x) => x.choiceId === choiceId), local = data?.accounts.find((x) => x.id === a?.accountId);
    if (!detail || !a || !local) throw new Error("Reload the matched account.");
    await bankCommand(userId, { action: "balance", id: detail.connection.id, choiceId, accountVersion: local.version, runtimeVersion: detail.runtimeVersion });
    await ledger(); await refresh(detail.connection.id);
  });
  const saveMatches = (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    void working(async () => {
      const choices = buildMapChoices(match, data?.accounts ?? []), id = detail.connection.id;
      await bankCommand(userId, { action: "map", id, runtimeVersion: detail.runtimeVersion, choices });
      await refresh(id);
    });
  };

  const monzo = data?.monzo?.connections.find((x) => x.phase === "connected") ?? data?.monzo?.connections.at(-1);
  const d = detail;
  const monzoState = !data?.monzo?.ready ? "Not configured" : monzo ? (monzo.phase === "connected" ? (monzo.sync ? "Connected" : "Connected, import not finished") : phaseLabel(monzo.phase)) : "Ready to authorise";
  return (
    <div className={pageCls}>
      <BackLink label="Accounts" onClick={() => onNavigate("#accounts")} />
      <h1 className={h1Cls}>Bank connections</h1>

      <section aria-label="Monzo direct" className="mt-8 min-w-0">
        <div className="grid grid-cols-[40px_minmax(0,1fr)] items-center gap-3.5">
          <BankTile provider="Monzo" name="Monzo" />
          <div className="min-w-0"><h2 className={cn(h2Cls, "mb-0")}>Monzo</h2><p className="m-0 text-base">{monzoState}</p></div>
        </div>
        {monzo?.sync && <p className={cn(note, "mt-2")}>Last sync {ago(monzo.sync.lastSuccessAt)}, auto-sync {monzo.sync.enabled ? "on" : "off"}</p>}
        <p className={cn(note, "mt-1 max-w-[60ch]")}>Personal-use direct connection, read-only. Separate from the bank-feed providers below.</p>
        <button type="button" onClick={() => onNavigate("#monzodirect")} className={moreCls}>{monzo?.phase === "connected" ? "Manage Monzo" : "Set up Monzo"}</button>
      </section>

      <EnduteCard userId={userId} onNavigate={onNavigate} reload={reload} />

      <section aria-labelledby="bc-providers" className="mt-14 min-w-0">
        <h2 id="bc-providers" className={h2Cls}>Other bank-feed providers</h2>
        {statusState === "loading" && <p role="status" className={note}>Loading…</p>}
        {statusState === "unavailable" && <p role="alert" className="m-0 text-base">Bank connection setup is unavailable. You can still add a manual account or import a statement.</p>}
        {statusState === "ready" && !enabled && (<>
          <h3 className="m-0 text-base font-medium">Bank connections await setup</h3>
          <p className="m-0 text-base text-muted-foreground">Plaid and Enable Banking remain disabled while access, coverage and verification are pending.</p>
        </>)}
        {status && (<div className="mt-3 flex flex-col gap-3">
          <ul className="m-0 list-none p-0">{status.providers.map((p) => <li key={p.id} className="py-1.5"><span className="block text-[17px]">{p.name}</span><span className="block text-sm text-muted-foreground">{p.enabled ? "Enabled" : providerHandoff(p.id).replaceAll(" — ", ", ")}</span></li>)}</ul>
          <p className={cn(note, "max-w-[60ch]")}>Plaid declined production access for personal use. Its Sandbox contains synthetic test data only. Enable Banking access and UK coverage remain unconfirmed. Endute (above) is the selected UK bank-feed provider, handled separately from these aggregators. No authorisation has started and no account has been connected through the aggregators.</p>
          <h3 className="m-0 mt-2 text-base font-medium">Initial institutions</h3>
          <ul className="m-0 list-none p-0 text-base text-muted-foreground">{status.institutions.map((i) => <li key={i.id}>{i.name}, coverage unconfirmed</li>)}</ul>
        </div>)}
        {!enabled && <button type="button" onClick={() => onNavigate("#bankstart")} className={cn(moreCls, "mt-2")}>Add an account manually or import a statement</button>}
      </section>

      {enabled && (<>
        <div aria-live="polite">{busy && <p role="status" className="m-0 text-base">Working…</p>}{msg && <p role="alert" className="m-0 text-base text-danger">{msg}</p>}</div>
        <section aria-labelledby="bc-yours" className="mt-14 min-w-0">
          <h2 id="bc-yours" className={h2Cls}>Your bank connections</h2>
          <p className={note}>Disconnecting stops imports and requests revocation. Saved history is retained.</p>
          <div className="flex flex-wrap gap-x-6 py-2">
            <button type="button" className={btn} disabled={busy} onClick={() => void working(() => refresh(detail?.connection.id))}>Refresh connection status</button>
            {status!.providers.map((p) => <button key={p.id} type="button" className={btn} disabled={!p.enabled || busy} onClick={() => void start(p.id)}>Add a connection with {p.name}{p.enabled ? "" : ", awaiting setup"}</button>)}
          </div>
          {rows.length === 0 ? <p className="m-0 text-base text-muted-foreground">No bank connections yet.</p> : (
            <ul className="m-0 list-none p-0">{rows.map((r) => (
              <li key={r.id}><button type="button" disabled={busy} onClick={() => void working(() => refresh(r.id))} className="block min-h-[44px] w-full rounded py-2 text-left cursor-pointer hover:text-accent disabled:opacity-60">
                <span className="block text-[17px]">{r.institutionLabel}</span><span className="block text-sm text-muted-foreground">{statusText(r.state)}</span></button></li>))}</ul>)}
        </section>

        {attempts.length > 0 && (<section aria-labelledby="bc-history" className="mt-14 min-w-0"><h2 id="bc-history" className={h2Cls}>Authorisation history</h2>
          <ul className="m-0 list-none p-0">{attempts.map((a, i) => (<li key={i} className="py-2"><span className="block text-[17px]">{a.provider}, {a.environment}</span><span className="block text-sm text-muted-foreground">{a.createdAt}</span><p className="m-0 text-base">{attemptText(a)}</p>
            {a.connectionId && <button type="button" className={btn} disabled={busy} onClick={() => void working(() => refresh(a.connectionId!))}>Review saved connection</button>}</li>))}</ul>
        </section>)}

        {d && (<section aria-label={d.connection.institutionLabel} className="mt-14 min-w-0">
          <h2 className={h2Cls}>{d.connection.institutionLabel}</h2>
          <p className="m-0 text-base">{statusText(d.connection.state)}, {d.connection.environment}</p>
          <p className={note}>Last successful sync: {d.connection.lastSuccessfulSyncAt || "Never"}</p>
          <p className={note}>Consent expires: {d.connection.consentExpiresAt || "Not supplied. Do not assume indefinite access."}</p>
          {d.job && <p role="status" className="m-0 text-base">{d.job.kind}: {d.job.state} {d.job.error ?? ""}</p>}
          <div className="mt-3 flex flex-col items-start gap-2">
            {d.connection.state === "awaiting_mapping" && (<>
              <button type="button" className={primaryBtn} disabled={busy} onClick={() => void discover(d.connection.id)}>Retrieve account choices</button>
              <p className={note}>Match each selected bank account to an existing Veloquid account. To create a new one, use <button type="button" onClick={() => onNavigate("#bankstart")} className="inline cursor-pointer text-accent underline underline-offset-4">Add manual account</button>, then return here. Unselected accounts won&apos;t be imported.</p>
              <form onSubmit={saveMatches} className="flex w-full max-w-[560px] flex-col gap-4">
                {d.accounts.map((a) => (<div key={a.choiceId}><label htmlFor={`bm-${a.choiceId}`} className={lbl}>{a.name} {a.maskedIdentification ?? ""} ({a.currency})</label>
                  <select id={`bm-${a.choiceId}`} className={field} value={match[a.choiceId] ?? ""} onChange={(e) => setMatch((m) => ({ ...m, [a.choiceId]: e.target.value }))}><option value="">Do not import</option>{(data?.accounts ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>))}
                <div><button type="submit" className={primaryBtn} disabled={busy || d.accounts.length === 0}>Confirm matches</button></div>
              </form></>)}
            {d.connection.state === "connected" && (<>
              <button type="button" className={primaryBtn} disabled={busy} onClick={() => void sync(d.connection.id, "sync")}>Sync transactions</button>
              <button type="button" className={btn} disabled={busy} onClick={() => void discover(d.connection.id)}>Refresh retrieved balances</button>
              <p className={note}>Transactions import as history. Applying a retrieved current balance is a separate reviewed action. Provider data may be cached.</p>
              {d.accounts.filter((a) => a.accountId && a.balance?.type === "current" && a.kind !== "unknown").map((a) => (
                <div key={a.choiceId} className="py-1.5"><span className="block text-[17px]">{a.name}, {formatMinor(a.balance!.signedMinor)}</span><span className="block text-sm text-muted-foreground">Retrieved {a.balance!.observedAt}</span>
                  <button type="button" className={btn} disabled={busy} onClick={() => { const local = data?.accounts.find((x) => x.id === a.accountId); setAsk({ title: "Review and apply this balance", body: BALANCE_CONFIRM(formatMinor(a.balance!.signedMinor), local?.name ?? a.name), label: "Apply balance", run: () => applyBalance(a.choiceId) }); }}>Review and apply this balance</button></div>))}</>)}
            {d.connection.state !== "disconnected" && <button type="button" className={btn} disabled={busy} onClick={() => setAsk({ title: "Disconnect this feed?", body: DISCONNECT_BANK_CONFIRM, label: "Disconnect and retain history", run: () => sync(d.connection.id, "disconnect") })}>Disconnect and retain history</button>}
            {d.job && <button type="button" className={btn} disabled={busy} onClick={() => void work(d.connection.id)}>Process queued work or retry</button>}
          </div>
        </section>)}
      </>)}

      <Dialog open={ask !== null} onOpenChange={(o) => { if (!o) setAsk(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>{ask?.title}</DialogTitle><DialogDescription>{ask?.body}</DialogDescription></DialogHeader>
          <DialogFooter className="justify-end">
            <TidyLink tone="muted" className="text-base" onClick={() => setAsk(null)}>Cancel</TidyLink>
            <button type="button" className={primaryBtn} onClick={() => { const run = ask?.run; setAsk(null); void run?.(); }}>{ask?.label}</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
