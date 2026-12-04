import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { open, seal, fingerprint } from "../encryption";
import { forOwner } from "../db";
import { HttpError } from "../http";
export interface StoredSubscription { endpoint: string; p256dh: string; auth: string }
export interface DeviceRow { id: string; createdAt: string; lastSuccessAt: string | null; failureCount: number }
export const MAX_DEVICES = 10;
const context = (owner: string, id: string) => `veloquid:push-subscription:v1:${owner}:${id}:1`;
export const endpointHash = (owner: string, endpoint: string) => fingerprint({ purpose: "push-endpoint", owner, endpoint });
export async function pushSchemaReady(c: PoolClient) {
  return (await c.query("SELECT to_regclass('public.push_subscriptions') IS NOT NULL AND to_regclass('public.push_sent') IS NOT NULL AS ready")).rows[0]?.ready === true;
}
export async function saveSubscription(c: PoolClient, owner: string, sub: StoredSubscription) {
  // Serialise per owner for the rest of the transaction: the same endpoint submitted twice at once and the
  // device cap are both decided under this lock.
  await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", ["push:" + owner]);
  const hash = endpointHash(owner, sub.endpoint);
  const refresh = async (id: string) => {
    await c.query("UPDATE push_subscriptions SET payload=$3,failure_count=0 WHERE user_id=$1 AND id=$2", [owner, id, JSON.stringify(seal(sub, context(owner, id)))]);
    return id;
  };
  const find = async () => (await c.query("SELECT id FROM push_subscriptions WHERE user_id=$1 AND endpoint_hash=$2", [owner, hash])).rows[0]?.id as string | undefined;
  const existing = await find();
  if (existing) return refresh(existing);
  const count = Number((await c.query("SELECT count(*) AS n FROM push_subscriptions WHERE user_id=$1", [owner])).rows[0].n);
  if (count >= MAX_DEVICES) throw new HttpError(409, "Remove a device before adding another.");
  const id = randomUUID();
  const inserted = await c.query("INSERT INTO push_subscriptions(user_id,id,endpoint_hash,payload) VALUES($1,$2,$3,$4) ON CONFLICT (user_id,endpoint_hash) DO NOTHING", [owner, id, hash, JSON.stringify(seal(sub, context(owner, id)))]);
  if ((inserted.rowCount ?? 0) === 1) return id;
  const raced = await find(); // only reachable if another writer bypassed the lock
  if (!raced) throw new HttpError(409, "Try again.");
  return refresh(raced);
}
export async function listDevices(c: PoolClient, owner: string): Promise<DeviceRow[]> {
  return (await c.query("SELECT id,created_at,last_success_at,failure_count FROM push_subscriptions WHERE user_id=$1 ORDER BY created_at", [owner])).rows.map((r) => ({
    id: r.id, createdAt: new Date(r.created_at).toISOString(), lastSuccessAt: r.last_success_at ? new Date(r.last_success_at).toISOString() : null, failureCount: r.failure_count,
  }));
}
export async function loadSubscriptions(c: PoolClient, owner: string, only?: string): Promise<(StoredSubscription & { id: string })[]> {
  const rows = (await c.query(`SELECT id,payload FROM push_subscriptions WHERE user_id=$1${only ? " AND endpoint_hash=$2" : ""}`, only ? [owner, endpointHash(owner, only)] : [owner])).rows;
  const out: (StoredSubscription & { id: string })[] = [];
  for (const r of rows) {
    try { out.push({ id: r.id, ...open<StoredSubscription>(r.payload, context(owner, r.id)) }); } catch { /* unreadable row is skipped, never logged with content */ }
  }
  return out;
}
export async function removeByEndpoint(c: PoolClient, owner: string, endpoint: string) {
  return (await c.query("DELETE FROM push_subscriptions WHERE user_id=$1 AND endpoint_hash=$2", [owner, endpointHash(owner, endpoint)])).rowCount ?? 0;
}
export async function removeById(c: PoolClient, owner: string, id: string) {
  return (await c.query("DELETE FROM push_subscriptions WHERE user_id=$1 AND id=$2", [owner, id])).rowCount ?? 0;
}
export async function recordResult(c: PoolClient, owner: string, id: string, outcome: "ok" | "gone" | "failed") {
  if (outcome === "gone") await c.query("DELETE FROM push_subscriptions WHERE user_id=$1 AND id=$2", [owner, id]);
  else if (outcome === "ok") await c.query("UPDATE push_subscriptions SET last_success_at=now(),failure_count=0 WHERE user_id=$1 AND id=$2", [owner, id]);
  else {
    await c.query("UPDATE push_subscriptions SET failure_count=failure_count+1 WHERE user_id=$1 AND id=$2", [owner, id]);
    await c.query("DELETE FROM push_subscriptions WHERE user_id=$1 AND id=$2 AND failure_count>=20", [owner, id]);
  }
}
/** True once per key: the idempotent "have we already notified this?" claim. */
export async function claimSent(c: PoolClient, owner: string, key: string) {
  return ((await c.query("INSERT INTO push_sent(user_id,key) VALUES($1,$2) ON CONFLICT DO NOTHING", [owner, key])).rowCount ?? 0) === 1;
}
/** Lets an undelivered reminder retry later the same day. */
export async function releaseSent(c: PoolClient, owner: string, key: string) {
  await c.query("DELETE FROM push_sent WHERE user_id=$1 AND key=$2", [owner, key]);
}
export async function hasSent(c: PoolClient, owner: string, key: string) {
  return (await c.query("SELECT 1 FROM push_sent WHERE user_id=$1 AND key=$2", [owner, key])).rowCount === 1;
}
export async function prunePushSent(c: PoolClient, owner: string) {
  await c.query("DELETE FROM push_sent WHERE user_id=$1 AND sent_at<now()-interval '60 days' AND key NOT LIKE '%-baseline'", [owner]);
}
/** Sign-out-everywhere and password change stop every push: deletes all of the owner's device subscriptions. */
export async function removeAllPushSubscriptions(owner: string) {
  await forOwner(owner, async (c) => {
    if (await pushSchemaReady(c)) await c.query("DELETE FROM push_subscriptions WHERE user_id=$1", [owner]);
  });
}
