import type { TagSet, TagsBody } from "../tags/model";

export type TagSetResult = { ok: true; set: TagSet } | { ok: false; status: number; message: string };
const H = (userId: string, background: boolean): Record<string, string> => background ? { "X-Veloquid-Owner": userId, "X-Veloquid-Background": "true" } : { "X-Veloquid-Owner": userId };

/** Saved custom tags with the version a save must send, the detailed-tags setting and the auto-tag rules. */
export async function readTagSet(userId: string, background = false): Promise<TagSetResult> {
  try {
    const r = await fetch("/api/tags", { cache: "no-store", headers: H(userId, background) });
    if (r.status === 401) { location.replace("/login"); return { ok: false, status: 401, message: "Please sign in again" }; }
    if (!r.ok) return { ok: false, status: r.status, message: "Couldn't load your tags. Try again" };
    const j = await r.json();
    if (!Number.isSafeInteger(j.version) || !Array.isArray(j.tags) || typeof j.detailed !== "boolean") return { ok: false, status: r.status, message: "Couldn't load your tags. Try again" };
    return { ok: true, set: { version: j.version, tags: j.tags, detailed: j.detailed, rules: Array.isArray(j.rules) ? j.rules : [] } };
  } catch {
    return { ok: false, status: 0, message: "Couldn't reach the server. Try again" };
  }
}

export type TagsResult = { ok: true } | { ok: false; status: number; message: string };
export async function postTags(userId: string, body: TagsBody, idempotencyKey: string): Promise<TagsResult> {
  try {
    const r = await fetch("/api/tags", { method: "POST", headers: { "Content-Type": "application/json", ...H(userId, false), "Idempotency-Key": idempotencyKey }, body: JSON.stringify(body) });
    if (r.ok) return { ok: true };
    if (r.status === 401) { location.replace("/login"); return { ok: false, status: 401, message: "Please sign in again" }; }
    let message = "Couldn't save the tag. Try again";
    if (r.status === 409) message = "Tags changed elsewhere — reloaded the latest tags";
    if (r.status === 400 || r.status === 413) { try { const j = await r.json(); if (typeof j.error === "string") message = j.error; } catch {} }
    return { ok: false, status: r.status, message };
  } catch {
    return { ok: false, status: 0, message: "Couldn't reach the server. Try again" };
  }
}
