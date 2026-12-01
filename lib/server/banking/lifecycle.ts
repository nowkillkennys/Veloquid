// Internal lifecycle only. No routes or provider calls use these helpers yet.
import { randomBytes, randomUUID } from "node:crypto";
import type { Environment, ProviderId } from "@/lib/banking/types";
import type { ConnectionSecret } from "./contracts";
import { fingerprint } from "../encryption";

export type ConnectionState = "awaiting_mapping" | "connected" | "reconnect_required" | "disconnect_pending" | "disconnected";
export interface Attempt {
  id: string;
  ownerId: string;
  provider: ProviderId;
  environment: Environment;
  stateDigest: string;
  redirectUrl: string;
  createdAt: string;
  expiresAt: string;
  status: "pending" | "consumed" | "cancelled";
}
export interface Connection {
  id: string;
  ownerId: string;
  provider: ProviderId;
  environment: Environment;
  state: ConnectionState;
  generation: number;
  institutionLabel: string;
  secret: ConnectionSecret | null;
  consentExpiresAt: string | null;
  lastSuccessfulSyncAt: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface ConnectionView {
  id: string;
  provider: ProviderId;
  environment: Environment;
  state: ConnectionState;
  institutionLabel: string;
  consentExpiresAt: string | null;
  lastSuccessfulSyncAt: string | null;
}
export const MAX_RECORD_BYTES = 65536;
export const ATTEMPT_LIFETIME_MS = 10 * 60 * 1000;
export class BankingRecordError extends Error {
  constructor() { super("Invalid bank connection record"); }
}
function invalid(): never { throw new BankingRecordError(); }
function object(value: unknown, fields: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return invalid();
  const row = value as Record<string, unknown>;
  if (Object.keys(row).length !== fields.length || fields.some(k => !Object.hasOwn(row, k)) ||
      Object.keys(row).some(k => !fields.includes(k))) return invalid();
  // Check size before cryptography/persistence; never include payload in an error.
  try { if (Buffer.byteLength(JSON.stringify(value), "utf8") > MAX_RECORD_BYTES) return invalid(); }
  catch { return invalid(); }
  return row;
}
export function recordId(value: unknown): string {
  if (typeof value !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value)) return invalid();
  return value;
}
function enumeration<T extends string>(value: unknown, allowed: readonly T[]): T {
  if (typeof value !== "string" || !allowed.includes(value as T)) return invalid();
  return value as T;
}
function timestamp(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return invalid();
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== value) return invalid();
  return value;
}
const optionalTime = (value: unknown) => value === null ? null : timestamp(value);
function text(value: unknown, max: number): string {
  if (typeof value !== "string" || !value.length || value.trim() !== value ||
      /[\u0000-\u001f\u007f]/.test(value) || Buffer.byteLength(value, "utf8") > max) return invalid();
  return value;
}
export function positiveVersion(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1 || value > 2147483647) return invalid();
  return value;
}
const provider = (value: unknown) => enumeration(value, ["plaid", "enable-banking"] as const);
const environment = (value: unknown) => enumeration(value, ["sandbox", "production"] as const);
function redirect(value: unknown): string {
  const raw = text(value, 2048);
  let url: URL;
  try { url = new URL(raw); } catch { return invalid(); }
  if (url.username || url.password || url.hash || url.search ||
      !(url.protocol === "https:" || (url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname)))) return invalid();
  return raw;
}
export function validateAttempt(value: unknown): Attempt {
  const a = object(value, ["id", "ownerId", "provider", "environment", "stateDigest", "redirectUrl", "createdAt", "expiresAt", "status"]);
  const createdAt = timestamp(a.createdAt), expiresAt = timestamp(a.expiresAt);
  if (Date.parse(expiresAt) - Date.parse(createdAt) !== ATTEMPT_LIFETIME_MS ||
      typeof a.stateDigest !== "string" || !/^[a-f0-9]{64}$/.test(a.stateDigest)) return invalid();
  return {
    id: recordId(a.id), ownerId: recordId(a.ownerId), provider: provider(a.provider), environment: environment(a.environment),
    stateDigest: a.stateDigest, redirectUrl: redirect(a.redirectUrl), createdAt, expiresAt,
    status: enumeration(a.status, ["pending", "consumed", "cancelled"] as const),
  };
}
function secret(value: unknown, expected: ProviderId): ConnectionSecret {
  if (expected === "plaid") {
    const s = object(value, ["provider", "accessToken", "itemId"]);
    if (s.provider !== expected) return invalid();
    return { provider: expected, accessToken: text(s.accessToken, 16384), itemId: text(s.itemId, 16384) };
  }
  const s = object(value, ["provider", "sessionId"]);
  if (s.provider !== expected) return invalid();
  return { provider: expected, sessionId: text(s.sessionId, 16384) };
}
export function validateConnection(value: unknown): Connection {
  const c = object(value, ["id", "ownerId", "provider", "environment", "state", "generation", "institutionLabel", "secret", "consentExpiresAt", "lastSuccessfulSyncAt", "createdAt", "updatedAt"]);
  const p = provider(c.provider), state = enumeration(c.state, ["awaiting_mapping", "connected", "reconnect_required", "disconnect_pending", "disconnected"] as const);
  const createdAt = timestamp(c.createdAt), updatedAt = timestamp(c.updatedAt);
  if (updatedAt < createdAt || (state === "disconnected" && c.secret !== null)) return invalid();
  return {
    id: recordId(c.id), ownerId: recordId(c.ownerId), provider: p, environment: environment(c.environment), state,
    generation: positiveVersion(c.generation), institutionLabel: text(c.institutionLabel, 80),
    secret: state === "disconnected" ? null : secret(c.secret, p),
    consentExpiresAt: optionalTime(c.consentExpiresAt), lastSuccessfulSyncAt: optionalTime(c.lastSuccessfulSyncAt), createdAt, updatedAt,
  };
}
export function connectionView(input: Connection): ConnectionView {
  const c = validateConnection(input);
  return { id: c.id, provider: c.provider, environment: c.environment, state: c.state,
    institutionLabel: c.institutionLabel, consentExpiresAt: c.consentExpiresAt, lastSuccessfulSyncAt: c.lastSuccessfulSyncAt };
}
const transitions: Record<ConnectionState, readonly ConnectionState[]> = {
  awaiting_mapping: ["connected", "disconnect_pending"],
  connected: ["reconnect_required", "disconnect_pending"],
  reconnect_required: ["awaiting_mapping", "disconnect_pending"],
  disconnect_pending: ["disconnected"], disconnected: [],
};
export function transitionConnection(input: Connection, state: ConnectionState, now = new Date()): Connection {
  const c = validateConnection(input);
  if (state === c.state) return c;
  if (!transitions[c.state].includes(state) || !Number.isFinite(now.getTime()) ||
      now.toISOString() < c.updatedAt) return invalid();
  return validateConnection({ ...c, state, generation: c.generation + 1,
    secret: state === "disconnected" ? null : c.secret, updatedAt: now.toISOString() });
}
// Only trusted server configuration is consulted; no caller-supplied redirect is accepted.
export function createAttempt(ownerId: string, p: ProviderId, env: Environment): { attempt: Attempt; state: string } {
  const key = p === "plaid" ? "VELOQUID_PLAID_REDIRECT_URI" : p === "enable-banking" ? "VELOQUID_ENABLE_BANKING_REDIRECT_URI" : "";
  if (!key) return invalid();
  const redirectUrl = redirect(process.env[key]);
  const state = randomBytes(32).toString("base64url"), now = Date.now();
  return { state, attempt: validateAttempt({
    id: randomUUID(), ownerId, provider: p, environment: env,
    stateDigest: fingerprint({ purpose: "bank-state-v1", state }), redirectUrl,
    createdAt: new Date(now).toISOString(), expiresAt: new Date(now + ATTEMPT_LIFETIME_MS).toISOString(), status: "pending",
  }) };
}
