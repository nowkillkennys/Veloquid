// Internal protocol only. No adapter implementation or transport is activated here.
import type { Environment } from "@/lib/banking/types";
export interface StartInput {
  ownerId: string;
  attemptId: string;
  redirectUrl: string;
  state: string;
  environment: Environment;
  handshake?: StartResult;
}
export type StartResult =
  | { provider: "plaid"; linkToken: string; hostedLinkUrl?: string }
  | { provider: "enable-banking"; authorizationUrl: string };
export type FinishInput =
  | { provider: "plaid"; publicToken: string }
  | { provider: "enable-banking"; code: string };
export type ConnectionSecret =
  | { provider: "plaid"; accessToken: string; itemId: string }
  | { provider: "enable-banking"; sessionId: string };
export interface ExternalAccount {
  providerAccountId: string;
  currency: string;
  kind: "current" | "savings" | "credit_card" | "unknown";
  name: string;
  maskedIdentification?: string;
  balance?: {
    signedMinor: string;
    type: "current" | "available";
    observedAt: string;
  };
}
export interface ExternalTransaction {
  providerAccountId: string;
  // Missing/unstable identifiers must be reviewed, never treated as safe dedup keys.
  providerTransactionId: string | null;
  pendingTransactionId?: string | null;
  currency: string;
  signedMinor: string;
  status: "booked" | "pending";
  date: string;
  description: string;
}
export interface SyncBatch {
  added: ExternalTransaction[];
  modified: ExternalTransaction[];
  removed: { providerAccountId: string; providerTransactionId: string }[];
  nextCursor: string | null;
  complete: boolean;
}
export interface SyncInput {
  ownerId: string;
  secret: ConnectionSecret;
  environment: Environment;
  cursor: string | null;
  from: string;
  to: string;
  maxRecords: number;
  signal: AbortSignal;
}
// A future registry must bind each implementation to its provider/environment.
// Enable Banking continuation keys are page state, not durable incremental cursors.
// Unsupported removals/unstable IDs must remain explicit capabilities, never inferred.
export interface BankAdapter {
  capabilities: { incremental: boolean; removals: boolean; stableTransactionIds: boolean };
  start(input: StartInput, signal: AbortSignal): Promise<StartResult>;
  finish(input: FinishInput, attempt: StartInput, signal: AbortSignal): Promise<ConnectionSecret>;
  accounts(input: Pick<SyncInput, "ownerId" | "secret" | "environment" | "signal">): Promise<ExternalAccount[]>;
  sync(input: SyncInput): Promise<SyncBatch>;
  consent?(input: Pick<SyncInput, "ownerId" | "secret" | "environment" | "signal">): Promise<{ expiresAt: string | null; institutionLabel: string }>;
  revoke(input: Pick<SyncInput, "ownerId" | "secret" | "environment" | "signal">): Promise<void>;
}
