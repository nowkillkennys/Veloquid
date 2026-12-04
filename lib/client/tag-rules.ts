import type { LedgerTx } from "../home/types";
import { eligible, normaliseMerchant } from "../spending/quick-tag";

export type RuleResult = { ok: true } | { ok: false; status: number; message: string };
export interface RuleInput { merchant: string; tagId: string; displayName: string }
const H = (userId: string) => ({ "X-Veloquid-Owner": userId });

/** Mirrors legacy saveRule: read the current rules/versions, update the existing rule for this merchant (or add one)
 * and apply it to matching uncategorised entries. The server merges into the stored rule list, so other rules stay. */
export async function saveMerchantRule(userId: string, input: RuleInput, keys: { current: { body: string; key: string } | null }): Promise<RuleResult> {
  try {
    const g = await fetch("/api/tag-rules?merchant=" + encodeURIComponent(input.merchant), { cache: "no-store", headers: H(userId) });
    if (g.status === 401) { location.replace("/login"); return { ok: false, status: 401, message: "Please sign in again" }; }
    if (!g.ok) return { ok: false, status: g.status, message: "Couldn't read your tagging rules. Try again" };
    const snap = await g.json();
    const existing = (snap.rules as { id: string; merchant: string }[]).find((r) => normaliseMerchant(r.merchant) === normaliseMerchant(input.merchant));
    const body = JSON.stringify({ action: "save", id: existing?.id ?? null, version: snap.version, ledgerVersion: snap.ledgerVersion, merchant: input.merchant, tagId: input.tagId, enabled: true, displayName: input.displayName, applyExisting: true });
    // The server fingerprints the whole body, so a retry may only reuse its key while the body is identical.
    const key = keys.current?.body === body ? keys.current.key : crypto.randomUUID();
    keys.current = { body, key };
    const r = await fetch("/api/tag-rules", { method: "POST", headers: { "Content-Type": "application/json", ...H(userId), "Idempotency-Key": key }, body });
    if (r.ok) { keys.current = null; return { ok: true }; }
    if (r.status === 401) { location.replace("/login"); return { ok: false, status: 401, message: "Please sign in again" }; }
    if (r.status === 400 || r.status === 404 || r.status === 409 || r.status === 413) keys.current = null;
    if (r.status === 409) return { ok: false, status: 409, message: "Tags or transactions changed elsewhere — reloaded the latest. Try again" };
    let message = "Couldn't save the rule. Try again";
    if (r.status === 400 || r.status === 404) { try { const j = await r.json(); if (typeof j.error === "string") message = j.error; } catch {} }
    return { ok: false, status: r.status, message };
  } catch {
    return { ok: false, status: 0, message: "Couldn't reach the server. Try again" };
  }
}

/** Fresh ledger version plus which of `ids` are still uncategorised (after a rule was applied). */
export async function stillUncategorised(userId: string, ids: string[]): Promise<{ ok: true; version: number; ids: string[] } | { ok: false; message: string }> {
  try {
    const r = await fetch("/api/ledger", { cache: "no-store", headers: H(userId) });
    if (r.status === 401) { location.replace("/login"); return { ok: false, message: "Please sign in again" }; }
    if (!r.ok) return { ok: false, message: "Couldn't refresh your transactions" };
    const j = await r.json();
    const set = new Set(ids);
    const left = (j.transactions as LedgerTx[]).filter((t) => set.has(t.id) && eligible(t)).map((t) => t.id);
    return Number.isSafeInteger(j.version) ? { ok: true, version: j.version, ids: left } : { ok: false, message: "Couldn't refresh your transactions" };
  } catch {
    return { ok: false, message: "Couldn't reach the server. Try again" };
  }
}

/** Saves the report period preference: read-modify-write of the stored preferences so nothing else changes. */
export async function saveReportGrouping(userId: string, reportGrouping: string): Promise<RuleResult> {
  try {
    const g = await fetch("/api/preferences", { cache: "no-store", headers: H(userId) });
    if (g.status === 401) { location.replace("/login"); return { ok: false, status: 401, message: "Please sign in again" }; }
    if (!g.ok) return { ok: false, status: g.status, message: "Couldn't save the period" };
    const cur = await g.json();
    const r = await fetch("/api/preferences", { method: "POST", headers: { "Content-Type": "application/json", ...H(userId), "Idempotency-Key": crypto.randomUUID() }, body: JSON.stringify({ version: cur.version, data: { ...cur.data, reportGrouping } }) });
    if (r.ok) return { ok: true };
    if (r.status === 401) { location.replace("/login"); return { ok: false, status: 401, message: "Please sign in again" }; }
    if (r.status === 409) return { ok: false, status: 409, message: "Your settings changed elsewhere — reloaded, try again" };
    return { ok: false, status: r.status, message: "Couldn't save the period" };
  } catch {
    return { ok: false, status: 0, message: "Couldn't reach the server" };
  }
}

/** Saves the payday setting: read-modify-write of the stored preferences so nothing else changes. */
export async function savePayday(userId: string, payday: import("../bills/payday").Payday, keys: { current: { body: string; key: string } | null }): Promise<RuleResult> {
  try {
    const g = await fetch("/api/preferences", { cache: "no-store", headers: H(userId) });
    if (g.status === 401) { location.replace("/login"); return { ok: false, status: 401, message: "Please sign in again" }; }
    if (!g.ok) return { ok: false, status: g.status, message: "Couldn't save the payday" };
    const cur = await g.json();
    const body = JSON.stringify({ version: cur.version, data: { ...cur.data, payday } });
    const key = keys.current?.body === body ? keys.current.key : crypto.randomUUID();
    keys.current = { body, key };
    const r = await fetch("/api/preferences", { method: "POST", headers: { "Content-Type": "application/json", ...H(userId), "Idempotency-Key": key }, body });
    if (r.ok) { keys.current = null; return { ok: true }; }
    if (r.status === 401) { location.replace("/login"); return { ok: false, status: 401, message: "Please sign in again" }; }
    if (r.status === 400 || r.status === 409) keys.current = null;
    if (r.status === 409) return { ok: false, status: 409, message: "Your settings changed elsewhere — reloaded, try again" };
    let message = "Couldn't save the payday. Try again";
    if (r.status === 400) { try { const j = await r.json(); if (typeof j.error === "string") message = j.error; } catch {} }
    return { ok: false, status: r.status, message };
  } catch {
    return { ok: false, status: 0, message: "Couldn't reach the server. Try again" };
  }
}
