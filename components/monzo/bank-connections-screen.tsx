"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Card, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Frame, btn, field, focus, lbl, primaryBtn } from "@/components/settings/frame";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";
import { ago, cash, phaseLabel } from "@/lib/monzo/model";
import {
  BALANCE_CONFIRM, DISCONNECT_BANK_CONFIRM, attemptText, buildMapChoices, providerHandoff, providersEnabled, startDestination, statusText, validStatus,
  type BankAttempt, type BankConnectionRow, type BankDetail, type BankingStatusView,
} from "@/lib/banking/hub";
import { EnduteCard } from "@/components/endute/endute-card";
import { bankCommand, checkBankSession, readBankConnection, readBankConnections, readBankingStatus } from "@/lib/client/banking";

interface Props { userId: string; data?: WorkspaceData; state: "loading" | "ready" | "error"; error?: string; stale?: boolean; reload: () => void; onNavigate: (hash: string) => void }
const note = "text-xs text-muted-foreground";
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
  return (
    <Frame title="Bank connections" back="#accounts" backLabel="Accounts" onNavigate={onNavigate}>
      <Card aria-label="Monzo direct">
        <CardTitle>Monzo</CardTitle>
        <p className="text-sm font-medium">{!data?.monzo?.ready ? "Not configured" : monzo ? (monzo.phase === "connected" ? (monzo.sync ? "Connected" : "Connected · import not finished") : phaseLabel(monzo.phase)) : "Ready to authorise"}</p>
        {monzo?.sync && <p className={note}>Last sync {ago(monzo.sync.lastSuccessAt)} · auto-sync {monzo.sync.enabled ? "on" : "off"}</p>}
        <p className={note}>Personal-use direct connection, read-only. Separate from the bank-feed providers below.</p>
        <button type="button" onClick={() => onNavigate("#monzodirect")} className={`mt-1 flex min-h-[44px] items-center gap-1 rounded-xl text-sm font-semibold text-primary cursor-pointer ${focus}`}>{monzo?.phase === "connected" ? "Manage Monzo" : "Set up Monzo"}<ChevronRight className="h-4 w-4" aria-hidden /></button>
      </Card>

      <EnduteCard userId={userId} onNavigate={onNavigate} reload={reload} />

      <Card aria-label="Bank-feed providers">
        <CardTitle>Bank-feed providers</CardTitle>
        {statusState === "loading" && <p role="status" className={note}>Loading…</p>}
        {statusState === "unavailable" && <p role="alert" className="text-sm">Bank connection setup is unavailable. You can still add a manual account or import a statement.</p>}
        {statusState === "ready" && !enabled && (<>
          <h3 className="text-sm font-semibold">Bank connections await setup</h3>
          <p className="text-sm text-muted-foreground">Plaid and Enable Banking remain disabled while access, coverage and verification are pending.</p>
        </>)}
        {status && (<div className="mt-2 flex flex-col gap-2">
          {status.providers.map((p) => <div key={p.id} className="rounded-xl border border-border p-3 text-sm"><strong>{p.name}</strong><p className={note}>{p.enabled ? "Enabled" : providerHandoff(p.id)}</p></div>)}
          <p className={note}>Plaid declined production access for personal use. Its Sandbox contains synthetic test data only. Enable Banking access and UK coverage remain unconfirmed. Endute (above) is the selected UK bank-feed provider, handled separately from these aggregators. No authorisation has started and no account has been connected through the aggregators.</p>
          <h3 className="text-sm font-semibold">Initial institutions</h3>
          <ul className="m-0 list-none p-0 text-sm text-muted-foreground">{status.institutions.map((i) => <li key={i.id}>{i.name} — coverage unconfirmed</li>)}</ul>
        </div>)}
        {!enabled && <button type="button" onClick={() => onNavigate("#bankstart")} className={`${primaryBtn} mt-3`}>Add an account manually or import a statement</button>}
      </Card>

      {enabled && (<>
        <div aria-live="polite">{busy && <p role="status" className="text-sm">Working…</p>}{msg && <p role="alert" className="text-sm text-danger">{msg}</p>}</div>
        <Card aria-label="Your bank connections">
          <CardTitle>Your bank connections</CardTitle>
          <p className={note}>Disconnecting stops imports and requests revocation. Saved history is retained.</p>
          <div className="flex flex-wrap gap-2 py-2">
            <button type="button" className={btn} disabled={busy} onClick={() => void working(() => refresh(detail?.connection.id))}>Refresh connection status</button>
            {status!.providers.map((p) => <button key={p.id} type="button" className={btn} disabled={!p.enabled || busy} onClick={() => void start(p.id)}>Add a connection · {p.name}{p.enabled ? "" : " — awaiting setup"}</button>)}
          </div>
          {rows.length === 0 ? <p className="text-sm text-muted-foreground">No bank connections yet.</p> : (
            <ul className="m-0 list-none p-0">{rows.map((r) => (
              <li key={r.id}><button type="button" disabled={busy} onClick={() => void working(() => refresh(r.id))} className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl px-2 py-2 text-left cursor-pointer hover:bg-muted ${focus}`}>
                <span className="text-sm">{r.institutionLabel}<small className="block text-xs text-muted-foreground">{statusText(r.state)}</small></span><ChevronRight className="h-4 w-4" aria-hidden /></button></li>))}</ul>)}
        </Card>

        {attempts.length > 0 && (<Card aria-label="Authorisation history"><CardTitle>Authorisation history</CardTitle>
          {attempts.map((a, i) => (<div key={i} className="mb-2 rounded-xl border border-border p-3 text-sm"><strong>{a.provider} · {a.environment}</strong> <span className={note}>{a.createdAt}</span><p className="text-sm">{attemptText(a)}</p>
            {a.connectionId && <button type="button" className={btn} disabled={busy} onClick={() => void working(() => refresh(a.connectionId!))}>Review saved connection</button>}</div>))}
        </Card>)}

        {d && (<Card aria-label={d.connection.institutionLabel}>
          <CardTitle>{d.connection.institutionLabel}</CardTitle>
          <p className="text-sm">{statusText(d.connection.state)} · {d.connection.environment}</p>
          <p className={note}>Last successful sync: {d.connection.lastSuccessfulSyncAt || "Never"}</p>
          <p className={note}>Consent expires: {d.connection.consentExpiresAt || "Not supplied — do not assume indefinite access"}</p>
          {d.job && <p role="status" className="text-sm">{d.job.kind}: {d.job.state} {d.job.error ?? ""}</p>}
          <div className="mt-2 flex flex-col gap-2">
            {d.connection.state === "awaiting_mapping" && (<>
              <button type="button" className={primaryBtn} disabled={busy} onClick={() => void discover(d.connection.id)}>Retrieve account choices</button>
              <p className={note}>Match each selected bank account to an existing Veloquid account. To create a new one, use <button type="button" onClick={() => onNavigate("#bankstart")} className={`inline text-primary underline cursor-pointer ${focus}`}>Add manual account</button>, then return here. Unselected accounts won&apos;t be imported.</p>
              <form onSubmit={saveMatches} className="flex flex-col gap-2">
                {d.accounts.map((a) => (<div key={a.choiceId}><label htmlFor={`bm-${a.choiceId}`} className={lbl}>{a.name} {a.maskedIdentification ?? ""} ({a.currency})</label>
                  <select id={`bm-${a.choiceId}`} className={field} value={match[a.choiceId] ?? ""} onChange={(e) => setMatch((m) => ({ ...m, [a.choiceId]: e.target.value }))}><option value="">Do not import</option>{(data?.accounts ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>))}
                <button type="submit" className={primaryBtn} disabled={busy || d.accounts.length === 0}>Confirm matches</button>
              </form></>)}
            {d.connection.state === "connected" && (<>
              <button type="button" className={primaryBtn} disabled={busy} onClick={() => void sync(d.connection.id, "sync")}>Sync transactions</button>
              <button type="button" className={btn} disabled={busy} onClick={() => void discover(d.connection.id)}>Refresh retrieved balances</button>
              <p className={note}>Transactions import as history. Applying a retrieved current balance is a separate reviewed action. Provider data may be cached.</p>
              {d.accounts.filter((a) => a.accountId && a.balance?.type === "current" && a.kind !== "unknown").map((a) => (
                <div key={a.choiceId} className="rounded-xl border border-border p-3 text-sm"><strong>{a.name}</strong> <span className="tabular">{cash(a.balance!.signedMinor)}</span><small className="block text-xs text-muted-foreground">Retrieved {a.balance!.observedAt}</small>
                  <button type="button" className={btn} disabled={busy} onClick={() => { const local = data?.accounts.find((x) => x.id === a.accountId); setAsk({ title: "Review and apply this balance", body: BALANCE_CONFIRM(cash(a.balance!.signedMinor), local?.name ?? a.name), label: "Apply balance", run: () => applyBalance(a.choiceId) }); }}>Review and apply this balance</button></div>))}</>)}
            {d.connection.state !== "disconnected" && <button type="button" className={btn} disabled={busy} onClick={() => setAsk({ title: "Disconnect this feed?", body: DISCONNECT_BANK_CONFIRM, label: "Disconnect and retain history", run: () => sync(d.connection.id, "disconnect") })}>Disconnect and retain history</button>}
            {d.job && <button type="button" className={btn} disabled={busy} onClick={() => void work(d.connection.id)}>Process queued work / retry</button>}
          </div>
        </Card>)}
      </>)}

      <Dialog open={ask !== null} onOpenChange={(o) => { if (!o) setAsk(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>{ask?.title}</DialogTitle><DialogDescription>{ask?.body}</DialogDescription></DialogHeader>
          <DialogFooter className="justify-end">
            <button type="button" className={btn} onClick={() => setAsk(null)}>Cancel</button>
            <button type="button" className={primaryBtn} onClick={() => { const run = ask?.run; setAsk(null); void run?.(); }}>{ask?.label}</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Frame>
  );
}
