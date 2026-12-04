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

export type RuleSnapshotResult = { ok: true; snapshot: import("../tags/model").RuleSnapshot & { rules: import("../tags/model").AutoRule[]; tags: import("../tags/model").Tag[]; starter: { merchant: string; tag: string }[]; matched: number } } | { ok: false; status: number; message: string };
/** Rules, custom tags, starter list and the preview count for `merchant`, with the versions a save must send. */
export async function readTagRules(userId: string, merchant: string, background = false): Promise<RuleSnapshotResult> {
  try {
    const r = await fetch("/api/tag-rules?merchant=" + encodeURIComponent(merchant), { cache: "no-store", headers: background ? { ...H(userId), "X-Veloquid-Background": "true" } : H(userId) });
    if (r.status === 401) { location.replace("/login"); return { ok: false, status: 401, message: "Please sign in again" }; }
    if (!r.ok) return { ok: false, status: r.status, message: "Couldn't load your tagging rules. Try again" };
    const j = await r.json();
    if (!Number.isSafeInteger(j.version) || !Number.isSafeInteger(j.ledgerVersion) || !Array.isArray(j.rules) || !Array.isArray(j.tags)) return { ok: false, status: r.status, message: "Couldn't load your tagging rules. Try again" };
    return { ok: true, snapshot: { ...j, starter: Array.isArray(j.starter) ? j.starter : [], matched: Number.isSafeInteger(j.matched) ? j.matched : 0 } };
  } catch {
    return { ok: false, status: 0, message: "Couldn't reach the server. Try again" };
  }
}

/** Posts one rules command (save, remove or starter). One idempotency key per attempt: reuse it for an identical
 * retry after a network/5xx failure (the first attempt may have committed); `keys.current` is cleared on any definite answer. */
export async function postTagRule(userId: string, body: object, keys: { current: { body: string; key: string } | null }): Promise<{ ok: true; result: { taggedCount?: number; addedRules?: number } } | { ok: false; status: number; message: string }> {
  const text = JSON.stringify(body);
  const key = keys.current?.body === text ? keys.current.key : crypto.randomUUID();
  keys.current = { body: text, key };
  try {
    const r = await fetch("/api/tag-rules", { method: "POST", headers: { "Content-Type": "application/json", ...H(userId), "Idempotency-Key": key }, body: text });
    if (r.ok) { keys.current = null; let result = {}; try { result = await r.json(); } catch {} return { ok: true, result }; }
    if (r.status === 401) { location.replace("/login"); return { ok: false, status: 401, message: "Please sign in again" }; }
    if (r.status >= 400 && r.status < 500) keys.current = null;
    let message = "Couldn't save the rule. Try again";
    if (r.status === 400 || r.status === 404 || r.status === 409) { try { const j = await r.json(); if (typeof j.error === "string") message = j.error; } catch {} }
    return { ok: false, status: r.status, message };
  } catch {
    return { ok: false, status: 0, message: "Couldn't reach the server. Try again" };
  }
}
