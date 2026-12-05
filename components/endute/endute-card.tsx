"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronRight, ExternalLink } from "lucide-react";
import { Card, CardTitle } from "@/components/ui/card";
import { btn, focus } from "@/components/settings/frame";
import { ago } from "@/lib/monzo/model";
import { DISCONNECT_NOTE, ENDUTE_PORTAL, SYNC_NOW_NOTE, flagReason, incompleteText, pauseText, quarantineReason, renewalText, statusLabel, type EnduteStatus } from "@/lib/endute/model";
import { cash } from "@/lib/monzo/model";
import { enduteCommand, readEnduteStatus } from "@/lib/client/endute";
const note = "text-xs text-muted-foreground";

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
  const state = !status ? "Loading…" : !status.configured ? "Not configured" : !status.ready ? "Configured · database setup pending" : status.phase === "disconnected" ? "Disconnected · history kept" : linked.length ? "Connected" : "Ready to review accounts";
  const renewals = [...new Map((status?.accounts ?? []).filter((a) => a.consentRenewalDue).map((a) => [a.institution + a.consentRenewalDue, a])).values()];
  const incomplete = linked.map((a) => incompleteText(a.sync?.incomplete)).find(Boolean);
  const w = status?.webhook;
  return (
    <Card aria-label="Endute">
      <CardTitle>Endute (UK bank feeds)</CardTitle>
      <p className="text-sm font-medium">{state}</p>
      <p className={note}>Read-only. Link or renew banks in Endute; Veloquid only reads what Endute holds. Personal use, your own accounts.</p>
      {status?.configured && status.ready && (<>
        {pauseText(status.pause) && <p role="alert" className="text-sm text-danger">{pauseText(status.pause)}</p>}
        {incomplete && <p role="alert" className="text-sm text-danger">{incomplete}</p>}
        {(status.quarantine ?? []).length > 0 && (<>
          <h3 className="mt-2 text-sm font-semibold">Rows set aside</h3>
          <p className={note}>These never reach your history. Dismissing one lets the account resume: an unreadable row is ignored from then on; a conflicting row keeps your saved version.</p>
          <ul className="m-0 list-none p-0 text-sm">{status.quarantine!.map((q) => <li key={q.key} className="flex items-start justify-between gap-2 py-1"><span className="min-w-0">{q.date ?? "No date"} · {q.description ?? "No description"} · {q.amount ?? "no amount"}<small className="block text-xs text-muted-foreground">{quarantineReason(q.reason)}</small></span><button type="button" className={btn} disabled={busy} onClick={() => void act(async () => { await enduteCommand(userId, "items", { action: "dismiss_quarantine", key: q.key }); })}>Dismiss</button></li>)}</ul></>)}
        {(status.flags ?? []).length > 0 && (<>
          <h3 className="mt-2 text-sm font-semibold">Possible transfers to check</h3>
          <p className={note}>None were paired automatically. <strong>Transfer</strong> keeps an entry out of spending and income; <strong>Keep</strong> leaves it as it is.</p>
          {status.flags!.length > 1 && <button type="button" className={btn} disabled={busy} onClick={() => void act(async () => { await enduteCommand(userId, "items", { action: "transfer_flags", ledgerIds: status.flags!.map((f) => f.ledgerId) }); })}>Treat all {status.flags!.length} as transfers</button>}
          <ul className="m-0 list-none p-0 text-sm">{(allFlags ? status.flags! : status.flags!.slice(0, 5)).map((f) => <li key={f.ledgerId} className="flex items-start justify-between gap-2 py-1"><span className="min-w-0">{f.date ?? ""} · {f.description ?? "Entry"} · {f.amountMinor ? cash(f.amountMinor) : ""}<small className="block text-xs text-muted-foreground">{flagReason(f.reason)}</small></span><span className="flex shrink-0 gap-2"><button type="button" className={btn} disabled={busy} onClick={() => void act(async () => { await enduteCommand(userId, "items", { action: "transfer_flags", ledgerIds: [f.ledgerId] }); })}>Transfer</button><button type="button" className={btn} disabled={busy} onClick={() => void act(async () => { await enduteCommand(userId, "items", { action: "accept_flag", ledgerId: f.ledgerId }); })}>Keep</button></span></li>)}</ul>
          {status.flags!.length > 5 && <button type="button" className={`${focus} text-sm font-medium text-primary`} onClick={() => setAllFlags((v) => !v)}>{allFlags ? "Show fewer" : `Show all ${status.flags!.length}`}</button>}</>)}
        <h3 className="mt-2 text-sm font-semibold">Connections in Endute</h3>
        {(status.connections ?? []).length === 0 ? <p className={note}>None read yet. Use Review accounts &amp; import.</p> : (
          <ul className="m-0 list-none p-0 text-sm">{status.connections!.map((c) => <li key={c.id}>{c.institution} · {statusLabel(c.status)}{c.sandbox ? " · sandbox" : ""}</li>)}</ul>)}
        {linked.length > 0 && (<>
          <h3 className="mt-2 text-sm font-semibold">Linked accounts</h3>
          <ul className="m-0 list-none p-0 text-sm">{linked.map((a) => <li key={a.id}>{a.institution} · {a.name}<small className="block text-xs text-muted-foreground">Last synced by Endute {ago(a.lastSyncedAt)} · read by Veloquid {ago(a.sync?.lastSuccessAt)}{a.sync?.balance?.asOf ? ` · balance as of ${ago(a.sync.balance.asOf)}${a.sync.balance.rounded ? " (rounded to pence)" : ""}` : ""}</small><button type="button" className={btn} disabled={busy} onClick={() => void act(async () => { await enduteCommand(userId, "items", { action: "unlink", endAccountId: a.id }); reload(); return "Unlinked. Saved history is kept and the account can now be edited or removed."; })}>Unlink {a.name}</button></li>)}</ul>
        </>)}
        {renewals.map((a) => <p key={a.id} className="mt-1 text-sm">{renewalText(a.consentRenewalDue)} · {a.institution}</p>)}
        <a href={ENDUTE_PORTAL} target="_blank" rel="noopener noreferrer" className={`mt-1 inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-primary ${focus}`}>Open Endute to link or renew a bank<ExternalLink className="h-4 w-4" aria-hidden /></a>
        <h3 className="mt-2 text-sm font-semibold">Webhooks</h3>
        <p className={note}>{!w?.secretConfigured ? "No webhook secret on this server; Veloquid checks Endute every 2 hours instead." : `Last event ${w.lastEventAt ? ago(w.lastEventAt) + (w.lastEventType ? " · " + w.lastEventType : "") : "none yet"}${w.jobs.queued ? ` · ${w.jobs.queued} queued` : ""}${w.jobs.failed ? ` · ${w.jobs.failed} failed` : ""}`}</p>
        {w?.verifyCode && <p className="text-sm">Verification code to enter in Endute (valid for 1 hour): <strong className="tabular">{w.verifyCode.code}</strong></p>}
        <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 py-1">
          <span className="text-sm"><span className="font-medium">Automatic refresh</span><span className={`${note} block`}>Webhooks and a 2-hour check on the server, even when the app is closed. Pauses on problems.</span></span>
          <input type="checkbox" role="switch" checked={status.settings?.autoRefresh === true} disabled={busy} onChange={(e) => void act(async () => { await enduteCommand(userId, "settings", { autoRefresh: e.target.checked }); })} className="h-5 w-5 shrink-0" />
        </label>
      </>)}
      <div aria-live="polite">{msg && <p role="status" className="text-sm">{msg}</p>}</div>
      {status?.configured && status.ready && (
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className={btn} disabled={busy} onClick={() => onNavigate("#endute")}>Review accounts &amp; import<ChevronRight className="ml-1 inline h-4 w-4" aria-hidden /></button>
          {linked.length > 0 && status.phase !== "disconnected" && <button type="button" className={btn} disabled={busy} onClick={() => void act(async () => { const r = await enduteCommand<{ skipped?: string; imported?: number }>(userId, "refresh"); reload(); return r.skipped ? "Nothing to read right now." : `Read from Endute. ${r.imported ?? 0} new transaction(s).`; })}>Sync now</button>}
          {linked.length > 0 && status.phase !== "disconnected" && <button type="button" className={btn} disabled={busy} onClick={() => setConfirmDisconnect(true)}>Disconnect</button>}
          {status.phase === "disconnected" && <button type="button" className={btn} disabled={busy} onClick={() => void act(async () => { await enduteCommand(userId, "settings", { resume: true }); return "Reading from Endute again."; })}>Reconnect</button>}
        </div>
      )}
      {linked.length > 0 && <p className={note}>{SYNC_NOW_NOTE}</p>}
      {confirmDisconnect && (<div role="alertdialog" aria-label="Disconnect Endute" className="mt-2 rounded-xl border border-border p-3 text-sm"><p>{DISCONNECT_NOTE}</p>
        <div className="mt-2 flex gap-2"><button type="button" className={btn} onClick={() => setConfirmDisconnect(false)}>Cancel</button>
          <button type="button" className={btn} disabled={busy} onClick={() => { setConfirmDisconnect(false); void act(async () => { await enduteCommand(userId, "disconnect"); return "Disconnected. History is kept."; }); }}>Disconnect and keep history</button></div></div>)}
    </Card>
  );
}
