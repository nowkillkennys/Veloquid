// Repository methods require an existing forOwner transaction. Never call providers
// while holding these locks. No route invokes this repository in the disabled phase.
import { timingSafeEqual } from "node:crypto";
import type { PoolClient } from "pg";
import { open, seal, fingerprint, type Envelope } from "../encryption";
import { HttpError } from "../http";
import {
  validateAttempt, validateConnection, connectionView, transitionConnection,
  recordId, positiveVersion, BankingRecordError,
  type Attempt, type Connection, type ConnectionView,
} from "./lifecycle";

type Stored<T> = { version: number; data: T };
type Row = { payload: Envelope; version: number };
const attemptContext = (owner: string, id: string, version: number) => `veloquid:bank-attempt:v1:${owner}:${id}:${version}`;
const connectionContext = (owner: string, id: string, version: number) => `veloquid:bank-connection:v1:${owner}:${id}:${version}`;
function conflict(): never { throw new HttpError(409, "Bank connection changed. Reload before continuing."); }
async function scope(c: PoolClient, owner: string) {
  recordId(owner);
  const result = await c.query("SELECT current_setting('app.user_id',true) AS owner");
  if (result.rows[0]?.owner !== owner) throw new BankingRecordError();
}
async function ownerLock(c: PoolClient, owner: string) {
  await scope(c, owner);
  // Dedicated two-key namespace, separate from account/planning advisory locks.
  await c.query("SELECT pg_advisory_xact_lock(1848112701,hashtext($1))", [owner]);
}
function boundedEnvelope(value: Envelope) {
  if (!value || typeof value !== "object" || typeof value.data !== "string" ||
      value.data.length > 87384 || Buffer.byteLength(JSON.stringify(value), "utf8") > 100000)
    throw new BankingRecordError();
  return value;
}
function readAttempt(row: Row, owner: string, id: string): Stored<Attempt> {
  const version = positiveVersion(row.version);
  const data = validateAttempt(open<unknown>(boundedEnvelope(row.payload), attemptContext(owner, id, version)));
  if (data.ownerId !== owner || data.id !== id) throw new BankingRecordError();
  return { version, data };
}
function readConnection(row: Row, owner: string, id: string): Stored<Connection> {
  const version = positiveVersion(row.version);
  const data = validateConnection(open<unknown>(boundedEnvelope(row.payload), connectionContext(owner, id, version)));
  if (data.ownerId !== owner || data.id !== id) throw new BankingRecordError();
  return { version, data };
}
async function capacity(c: PoolClient, owner: string, kind: "attempt" | "connection") {
  // Static query selection only, never interpolate a caller-supplied table name.
  const query = kind === "attempt"
    ? "SELECT count(*)::int AS count FROM bank_authorisation_attempts WHERE user_id=$1"
    : "SELECT count(*)::int AS count FROM bank_connections WHERE user_id=$1";
  const count = (await c.query(query, [owner])).rows[0].count as number;
  if (count >= (kind === "attempt" ? 100 : 50))
    throw new HttpError(409, "Bank connection storage limit reached. No records were removed.");
}
export async function loadAttempt(c: PoolClient, owner: string, id: string): Promise<Stored<Attempt> | null> {
  await scope(c, owner); recordId(id);
  const row = (await c.query("SELECT payload,version FROM bank_authorisation_attempts WHERE user_id=$1 AND id=$2", [owner, id])).rows[0] as Row | undefined;
  return row ? readAttempt(row, owner, id) : null;
}
export async function loadConnection(c: PoolClient, owner: string, id: string): Promise<Stored<Connection> | null> {
  await scope(c, owner); recordId(id);
  const row = (await c.query("SELECT payload,version FROM bank_connections WHERE user_id=$1 AND id=$2", [owner, id])).rows[0] as Row | undefined;
  return row ? readConnection(row, owner, id) : null;
}
export async function insertAttempt(c: PoolClient, input: Attempt): Promise<Stored<Attempt>> {
  const a = validateAttempt(input);
  if (a.status !== "pending" || Date.parse(a.createdAt) > Date.now() || Date.parse(a.expiresAt) <= Date.now())
    throw new BankingRecordError();
  await ownerLock(c, a.ownerId);
  await capacity(c, a.ownerId, "attempt");
  await c.query("INSERT INTO bank_authorisation_attempts(user_id,id,payload,version) VALUES($1,$2,$3,1)",
    [a.ownerId, a.id, JSON.stringify(seal(a, attemptContext(a.ownerId, a.id, 1)))]);
  return { version: 1, data: a };
}
function freshConnection(input: Connection): Connection {
  const conn = validateConnection(input);
  if (conn.state !== "awaiting_mapping" || conn.generation !== 1 || conn.lastSuccessfulSyncAt !== null ||
      conn.createdAt !== conn.updatedAt || Date.parse(conn.createdAt) > Date.now()) throw new BankingRecordError();
  return conn;
}
async function insertConnectionLocked(c: PoolClient, data: Connection): Promise<Stored<Connection>> {
  await capacity(c, data.ownerId, "connection");
  await c.query("INSERT INTO bank_connections(user_id,id,payload,version) VALUES($1,$2,$3,1)",
    [data.ownerId, data.id, JSON.stringify(seal(data, connectionContext(data.ownerId, data.id, 1)))]);
  return { version: 1, data };
}
// Internal trusted-server primitive, never a browser command or consent validation.
export async function insertConnection(c: PoolClient, input: Connection): Promise<Stored<Connection>> {
  const data = freshConnection(input);
  await ownerLock(c, data.ownerId);
  return insertConnectionLocked(c, data);
}
export async function listConnectionViews(c: PoolClient, owner: string): Promise<ConnectionView[]> {
  await scope(c, owner);
  const rows = (await c.query("SELECT id,payload,version FROM bank_connections WHERE user_id=$1 ORDER BY id LIMIT 51", [owner])).rows as (Row & { id: string })[];
  if (rows.length > 50) throw new BankingRecordError();
  return rows.map(row => connectionView(readConnection(row, owner, recordId(row.id)).data));
}
export async function saveConnection(
  c: PoolClient, owner: string, id: string, expectedVersion: number,
  expectedGeneration: number, input: Connection,
): Promise<Stored<Connection>> {
  recordId(id); positiveVersion(expectedVersion); positiveVersion(expectedGeneration);
  const next = validateConnection(input);
  if (next.id !== id || next.ownerId !== owner) throw new BankingRecordError();
  await ownerLock(c, owner);
  const row = (await c.query("SELECT payload,version FROM bank_connections WHERE user_id=$1 AND id=$2 FOR UPDATE", [owner, id])).rows[0] as Row | undefined;
  if (!row) return conflict();
  const current = readConnection(row, owner, id);
  if (current.version !== expectedVersion || current.data.generation !== expectedGeneration) return conflict();
  // This phase only saves lifecycle transitions. Sync/secret/consent replacement
  // needs a separately verified service operation; callers cannot smuggle changes
  // into a same-state no-op or silently replace provider identity.
  const allowed = transitionConnection(current.data, next.state, new Date(next.updatedAt));
  if (next.updatedAt < current.data.updatedAt || next.updatedAt > new Date().toISOString() ||
      JSON.stringify(next) !== JSON.stringify(allowed))
    throw new BankingRecordError();
  if (current.data.state === next.state) return current;
  const version = positiveVersion(current.version + 1);
  const result = await c.query("UPDATE bank_connections SET payload=$4,version=$5 WHERE user_id=$1 AND id=$2 AND version=$3",
    [owner, id, expectedVersion, JSON.stringify(seal(next, connectionContext(owner, id, version))), version]);
  if (result.rowCount !== 1) return conflict();
  return { version, data: next };
}
export async function completeAttempt(
  c: PoolClient, owner: string, attemptId: string, state: string, input: Connection,
): Promise<Stored<Connection>> {
  recordId(attemptId);
  if (typeof state !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(state)) throw new BankingRecordError();
  const connection = freshConnection(input);
  if (connection.ownerId !== owner) throw new BankingRecordError();
  // Same lock order for every write: owner namespace, then resource row.
  await ownerLock(c, owner);
  const row = (await c.query("SELECT payload,version FROM bank_authorisation_attempts WHERE user_id=$1 AND id=$2 FOR UPDATE", [owner, attemptId])).rows[0] as Row | undefined;
  if (!row) return conflict();
  const attempt = readAttempt(row, owner, attemptId), a = attempt.data;
  const now = Date.now();
  const actual = Buffer.from(fingerprint({ purpose: "bank-state-v1", state }), "hex");
  const expected = Buffer.from(a.stateDigest, "hex");
  if (a.status !== "pending" || Date.parse(a.createdAt) > now || Date.parse(a.expiresAt) <= now ||
      actual.length !== expected.length || !timingSafeEqual(actual, expected) ||
      connection.provider !== a.provider || connection.environment !== a.environment ||
      connection.createdAt < a.createdAt) return conflict();
  const consumed = validateAttempt({ ...a, status: "consumed" });
  const version = positiveVersion(attempt.version + 1);
  // Must run inside forOwner: any insert/update failure rolls back BOTH effects.
  // No external token exchange occurs here, and this is not retry-safe evidence
  // that a provider exchange succeeded. A future orchestration service owns that.
  const created = await insertConnectionLocked(c, connection);
  const changed = await c.query("UPDATE bank_authorisation_attempts SET payload=$4,version=$5 WHERE user_id=$1 AND id=$2 AND version=$3",
    [owner, attemptId, attempt.version, JSON.stringify(seal(consumed, attemptContext(owner, attemptId, version))), version]);
  if (changed.rowCount !== 1) return conflict();
  return created;
}
