"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink } from "lucide-react";
import { moreCls, quietCls, solidCls } from "@/components/tidy/link";
import { h2Cls } from "@/components/tidy/section";
import { BankTile } from "@/components/tidy/wallet-card";
import { cn } from "@/lib/utils";
import { ago } from "@/lib/monzo/model";
import { DISCONNECT_NOTE, ENDUTE_PORTAL, SYNC_NOW_NOTE, flagReason, incompleteText, pauseText, quarantineReason, renewalText, statusLabel, type EnduteStatus } from "@/lib/endute/model";
import { formatMinor } from "@/lib/home/money";
import { enduteCommand, readEnduteStatus } from "@/lib/client/endute";
const note = "m-0 text-sm text-muted-foreground";
const btn = cn(quietCls, "text-base");
const h3 = "m-0 mb-1 mt-8 text-[17px] font-semibold";

/** Endute direct card for Bank connections. Reads saved state only; Sync now and Disconnect are explicit actions. */
export function EnduteCard({ userId, onNavigate, reload }: { userId: string; onNavigate: (hash: string) => void; reload: () => void }) {
  const [status, setStatus] = useState<EnduteStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [allFlags, setAllFlags] = useState(false);
  const [msg, setMsg] = useState("");
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const load = useCallback(async () => { try { const s = await readEnduteStatus(userId); if (mounted.current) setStatus(s); } catch { if (mounted.current) setStatus({ configured: false, ready: false }); } }, [userId]);
  useEffect(() => { void load(); }, [load]);
  // After any Endute action, tell the rest of the app its data changed (Spending, Accounts, Home refetch at once).
  async function act(work: () => Promise<string | void>) {
    if (busy) return;
    setBusy(true); setMsg("");
    try { const m = await work(); if (m && mounted.current) setMsg(m); await load(); dispatchEvent(new Event("veloquid:data-changed")); } catch (e) { if (mounted.current) setMsg(e instanceof Error && e.message ? e.message : "Endute request failed."); } finally { if (mounted.current) setBusy(false); }
  }
  const linked = (status?.accounts ?? []).filter((a) => a.linkedAccountId);
  const state = !status ? "Loading…" : !status.configured ? "Not configured" : !status.ready ? "Configured, database setup pending" : status.phase === "disconnected" ? "Disconnected, history kept" : linked.length ? "Connected" : "Ready to review accounts";
  const renewals = [...new Map((status?.accounts ?? []).filter((a) => a.consentRenewalDue).map((a) => [a.institution + a.consentRenewalDue, a])).values()];
  const incomplete = linked.map((a) => incompleteText(a.sync?.incomplete)).find(Boolean);
  const w = status?.webhook;
  const flags = status?.flags ?? [];
  return (
    <section aria-label="Endute" className="mt-14 min-w-0">
      <div className="grid grid-cols-[40px_minmax(0,1fr)] items-center gap-3.5">
        <BankTile kind="current" provider="Endute" name="Endute" />
        <div className="min-w-0"><h2 className={cn(h2Cls, "mb-0")}>Endute, UK bank feeds</h2><p className="m-0 text-base">{state}</p></div>
      </div>
      <p className={cn(note, "mt-2 max-w-[60ch]")}>Read-only. Link or renew banks in Endute; Veloquid only reads what Endute holds. Personal use, your own accounts.</p>
      {status?.configured && status.ready && (<>
        {pauseText(status.pause) && <p role="alert" className="m-0 mt-2 text-base text-danger">{pauseText(status.pause)}</p>}
        {incomplete && <p role="alert" className="m-0 mt-2 text-base text-danger">{incomplete}</p>}
        {(status.quarantine ?? []).length > 0 && (<>
          <h3 className={h3}>Rows set aside</h3>
          <p className={cn(note, "max-w-[60ch]")}>These never reach your history. Dismissing one lets the account resume: an unreadable row is ignored from then on; a conflicting row keeps your saved version.</p>
          <ul className="m-0 mt-1 list-none p-0">{status.quarantine!.map((q) => (
            <li key={q.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 py-1.5">
              <span className="min-w-0"><span className="block truncate text-[17px]">{q.description ?? "No description"}</span><span className="block text-sm text-muted-foreground">{[q.date ?? "No date", q.amount ?? "no amount", quarantineReason(q.reason)].join(", ")}</span></span>
              <button type="button" className={btn} disabled={busy} onClick={() => void act(async () => { await enduteCommand(userId, "items", { action: "dismiss_quarantine", key: q.key }); })}>Dismiss<span className="sr-only"> {q.description ?? "row"}</span></button>
            </li>))}</ul></>)}
        {flags.length > 0 && (<>
          <h3 className={h3}>Possible transfers to check</h3>
          <p className={cn(note, "max-w-[60ch]")}>None were paired automatically. <strong className="font-medium text-foreground">Transfer</strong> keeps an entry out of spending and income; <strong className="font-medium text-foreground">Keep</strong> leaves it as it is.</p>
          {flags.length > 1 && <button type="button" className={moreCls} disabled={busy} onClick={() => void act(async () => { await enduteCommand(userId, "items", { action: "transfer_flags", ledgerIds: flags.map((f) => f.ledgerId) }); })}>Treat all {flags.length} as transfers</button>}
          <ul className="m-0 list-none p-0">{(allFlags ? flags : flags.slice(0, 5)).map((f) => (
            <li key={f.ledgerId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 py-1.5">
              <span className="min-w-0"><span className="block truncate text-[17px]">{f.description ?? "Entry"}</span><span className="block text-sm text-muted-foreground">{[f.date, f.amountMinor ? formatMinor(f.amountMinor) : null, flagReason(f.reason)].filter(Boolean).join(", ")}</span></span>
              <span className="flex shrink-0 gap-4">
                <button type="button" className={btn} disabled={busy} onClick={() => void act(async () => { await enduteCommand(userId, "items", { action: "transfer_flags", ledgerIds: [f.ledgerId] }); })}>Transfer<span className="sr-only"> {f.description ?? "entry"}</span></button>
                <button type="button" className={btn} disabled={busy} onClick={() => void act(async () => { await enduteCommand(userId, "items", { action: "accept_flag", ledgerId: f.ledgerId }); })}>Keep<span className="sr-only"> {f.description ?? "entry"}</span></button>
              </span>
            </li>))}</ul>
          {flags.length > 5 && <button type="button" className={btn} onClick={() => setAllFlags((v) => !v)}>{allFlags ? "Show fewer" : `Show all ${flags.length}`}</button>}</>)}
        <h3 className={h3}>Connections in Endute</h3>
        {(status.connections ?? []).length === 0 ? <p className={note}>None read yet. Use Review accounts and import.</p> : (
          <ul className="m-0 list-none p-0">{status.connections!.map((c) => <li key={c.id} className="py-1"><span className="block text-[17px]">{c.institution}</span><span className="block text-sm text-muted-foreground">{statusLabel(c.status)}{c.sandbox ? ", sandbox (synthetic test data)" : ""}</span></li>)}</ul>)}
        {linked.length > 0 && (<>
          <h3 className={h3}>Linked accounts</h3>
          <ul className="m-0 list-none p-0">{linked.map((a) => (
            <li key={a.id} className="py-1.5">
              <span className="block truncate text-[17px]">{a.name}</span>
              <span className="block text-sm text-muted-foreground">{a.institution}. Last synced by Endute {ago(a.lastSyncedAt)}, read by Veloquid {ago(a.sync?.lastSuccessAt)}{a.sync?.balance?.asOf ? `, balance as of ${ago(a.sync.balance.asOf)}${a.sync.balance.rounded ? " (rounded to pence)" : ""}` : ""}</span>
              <button type="button" className={btn} disabled={busy} onClick={() => void act(async () => { await enduteCommand(userId, "items", { action: "unlink", endAccountId: a.id }); reload(); return "Unlinked. Saved history is kept and the account can now be edited or removed."; })}>Unlink {a.name}</button>
            </li>))}</ul>
        </>)}
        {renewals.map((a) => <p key={a.id} className="m-0 mt-1 text-base">{renewalText(a.consentRenewalDue)}, {a.institution}</p>)}
        <a href={ENDUTE_PORTAL} target="_blank" rel="noopener noreferrer" className={cn(moreCls, "gap-1")}>Open Endute to link or renew a bank<ExternalLink className="h-4 w-4" aria-hidden /><span className="sr-only"> (opens in a new tab)</span></a>
        <h3 className={h3}>Webhooks</h3>
        <p className={note}>{!w?.secretConfigured ? "No webhook secret on this server; Veloquid checks Endute every 2 hours instead." : `Last event ${w.lastEventAt ? ago(w.lastEventAt) + (w.lastEventType ? `, ${w.lastEventType}` : "") : "none yet"}${w.jobs.queued ? `, ${w.jobs.queued} queued` : ""}${w.jobs.failed ? `, ${w.jobs.failed} failed` : ""}`}</p>
        {w?.verifyCode && <p className="m-0 mt-1 text-base">Verification code to enter in Endute (valid for 1 hour): <strong className="tabular font-semibold">{w.verifyCode.code}</strong></p>}
        <label className="mt-3 flex min-h-[44px] max-w-[560px] cursor-pointer items-start justify-between gap-4 py-1">
          <span><span className="block text-base">Automatic refresh</span><span className={cn(note, "block")}>Webhooks and a 2-hour check on the server, even when the app is closed. Pauses on problems.</span></span>
          <input type="checkbox" role="switch" checked={status.settings?.autoRefresh === true} disabled={busy} onChange={(e) => void act(async () => { await enduteCommand(userId, "settings", { autoRefresh: e.target.checked }); })} className="mt-1 h-5 w-5 shrink-0 accent-[var(--accent)]" />
        </label>
      </>)}
      <div aria-live="polite">{msg && <p role="status" className="m-0 mt-2 text-base">{msg}</p>}</div>
      {status?.configured && status.ready && (
        <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1">
          <button type="button" className={solidCls} disabled={busy} onClick={() => onNavigate("#endute")}>Review accounts and import</button>
          {linked.length > 0 && status.phase !== "disconnected" && <button type="button" className={btn} disabled={busy} onClick={() => void act(async () => { const r = await enduteCommand<{ skipped?: string; imported?: number }>(userId, "refresh"); reload(); return r.skipped ? "Nothing to read right now." : `Read from Endute. ${r.imported ?? 0} new transaction(s).`; })}>Sync now</button>}
          {linked.length > 0 && status.phase !== "disconnected" && <button type="button" className={btn} disabled={busy} onClick={() => setConfirmDisconnect(true)}>Disconnect</button>}
          {status.phase === "disconnected" && <button type="button" className={btn} disabled={busy} onClick={() => void act(async () => { await enduteCommand(userId, "settings", { resume: true }); return "Reading from Endute again."; })}>Reconnect</button>}
        </div>
      )}
      {linked.length > 0 && <p className={cn(note, "mt-1 max-w-[60ch]")}>{SYNC_NOW_NOTE}</p>}
      {confirmDisconnect && (<div role="alertdialog" aria-label="Disconnect Endute" className="mt-4 max-w-[560px]"><p className="m-0 text-base">{DISCONNECT_NOTE}</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-6"><button type="button" className={btn} onClick={() => setConfirmDisconnect(false)}>Cancel</button>
          <button type="button" className={cn(btn, "text-danger hover:text-danger")} disabled={busy} onClick={() => { setConfirmDisconnect(false); void act(async () => { await enduteCommand(userId, "disconnect"); return "Disconnected. History is kept."; }); }}>Disconnect and keep history</button></div></div>)}
    </section>
  );
}
