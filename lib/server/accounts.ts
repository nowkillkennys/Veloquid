import {monzoAccountLabel} from "@/lib/domain/monzo-presentation";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import {
  accountKinds,
  isDebt,
  parsePence,
  type AccountKind,
  type AccountDetails,
  type AccountView,
} from "@/lib/domain/accounts";
import { forOwner } from "./db";
import { seal, open, fingerprint } from "./encryption";
import { HttpError, uuid } from "./http";
const context = (owner: string, id: string, kind: string, version: number) =>
  `veloquid:accounts:v1:${owner}:${id}:${kind}:${version}`;
export async function readAccounts(owner: string): Promise<AccountView[]> {
  return forOwner(owner, (c) => readAccountsWithin(c, owner));
}
export async function readAccountsWithin(
  c: PoolClient,
  owner: string,
): Promise<AccountView[]> {
  return (
    await c.query(
      "SELECT id,kind,payload,version FROM accounts WHERE user_id=$1 ORDER BY created_at,id",
      [owner],
    )
  ).rows.map((row) => {
    const details = open<AccountDetails>(
      row.payload,
      context(owner, row.id, row.kind, row.version),
    );
    const stored = BigInt(details.balanceMinor);
    const { ledgerAnchorIds, ...publicDetails } = details;
    return {
      ...publicDetails,
      name:details.provider==='Monzo'?monzoAccountLabel(details.name,row.kind):details.name,
      id: row.id,
      kind: row.kind,
      version: row.version,
      signedMinor: (isDebt(row.kind) ? -stored : stored).toString(),
    };
  });
}
function text(value: unknown, label: string) {
  if (typeof value !== "string" || !value.trim() || value.length > 80)
    throw new HttpError(400, `Enter ${label} (up to 80 characters)`);
  return value.trim();
}
export async function createAccount(
  owner: string,
  keyValue: unknown,
  input: Record<string, unknown>,
) {
  const key = uuid(keyValue);
  const kind = input.kind;
  if (typeof kind !== "string" || !accountKinds.includes(kind as AccountKind))
    throw new HttpError(400, "Choose an account type");
  let amount: bigint;
  try {
    amount = parsePence(
      input.balance,
      kind === "current" || isDebt(kind as AccountKind),
    );
  } catch (e) {
    throw new HttpError(400, e instanceof Error ? e.message : "Invalid amount");
  }
  const details: AccountDetails = {
    name: text(input.name, "an account name"),
    provider:
      input.provider === ""
        ? "Manual"
        : text(input.provider, "an institution name"),
    currency: "GBP",
    balanceMinor: amount.toString(),
  };
  const signature = fingerprint({ owner, kind, ...details });
  return forOwner(owner, async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
      "accounts:" + owner,
    ]);
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
      "planning:" + owner,
    ]);
    const prior = (
      await c.query(
        "SELECT fingerprint,result FROM command_receipts WHERE user_id=$1 AND key=$2",
        [owner, key],
      )
    ).rows[0];
    if (prior) {
      if (prior.fingerprint !== signature)
        throw new HttpError(
          409,
          "This save key belongs to different details. Resolve the original save before adding another account.",
        );
      return prior.result as { id: string; version: number };
    }
    const id = randomUUID();
    const payload = seal(details, context(owner, id, kind, 1));
    await c.query(
      "INSERT INTO accounts(id,user_id,kind,payload) VALUES($1,$2,$3,$4)",
      [id, owner, kind, JSON.stringify(payload)],
    );
    await (
      await import("./balance-snapshots")
    ).captureBalanceSnapshot(c, owner);
    const result = { id, version: 1 };
    await c.query(
      "INSERT INTO command_receipts(user_id,key,fingerprint,result) VALUES($1,$2,$3,$4)",
      [owner, key, signature, JSON.stringify(result)],
    );
    return result;
  });
}
export async function receipt(owner: string, keyValue: unknown) {
  const key = uuid(keyValue);
  return forOwner(
    owner,
    async (c) =>
      (
        await c.query(
          "SELECT result FROM command_receipts WHERE user_id=$1 AND key=$2",
          [owner, key],
        )
      ).rows[0]?.result ?? null,
  );
}
