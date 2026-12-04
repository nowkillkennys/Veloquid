// Automatic Monzo refresh: the React-owned replacement for the legacy ui/monzo-scheduler.js, behaviour-identical.
// Runs about every 60 s (and on focus / visibility) only while the app is visible and signed in; background requests
// carry X-Veloquid-Background so they never extend the idle session; review conflicts and permission problems pause
// it; nothing runs while a React review or command is open. It stores nothing.
import { request as defaultRequest, type Requester } from "@/lib/client/request";
import type { MonzoConnection, MonzoStatusFull } from "./model";

export const REFRESH_INTERVAL_MS = 60_000;
export const PAUSING_ERRORS = ["review_required", "permission"];

export interface SchedulerEnv {
  visible: () => boolean;
  /** An open dialog or a focused form field: leave the screen alone. */
  interacting: () => boolean;
  emit: (type: string, detail?: unknown) => void;
  now: () => number;
}
export interface UiGuard { busy: boolean; review: boolean }
type Win = {
  setInterval?: (f: () => void, ms: number) => unknown;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  clearInterval?: (id: any) => void; addEventListener: (k: string, f: () => void) => void; removeEventListener?: (k: string, f: () => void) => void };
type Doc = { addEventListener: (k: string, f: () => void) => void; removeEventListener?: (k: string, f: () => void) => void };

export function browserEnv(): SchedulerEnv {
  return {
    visible: () => document.visibilityState === "visible",
    interacting: () => Boolean(document.querySelector('[role="dialog"][data-state="open"]') || document.activeElement?.closest?.("form")),
    emit: (type, detail) => { try { dispatchEvent(detail === undefined ? new Event(type) : new CustomEvent(type, { detail })); } catch { /* no listeners */ } },
    now: () => Date.now(),
  };
}

export function createMonzoScheduler(deps: { request?: (owner: string) => Requester; env?: SchedulerEnv } = {}) {
  const env = deps.env ?? browserEnv();
  const requester = (owner: string): Requester => deps.request ? deps.request(owner) : (path, options) => defaultRequest(owner, path, options);
  let owner = "", epoch = 0, status: MonzoStatusFull | null = null, ui: UiGuard | null = null, autoRunning = false;
  const publish = () => env.emit("veloquid:monzo-status", status);
  const uiBusy = () => Boolean(ui?.busy || ui?.review);
  const withConnection = (value: MonzoConnection) => {
    status ??= { ready: true, configured: true, connections: [] };
    status.connections = status.connections.filter((c) => c.id !== value.id).concat(value);
  };

  /** Foreground read (the screen's own changes call this); stale results for another owner/epoch are dropped. */
  async function refreshStatus() {
    const expected = owner, generation = epoch;
    if (!expected) return;
    const value = await requester(expected)<MonzoStatusFull>("/api/monzo/status");
    if (owner === expected && epoch === generation) { status = value; publish(); }
  }
  async function automaticRefresh() {
    if (autoRunning || uiBusy() || !owner || !env.visible() || env.interacting() || !status?.ready) return;
    const due = status.connections.find((c) => c.phase === "connected" && c.sync?.enabled && !PAUSING_ERRORS.includes(c.sync.error ?? "") && c.sync.nextAttemptAt && Date.parse(c.sync.nextAttemptAt) <= env.now());
    if (!due) return;
    const expected = owner, generation = epoch, call = requester(expected);
    const current = () => owner === expected && epoch === generation;
    autoRunning = true;
    try {
      const result = await call<{ connection?: MonzoConnection; updated?: boolean }>("/api/monzo/refresh", { method: "POST", background: true, body: { id: due.id, automatic: true } });
      if (!current()) return;
      if (result.connection) withConnection(result.connection);
      const value = await call<MonzoStatusFull>("/api/monzo/status", { background: true });
      if (!current()) return;
      status = value; publish();
      // React screens re-read their own data (background read, no idle-session touch).
      if (result.updated) env.emit("veloquid:data-changed");
    } catch (e) {
      if (current()) {
        try { const value = await call<MonzoStatusFull>("/api/monzo/status", { background: true }); if (current()) { status = value; publish(); } } catch { /* keep the old copy */ }
        env.emit("veloquid:monzo-background-error", String((e as { message?: string } | null)?.message || ""));
      }
    } finally { autoRunning = false; }
  }
  return {
    getStatus: () => status,
    refreshStatus,
    automaticRefresh,
    setUi(value: UiGuard | null) { ui = value; },
    /** New signed-in session: reset, then read status once (only a status read; no provider, AI or save request). */
    async start(userId: string) { epoch++; owner = userId; status = null; try { await refreshStatus(); } catch { /* the screen reads its own status */ } },
    stop() { epoch++; owner = ""; status = null; ui = null; },
    /** 60 s timer plus focus / visibility triggers; pagehide resets like the legacy scheduler. Returns a detach function. */
    attach(win: Win, doc: Doc) {
      const run = () => { void automaticRefresh(); };
      const reset = () => { epoch++; owner = ""; status = null; };
      const timer = win.setInterval?.(run, REFRESH_INTERVAL_MS);
      win.addEventListener("focus", run); doc.addEventListener("visibilitychange", run); win.addEventListener("pagehide", reset);
      return () => { if (timer !== undefined) win.clearInterval?.(timer); win.removeEventListener?.("focus", run); doc.removeEventListener?.("visibilitychange", run); win.removeEventListener?.("pagehide", reset); };
    },
  };
}

/** The one scheduler per page; the shell mounts it, the Monzo screen reports its busy/review state to it. */
export const monzoScheduler = createMonzoScheduler();
export const setMonzoUiState = (value: UiGuard | null) => monzoScheduler.setUi(value);
export const refreshMonzoStatus = () => monzoScheduler.refreshStatus();
