import type { PoolClient } from "pg";
import { open, seal } from "../encryption";
import { HttpError } from "../http";
import { recordId, positiveVersion } from "./lifecycle";
import type { ExternalAccount, StartResult } from "./contracts";
import type { Mapping, SourceRecord } from "./reconcile";
export interface AttemptRuntime {
  phase: "starting" | "ready" | "exchanging" | "uncertain" | "finished";
  start: StartResult | null;
  connectionId: string | null;
}
export interface ConnectionRuntime {
  accounts: ExternalAccount[];
  mappings: Mapping[];
  sources: SourceRecord[];
  cursor: string | null;
  appliedBalances?: { choiceId: string; observedAt: string; accountId: string }[];
  job: null | {
    state: "queued" | "running" | "review";
    kind: "sync" | "revoke";
    generation: number;
    runAfter: string;
    leaseToken: string | null;
    leaseUntil: string | null;
    attempts: number;
    error: string | null;
  };
}
type Kind = "attempt" | "connection";
type Data<K extends Kind> = K extends "attempt" ? AttemptRuntime : ConnectionRuntime;
const context = (owner: string, id: string, kind: Kind, version: number) => `veloquid:bank-runtime:v1:${owner}:${id}:${kind}:${version}`;
export async function bankLock(c: PoolClient, owner: string) {
  recordId(owner);
  if ((await c.query("SELECT current_setting('app.user_id',true) AS owner")).rows[0]?.owner !== owner)
    throw new HttpError(409, "Bank transaction owner changed");
  await c.query("SELECT pg_advisory_xact_lock(1848112701,hashtext($1))", [owner]);
}
function bounded<K extends Kind>(kind: K, value: Data<K>): Data<K> {
  if (!value || typeof value !== "object" || Buffer.byteLength(JSON.stringify(value)) > 2 * 1024 * 1024)
    throw new HttpError(409, "Bank data needs review or exceeds storage capacity");
  if (kind === "connection") {
    const data = value as ConnectionRuntime;
    if (!Array.isArray(data.accounts) || data.accounts.length > 100 || !Array.isArray(data.sources) || data.sources.length > 1000 ||
        !Array.isArray(data.mappings) || data.mappings.length > 100) throw new HttpError(409, "Bank data capacity reached");
  }
  return value;
}
export async function loadRuntime<K extends Kind>(c: PoolClient, owner: string, id: string, kind: K): Promise<{version:number;data:Data<K>} | null> {
  recordId(owner); recordId(id);
  const row = (await c.query("SELECT payload,version FROM bank_runtime WHERE user_id=$1 AND id=$2 AND kind=$3", [owner,id,kind])).rows[0];
  if (!row) return null;
  positiveVersion(row.version);
  if (Buffer.byteLength(JSON.stringify(row.payload)) > 3000000) throw new HttpError(409, "Invalid bank runtime data");
  return {version:row.version, data:bounded(kind,open<Data<K>>(row.payload,context(owner,id,kind,row.version)))};
}
export async function storeRuntime<K extends Kind>(c: PoolClient, owner: string, id: string, kind: K, version: number, input: Data<K>) {
  await bankLock(c,owner); recordId(id);
  if (!Number.isSafeInteger(version) || version < 0) throw new HttpError(409,"Invalid bank version");
  const data = bounded(kind,input), next = positiveVersion(version + 1);
  const payload = JSON.stringify(seal(data,context(owner,id,kind,next)));
  const result = version === 0
    ? await c.query("INSERT INTO bank_runtime(user_id,id,kind,payload,version) VALUES($1,$2,$3,$4,1) ON CONFLICT DO NOTHING",[owner,id,kind,payload])
    : await c.query("UPDATE bank_runtime SET payload=$4,version=$5 WHERE user_id=$1 AND id=$2 AND kind=$3 AND version=$6",[owner,id,kind,payload,next,version]);
  if (result.rowCount !== 1) throw new HttpError(409,"Bank connection changed. Reload.");
  return next;
}
