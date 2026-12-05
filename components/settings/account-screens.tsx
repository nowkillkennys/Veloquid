"use client";
import { useEffect, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { changePassword, signOut } from "@/lib/client/auth";
import { loadAiStatus } from "@/lib/client/ai-api";
import { readStatus } from "@/lib/client/monzo";
import { readEnduteStatus } from "@/lib/client/endute";
import { securityRows } from "@/lib/settings/security-status";
import { passwordProblem } from "@/lib/settings/model";
import { Frame, btn, field, lbl, primaryBtn } from "./frame";

export function MyAccountScreen({ userId, onNavigate }: { userId: string; onNavigate: (hash: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [remembered, setRemembered] = useState(false);
  const [confirmAll, setConfirmAll] = useState(false);
  const allBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => { // the server-stored flag decides; a failed lookup just hides the note
    fetch("/api/auth/session", { cache: "no-store", headers: { "X-Veloquid-Background": "true" } })
      .then((r) => (r.ok ? r.json() : null)).then((j) => setRemembered(j?.user?.remember === true)).catch(() => {});
  }, []);
  async function out(all = false) {
    if (busy) return;
    setBusy(true); setError("");
    const res = await signOut(userId, all);
    if (!res.ok) { setError(res.message); setBusy(false); }
  }
  return (
    <Frame title="My account" back="#settings" backLabel="Settings" onNavigate={onNavigate}>
      <Card>
        <h2 className="mb-1 text-base font-semibold">Your Veloquid account</h2>
        <p className="text-sm text-muted-foreground">Your signed-in workspace uses expiring, revocable sessions. Bank credentials are not collected here.</p>
        {remembered && <p className="mt-1 text-sm text-muted-foreground">This device stays signed in for up to 30 days of inactivity (90 days at most). Sign out ends this device; Sign out all devices ends every session.</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => out()} disabled={busy} className={primaryBtn}>{busy ? "Signing out…" : "Sign out"}</button>
          <button type="button" ref={allBtn} onClick={() => { setError(""); setConfirmAll(true); }} disabled={busy} className={btn}>Sign out all devices</button>
          <button type="button" onClick={() => onNavigate("#profile")} className={btn}>Edit profile</button>
          <button type="button" onClick={() => onNavigate("#loginsettings")} className={btn}>Change password</button>
        </div>
        {error && !confirmAll && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
      </Card>
      <Dialog open={confirmAll} onOpenChange={(o) => { if (!busy) setConfirmAll(o); }}>
        <DialogContent onCloseAutoFocus={(e) => { e.preventDefault(); allBtn.current?.focus(); }}>
          <DialogHeader><DialogTitle>Sign out everywhere?</DialogTitle><DialogDescription>Sign out of Veloquid on every device, including this one? This also turns off push notifications on every device.</DialogDescription></DialogHeader>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <DialogFooter>
            <button type="button" disabled={busy} onClick={() => setConfirmAll(false)} className={`${btn} flex-1`}>Cancel</button>
            <button type="button" disabled={busy} onClick={() => out(true)} className={`${primaryBtn} flex-1`}>{busy ? "Signing out…" : "Sign out all devices"}</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Frame>
  );
}

export function LoginScreen({ userId, onNavigate }: { userId: string; onNavigate: (hash: string) => void }) {
  const form = useRef<HTMLFormElement>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Passwords are read from the uncontrolled fields only at submit; nothing is kept in state, storage or the URL.
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const f = new FormData(e.currentTarget);
    const current = String(f.get("current") ?? ""), next = String(f.get("next") ?? ""), confirm = String(f.get("confirm") ?? "");
    const problem = passwordProblem(current, next, confirm);
    if (problem) { setError(problem); return; }
    setError(""); setBusy(true);
    const res = await changePassword(userId, current, next);
    form.current?.reset();
    setBusy(false);
    if (res.ok) { location.replace("/login"); return; }
    setError(res.message);
  }
  return (
    <Frame title="Login" back="#settings" backLabel="Settings" onNavigate={onNavigate}>
      <Card>
        <form ref={form} onSubmit={submit} noValidate autoComplete="off" className="flex flex-col gap-3">
          <h2 className="text-base font-semibold">Change password</h2>
          <div><label htmlFor="pw-current" className={lbl}>Current password</label>
            <input id="pw-current" name="current" type="password" autoComplete="current-password" maxLength={1024} required className={field} /></div>
          <div><label htmlFor="pw-next" className={lbl}>New password</label>
            <input id="pw-next" name="next" type="password" autoComplete="new-password" minLength={12} maxLength={128} required className={field} /></div>
          <div><label htmlFor="pw-confirm" className={lbl}>Confirm new password</label>
            <input id="pw-confirm" name="confirm" type="password" autoComplete="new-password" minLength={12} maxLength={128} required className={field} /></div>
          <p className="text-xs text-muted-foreground">Use 12–128 characters. Changing the password signs out every session, including this one, and turns off push notifications on every device. Recovery by email is not configured.</p>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <button type="submit" disabled={busy} className={primaryBtn}>{busy ? "Changing…" : "Change password and sign out"}</button>
        </form>
      </Card>
    </Frame>
  );
}

export function SecurityScreen({ userId, onNavigate }: { userId: string; onNavigate: (hash: string) => void }) {
  const [rows, setRows] = useState<[string, string][]>(() => securityRows(null, null));
  useEffect(() => {
    const ctl = new AbortController();
    void Promise.all([loadAiStatus(userId, ctl.signal).catch(() => null), readStatus(userId, true).catch(() => null), readEnduteStatus(userId, true).catch(() => null)])
      .then(([ai, monzo, endute]) => { if (!ctl.signal.aborted) setRows(securityRows(ai, monzo, endute)); });
    return () => ctl.abort();
  }, [userId]);
  return (
    <Frame title="Connection and security status" back="#settings" backLabel="Settings" onNavigate={onNavigate}>
      <Card>
        <p className="mb-3 text-sm text-muted-foreground">Your workspace uses local sign-in, encrypted stored records and owner checks.</p>
        <dl className="m-0 flex flex-col">{rows.map(([k, v]) => (
          <div key={k} className="flex min-h-[44px] items-center justify-between gap-3 border-b border-border last:border-0"><dt className="text-sm">{k}</dt><dd className="m-0 text-right text-sm text-muted-foreground">{v}</dd></div>
        ))}</dl>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => onNavigate("#loginsettings")} className={primaryBtn}>Change password</button>
          <button type="button" onClick={() => onNavigate("#statementplaceholder")} className={btn}>Import a statement</button>
        </div>
      </Card>
    </Frame>
  );
}
