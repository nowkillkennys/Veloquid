"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Card, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Failed, Frame, btn, field, focus, lbl, primaryBtn } from "@/components/settings/frame";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";
import {
  CATEGORISE_CONFIRM, CATEGORISE_RESULT, DISCONNECT_CONFIRM, REVOCATION_CONFIRM, INSTANT_CONFIRM, INSTANT_RESULT, SYNC_RESULT, ago, automaticDefault, buildCombinedBody, buildConfirmBody, cash, choiceState, consumeReturnMarker, guideStep,
  initialExclusions, matchOptions, monzoAuthorisationUrl, phaseLabel, pickConnection, reauthorise, syncErrorText, withConnection,
  type Bundle, type Discovery, type MonzoConnection, type MonzoStatusFull,
} from "@/lib/monzo/model";
import { presetMonzoManual } from "@/components/accounts/add-account-screen";
import { checkSession, isSignedOut, postMonzo, readStatus, resolveStored, saveMonzo, storedPendingKey, type Pending } from "@/lib/client/monzo";

interface Props { userId: string; data?: WorkspaceData; state: "loading" | "ready" | "error"; error?: string; stale?: boolean; reload: () => void; onNavigate: (hash: string) => void }
type Legacy = { veloquidMonzoUi?: { busy: boolean; review: boolean }; veloquidMonzoRefreshStatus?: () => Promise<void>; veloquidLedgerRefresh?: () => Promise<unknown>; veloquidPreferencesRefresh?: () => Promise<unknown> };
const note = "text-xs text-muted-foreground";
const check = "flex min-h-[44px] items-start gap-2 text-sm cursor-pointer";
type Ask = { title: string; body: string; label: string; run: () => Promise<void> } | null;

export function MonzoScreen({ userId, reload, onNavigate }: Props) {
  const [status, setStatus] = useState<MonzoStatusFull | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [discovery, setDiscovery] = useState<Discovery | null>(null);
  const [bundle, setBundle] = useState<Bundle | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [returned, setReturned] = useState(false);
  const [hasPending, setHasPending] = useState(false);
  const [ask, setAsk] = useState<Ask>(null);
  // Review-form state (reset whenever a new discovery / bundle arrives)
  const [days, setDays] = useState("30");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [names, setNames] = useState<Record<string, string>>({});
  const [targets, setTargets] = useState<Record<string, string>>({});
  const [rows, setRows] = useState<Set<string>>(new Set());
  const [exclude, setExclude] = useState<Record<string, boolean>>({});
  const [automatic, setAutomatic] = useState(true);
  const [categorise, setCategorise] = useState(false);
  const [reviewed, setReviewed] = useState(false);

  const mounted = useRef(true);
  const pending = useRef<Pending | null>(null);
  const busyRef = useRef(false);
  const tries = useRef(0);
  const staged = useRef(false);
  const latest = useRef({ status, discovery, bundle, selectedId, days, picked, names, targets });
  latest.current = { status, discovery, bundle, selectedId, days, picked, names, targets };
  const c = pickConnection(status, selectedId);

  const legacy = () => window as unknown as Legacy;
  // The legacy background scheduler must not refresh while a review or a command is open.
  useEffect(() => { legacy().veloquidMonzoUi = { busy, review: Boolean(discovery || bundle || ask) }; }, [busy, discovery, bundle, ask]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; legacy().veloquidMonzoUi = undefined; }; }, []);
  const syncLegacyStatus = () => { void legacy().veloquidMonzoRefreshStatus?.().catch(() => { /* scheduler keeps its own copy */ }); };
  const refreshStatus = useCallback(async () => { const s = await readStatus(userId); if (mounted.current) setStatus(s); return s; }, [userId]);

  /** One command at a time: re-checks the sign-in first and drops results that arrive after leaving the screen. */
  const task = useCallback(async (work: (valid: () => boolean) => Promise<void>) => {
    if (busyRef.current) return;
    const valid = () => mounted.current;
    busyRef.current = true; setBusy(true); setErr(""); setMsg("");
    try { await checkSession(userId); if (!valid()) return; await work(valid); }
    catch (e) {
      if (isSignedOut(e) || !valid()) return;
      setErr(e instanceof Error && e.message ? e.message : "Monzo request failed. Reload and try again.");
      try { await refreshStatus(); } catch { /* the message above stands */ }
      if ((e as { status?: number }).status === 409) { setDiscovery(null); setBundle(null); }
    } finally { busyRef.current = false; if (valid()) { setBusy(false); setHasPending(Boolean(pending.current)); } }
  }, [userId, refreshStatus]);
  const update = (value: MonzoConnection) => { setStatus((s) => withConnection(s, value)); setSelectedId(value.id); };
  const legacyRefresh = async () => { reload(); try { await legacy().veloquidLedgerRefresh?.(); } catch { /* legacy bridge shows its own error */ } };

  // Mount: status, one-time Monzo return completion, and an interrupted earlier save.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const marker = consumeReturnMarker(location.search), isReturn = marker.isReturn;
    if (isReturn) { history.replaceState(history.state, "", location.pathname + marker.search + location.hash); setReturned(true); }
    void task(async (valid) => {
      const s = await refreshStatus(); if (!valid()) return;
      setLoaded(true);
      if (isReturn && s.ready) { const result = await postMonzo<MonzoConnection>(userId, "complete", {}); if (!valid()) return; setReturned(false); update(result); syncLegacyStatus(); }
      const key = storedPendingKey(userId);
      if (key) { const committed = await resolveStored(userId, key); if (!valid()) return; setMsg(committed ? "The previous save was confirmed. Discover to review current state." : "No completed receipt found. Discover and review current state before saving again."); }
    }).finally(() => setLoaded(true));
  }, [task, refreshStatus, userId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // Live status from the background scheduler; never replaces what the user is reviewing or a running command.
    const onStatus = (e: Event) => { const v = (e as CustomEvent<MonzoStatusFull | null>).detail; if (v && Array.isArray(v.connections) && !busyRef.current && !latest.current.discovery && !latest.current.bundle) setStatus(v); };
    addEventListener("veloquid:monzo-status", onStatus);
    return () => removeEventListener("veloquid:monzo-status", onStatus);
  }, []);
  useEffect(() => {
    const onErr = (e: Event) => { const m = (e as CustomEvent<string>).detail; if (m) setErr(m); };
    addEventListener("veloquid:monzo-background-error", onErr);
    return () => removeEventListener("veloquid:monzo-background-error", onErr);
  }, []);

  const startDiscovery = (d: Discovery) => {
    setDiscovery(d); setBundle(null); update(d.connection); staged.current = false;
    setPicked(new Set(d.choices.filter((ch) => !choiceState(d, ch).disabled).map((ch) => ch.choiceId)));
    setNames(Object.fromEntries(d.choices.map((ch) => [ch.choiceId, choiceState(d, ch).linked?.name || ch.name])));
    setTargets(Object.fromEntries(d.choices.map((ch) => [ch.choiceId, choiceState(d, ch).linked?.id ?? ""])));
  };
  const showBundle = (b: Bundle) => {
    setBundle(b); update(b.connection);
    setRows(new Set(b.rows.filter((r) => r.status === "booked").map((r) => r.rowId))); setExclude(initialExclusions(b));
    setAutomatic(automaticDefault(b.connection)); setCategorise(false); setReviewed(false);
  };
  const clearReview = () => { setDiscovery(null); setBundle(null); };

  const act = {
    status: () => task(async () => { await refreshStatus(); }),
    start: () => task(async (valid) => { const r = await postMonzo<{ authorizationUrl: string }>(userId, "start", {}); if (valid()) location.assign(monzoAuthorisationUrl(r.authorizationUrl)); }),
    complete: () => task(async (valid) => { const r = await postMonzo<MonzoConnection>(userId, "complete", {}); if (valid()) { setReturned(false); update(r); syncLegacyStatus(); } }),
    approval: () => task(async (valid) => { const k = pickConnection(latest.current.status, latest.current.selectedId); if (!k) throw new Error("Choose a Monzo connection first"); const r = await postMonzo<MonzoConnection>(userId, "approval", { id: k.id, version: k.version }); if (valid()) { update(r); clearReview(); syncLegacyStatus(); } }),
    disconnect: () => task(async (valid) => {
      if (!c) throw new Error("Choose a Monzo connection first");
      // The background scheduler may have moved the version on since this screen last read it.
      const fresh = await readStatus(userId, true); if (!valid()) return; setStatus(fresh);
      const k = fresh.connections.find((x) => x.id === c.id); if (!k) throw new Error("Choose a Monzo connection first");
      const r = await postMonzo<MonzoConnection>(userId, "disconnect", { id: k.id, version: k.version }); if (valid()) { update(r); clearReview(); syncLegacyStatus(); reload(); } }),
    discover: () => task(async (valid) => { const k = pickConnection(latest.current.status, latest.current.selectedId); if (!k) throw new Error("Choose a Monzo connection first"); const r = await postMonzo<Discovery>(userId, "discover", { id: k.id, version: k.version }); if (valid()) startDiscovery(r); }),
    sync: () => task(async (valid) => { if (!c) throw new Error("Choose a Monzo connection first"); const r = await postMonzo<{ connection?: MonzoConnection; needsReview?: boolean; skipped?: boolean }>(userId, "refresh", { id: c.id, automatic: false }); if (!valid()) return; if (r.connection) update(r.connection); await refreshStatus(); syncLegacyStatus(); await legacyRefresh(); setMsg(SYNC_RESULT(r)); clearReview(); }),
    categorise: () => task(async (valid) => { if (!c) throw new Error("Choose a Monzo connection first"); const r = await postMonzo<{ connection?: MonzoConnection; needsReview?: boolean; skipped?: boolean; categorised?: number; named?: number }>(userId, "refresh", { id: c.id, automatic: false, categoriseExisting: true }); if (!valid()) return; if (r.connection) update(r.connection); await refreshStatus(); syncLegacyStatus(); await legacyRefresh(); try { await legacy().veloquidPreferencesRefresh?.(); } catch { /* legacy bridge shows its own error */ } setMsg(CATEGORISE_RESULT(r)); clearReview(); }),
    instant: () => task(async (valid) => { if (!c) throw new Error("Choose a Monzo connection first"); const r = await postMonzo<{ accounts: number; added: number }>(userId, "notifications", { id: c.id }); if (valid()) setMsg(INSTANT_RESULT(r)); }),
    toggleAuto: () => task(async (valid) => { if (!c?.sync) throw new Error("Choose a Monzo connection first"); const r = await postMonzo<MonzoConnection>(userId, "auto-refresh", { id: c.id, enabled: !c.sync.enabled }); if (valid()) { update(r); syncLegacyStatus(); } }),
    stage: (override?: { picked: Set<string> }) => task(async (valid) => {
      const k = pickConnection(latest.current.status, latest.current.selectedId), L = latest.current;
      if (!k || !L.discovery) return;
      const body = buildCombinedBody(k, L.discovery, { days: Number(L.days), picked: [...(override?.picked ?? L.picked)], name: L.names, target: L.targets });
      const r = await postMonzo<Bundle>(userId, "combined", body); if (valid()) showBundle(r);
    }),
    confirm: () => task(async (valid) => {
      if (!bundle) return;
      const body = buildConfirmBody(bundle, { rows: [...rows], exclude, automatic, categorise, reviewed }); if (!body) return;
      const r = await saveMonzo<{ connection: MonzoConnection }>(userId, pending, "confirm", body); if (!valid()) return;
      update(r.connection); clearReview(); await legacyRefresh(); syncLegacyStatus();
      setMsg("Accounts, available balances and booked transactions saved together.");
    }),
    retry: () => task(async (valid) => {
      const p = pending.current; if (!p) throw new Error("No pending draft. Reload to review saved state.");
      const r = await saveMonzo<{ connection: MonzoConnection }>(userId, pending, p.action, p.body); if (!valid()) return;
      update(r.connection); clearReview(); await legacyRefresh(); syncLegacyStatus(); setMsg("Save confirmed. Discover accounts again to continue.");
    }),
  };

  // Guided connect: while waiting for in-app approval check automatically (up to ~3 minutes); once approved with no
  // import yet load account choices and stage the preview. Saving still needs the user's single confirmation.
  const actRef = useRef(act);
  actRef.current = act;
  useEffect(() => {
    const timer = setInterval(() => {
      const act = actRef.current;
      if (busyRef.current || document.visibilityState !== "visible") return;
      const L = latest.current, step = guideStep({ c: pickConnection(L.status, L.selectedId), tries: tries.current, discovered: Boolean(L.discovery), bundled: Boolean(L.bundle), autoStaged: staged.current });
      if (step === "approval") { tries.current++; void act.approval(); }
      else if (step === "discover") { tries.current++; void act.discover(); }
      else if (step === "stage") { staged.current = true; void act.stage(); }
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  const confirmAsk = (a: NonNullable<Ask>) => setAsk(a);
  const connected = c?.phase === "connected";
  const configured = Boolean(status?.ready);
  const button = (label: string, run: () => void, primary = false, extra = "") => <button type="button" disabled={busy} onClick={run} className={`${primary ? primaryBtn : btn} ${extra}`}>{label}</button>;
  const line = (label: string, value: string) => <div className="flex justify-between gap-3 py-1 text-sm"><span className="text-muted-foreground">{label}</span><strong className="text-right font-semibold">{value}</strong></div>;

  if (!loaded && !status) return <Frame title="Connect Monzo directly" back="#bankstart" backLabel="Add account" onNavigate={onNavigate}><p role="status" className={note}>Loading…</p>{err && <Failed message={err} retry={() => act.status()} />}</Frame>;
  return (
    <Frame title={connected ? "Monzo" : "Connect Monzo directly"} back="#bankstart" backLabel="Back to Add account" onNavigate={onNavigate}>
      <p className="text-sm text-muted-foreground">Read-only access for your own Monzo account. Your password stays with Monzo. If automatic AI is on (Settings, Insights &amp; AI), a summary of your saved data, including imported Monzo transactions, may be sent to Google Gemini.</p>
      <div aria-live="polite">{(msg || busy) && <p role="status" className="text-sm">{msg || "Working…"}</p>}{err && <p role="alert" className="text-sm text-danger">{err}</p>}</div>

      <Card aria-label="Monzo connection">
        <CardTitle>Connection</CardTitle>
        {!configured ? (<>
          {line("Connection status", "Not configured")}
          <p className="mb-2 text-sm text-muted-foreground">Private server setup is required before authorisation. The callback must match your confidential Monzo developer client.</p>
          {button("Check setup", () => void act.status())}
        </>) : (<div className="flex flex-col gap-2">
          {(status?.connections.length ?? 0) > 1 && (<div><label htmlFor="monzo-connection-pick" className={lbl}>Connection</label>
            <select id="monzo-connection-pick" className={field} value={c?.id ?? ""} onChange={(e) => { setSelectedId(e.target.value); clearReview(); }}>
              {status!.connections.map((row) => <option key={row.id} value={row.id}>{phaseLabel(row.phase)} · {row.updatedAt.slice(0, 10)}</option>)}
            </select></div>)}
          {line("Connection status", c ? phaseLabel(c.phase) : "Ready to authorise")}
          {returned && (<div className="flex flex-col gap-1">{button("Finish Monzo return", () => void act.complete(), true)}<p className={note}>This verifies the return against your original Veloquid sign-in. It does not import anything.</p></div>)}
          {reauthorise(c) && button("Authorise with Monzo", () => void act.start(), true)}
          {c?.phase === "awaiting_approval" && (<div className="flex flex-col gap-1"><p className="text-sm">Approve access in the Monzo app, then return here.</p>{button("Check app approval", () => void act.approval(), true)}</div>)}
          {connected && c.sync && (<>
            {line("Last sync", `${ago(c.sync.lastSuccessAt)} · auto-sync ${c.sync.enabled ? "on" : "off"}`)}
            {c.sync.error && <p role="alert" className="text-sm text-danger">Attention required: {syncErrorText(c.sync.error)}</p>}
            {c.sync.error === "permission" && button("Authorise with Monzo", () => void act.start(), true)}
            {button("Sync now", () => void act.sync(), true)}
            <details className="rounded-xl border border-border p-3">
              <summary className={`min-h-[44px] cursor-pointer py-3 text-sm font-semibold ${focus}`}>More options</summary>
              <div className="flex flex-col items-stretch gap-2 pt-2">
                {button("Review accounts & import", () => void act.discover())}
                {button("Categorise and name existing entries", () => confirmAsk({ title: "Categorise and name existing entries?", body: CATEGORISE_CONFIRM, label: "Refresh and categorise", run: act.categorise }))}
                {button(c.sync.enabled ? "Turn auto-sync off" : "Turn auto-sync on", () => void act.toggleAuto())}
                {button("Turn on instant updates", () => confirmAsk({ title: "Turn on instant updates?", body: INSTANT_CONFIRM, label: "Turn on", run: act.instant }))}
                {button("Disconnect Monzo", () => confirmAsk({ title: "Disconnect Monzo?", body: DISCONNECT_CONFIRM, label: "Disconnect", run: act.disconnect }))}
                <p className={note}>Auto-sync runs about every 15 minutes while Veloquid is open and signed in. Nothing is sent to AI.</p>
              </div>
            </details>
          </>)}
          {connected && !c.sync && (<div className="flex flex-col gap-1">{button("Finish account import", () => void act.discover(), true)}<p className={note}>Review accounts, available balances and recent transactions together, then confirm once.</p></div>)}
          {c && c.phase !== "disconnected" && !(connected && c.sync) && button(c.phase === "revocation_uncertain" ? "Retry Monzo revocation" : "Disconnect Monzo", () => confirmAsk({ title: c.phase === "revocation_uncertain" ? "Retry Monzo revocation?" : "Disconnect Monzo?", body: c.phase === "revocation_uncertain" ? REVOCATION_CONFIRM : DISCONNECT_CONFIRM, label: c.phase === "revocation_uncertain" ? "Retry revocation" : "Disconnect", run: act.disconnect }))}
          {c?.phase === "revocation_uncertain" && <p className="text-sm">Local reads and imports are stopped. Monzo revocation is unconfirmed; remove Veloquid’s access in Monzo if needed.</p>}
        </div>)}
      </Card>

      {discovery && c?.id === discovery.connection.id && connected && !bundle && (
        <Card aria-label="Choose accounts and pots">
          <CardTitle>Choose accounts and pots</CardTitle>
          <form onSubmit={(e) => { e.preventDefault(); void act.stage(); }} className="flex flex-col gap-3">
            {discovery.choices.map((choice) => {
              const { linked, parent, disabled } = choiceState(discovery, choice), id = choice.choiceId;
              return (
                <fieldset key={id} className={`rounded-xl border border-border p-3 ${parent ? "ml-4" : ""}`}>
                  <legend className="px-1 text-sm font-semibold">{choice.name}{parent ? ` · Pot of ${parent.name}` : ""}</legend>
                  <p className={note}>{cash(choice.availableMinor)} · Available {disabled ? "· Unavailable / requires review" : ""}</p>
                  {!disabled && (<div className="flex flex-col gap-2">
                    <label className={check}><input type="checkbox" className="mt-1 h-4 w-4" checked={picked.has(id)} onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(id); else n.delete(id); return n; })} />Include this account</label>
                    <div><label htmlFor={`mz-name-${id}`} className={lbl}>Name</label><input id={`mz-name-${id}`} className={field} maxLength={80} value={names[id] ?? ""} readOnly={Boolean(linked)} onChange={(e) => setNames((n) => ({ ...n, [id]: e.target.value }))} /></div>
                    <div><label htmlFor={`mz-target-${id}`} className={lbl}>Save to</label>
                      <select id={`mz-target-${id}`} className={field} value={targets[id] ?? ""} onChange={(e) => setTargets((t) => ({ ...t, [id]: e.target.value }))}>
                        {linked ? <option value={linked.id}>Linked: {linked.name}</option> : (<><option value="">Create new account with retrieved balance</option>{matchOptions(discovery, choice).map((a) => <option key={a.id} value={a.id}>Match {a.name} (existing account)</option>)}</>)}
                      </select></div>
                  </div>)}
                </fieldset>);
            })}
            <div><label htmlFor="mz-days" className={lbl}>Recent transactions</label>
              <select id="mz-days" className={field} value={days} onChange={(e) => setDays(e.target.value)}><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="7">Last 7 days</option></select></div>
            <button type="submit" disabled={busy} className={primaryBtn}>Review accounts, balances and transactions</button>
          </form>
        </Card>)}

      {bundle && c?.id === bundle.connection.id && connected && (
        <Card aria-label="Confirm combined import">
          <CardTitle>Confirm combined import</CardTitle>
          <p className="mb-2 text-sm text-muted-foreground">One confirmation saves these account links, available balances and selected booked transactions. Main balances exclude pots. Pending transactions do not post twice.</p>
          <form onSubmit={(e) => { e.preventDefault(); void act.confirm(); }} className="flex flex-col gap-3">
            <div>{bundle.accounts.map((a, i) => (<div key={a.choiceId ?? i} className="py-1"><div className="flex justify-between gap-3 text-sm"><span>{a.name}{a.parentChoiceId ? " · Pot" : ""}{a.newAccount ? " · New account" : ""}</span><strong className="tabular">{cash(a.availableMinor)}</strong></div><p className={note}>Available · {a.observedAt}</p></div>))}</div>
            <div><h3 className="text-sm font-semibold">Recent history · {bundle.days} days</h3><p className={note}>Review internal movements and their spending-report exclusions. Existing classifications are preserved.</p></div>
            {bundle.rows.map((r) => (
              <fieldset key={r.rowId} className="rounded-xl border border-border p-3">
                <legend className="px-1 text-sm font-semibold">{r.date} · {r.description}</legend>
                <p className={note}>{cash(r.amountMinor)} · {r.status}{r.needsClassification ? " · Check movement classification" : ""}</p>
                {r.status === "booked" && (<>
                  <label className={check}><input type="checkbox" className="mt-1 h-4 w-4" checked={rows.has(r.rowId)} onChange={(e) => setRows((p) => { const n = new Set(p); if (e.target.checked) n.add(r.rowId); else n.delete(r.rowId); return n; })} />Include entry</label>
                  <label className={check}><input type="checkbox" className="mt-1 h-4 w-4" checked={Boolean(exclude[r.rowId])} onChange={(e) => setExclude((x) => ({ ...x, [r.rowId]: e.target.checked }))} />Exclude from spending reports (for example internal pot movement)</label>
                </>)}
              </fieldset>))}
            <label className={check}><input type="checkbox" className="mt-1 h-4 w-4" checked={automatic} onChange={(e) => setAutomatic(e.target.checked)} />Keep these linked accounts updated every 15 minutes while Veloquid is open and visible. Conflicts will ask for review.</label>
            <label className={check}><input type="checkbox" className="mt-1 h-4 w-4" checked={categorise} onChange={(e) => setCategorise(e.target.checked)} />Also use Monzo categories for saved entries that are still Uncategorised (manual and rule tags are kept)</label>
            <label className={check}><input type="checkbox" className="mt-1 h-4 w-4" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} required />I reviewed these balances and transactions and understand existing demo data may share the reports.</label>
            <button type="submit" disabled={busy || !reviewed} className={primaryBtn}>Confirm and import everything</button>
          </form>
          <div className="pt-2">{button("Back to account selection", () => setBundle(null))}</div>
        </Card>)}

      {hasPending && button("Retry pending save", () => void act.retry(), true)}
      {!(connected && c?.sync) && (<div className="flex flex-col items-start gap-1"><button type="button" onClick={() => { presetMonzoManual(); onNavigate("#bankstart"); }} className={`${btn}`}>Add Monzo manually for now</button><p className={note}>Add a Monzo current account or pot yourself on the Add account screen. Do not include pots again in the current-account balance.</p></div>)}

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
