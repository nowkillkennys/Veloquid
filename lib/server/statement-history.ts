import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { forOwner } from "./db";
import { open, seal, fingerprint } from "./encryption";
import { HttpError, onlyFields, uuid } from "./http";
import {
  parsePence,
  isDebt,
  type AccountDetails,
  type AccountKind,
} from "@/lib/domain/accounts";
import { loadLedger } from "./ledger-storage";
import { captureBalanceSnapshot } from "./balance-snapshots";
interface Statement {
  id: string;
  account: string | null;
  accountName: string;
  asOf: string;
  balanceMinor: string;
  kind: AccountKind;
  limitMinor: string | null;
  paymentMinor: string | null;
  due: string;
  source: string;
  applied: boolean;
}
const context = (owner: string, version: number) =>
  `veloquid:statements:v1:${owner}:${version}`;
export async function loadStatements(c: PoolClient, owner: string) {
  const row = (
    await c.query(
      "SELECT payload,version FROM statement_sets WHERE user_id=$1",
      [owner],
    )
  ).rows[0];
  return row
    ? {
        version: row.version as number,
        statements: open<{ statements: Statement[] }>(
          row.payload,
          context(owner, row.version),
        ).statements,
      }
    : { version: 0, statements: [] as Statement[] };
}
export async function readStatements(owner: string) {
  return forOwner(owner, (c) => loadStatements(c, owner));
}
function date(value: unknown) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number(value.slice(0, 4)) < 1900 ||
    !Number.isFinite(Date.parse(value + "T12:00:00Z")) ||
    new Date(value + "T12:00:00Z").toISOString().slice(0, 10) !== value
  )
    throw new HttpError(400, "Enter a valid statement date");
  return value;
}
export async function saveStatement(
  owner: string,
  keyValue: unknown,
  input: Record<string, unknown>,
) {
  onlyFields(input, [
    "version",
    "account",
    "accountVersion",
    "ledgerVersion",
    "asOf",
    "balance",
    "limit",
    "payment",
    "due",
    "source",
    "applyCurrent",
  ]);
  const key = uuid(keyValue),
    account = uuid(input.account);
  for (const field of ["version", "accountVersion", "ledgerVersion"])
    if (!Number.isSafeInteger(input[field]) || Number(input[field]) < 0)
      throw new HttpError(400, "Reload before saving a statement");
  const version = Number(input.version),
    asOf = date(input.asOf);
  if (asOf > new Date().toISOString().slice(0, 10))
    throw new HttpError(
      400,
      "A closing statement date cannot be in the future",
    );
  let balanceMinor: string,
    limitMinor: string | null,
    paymentMinor: string | null;
  try {
    balanceMinor = parsePence(input.balance, true).toString();
    limitMinor =
      input.limit === "" || input.limit === null
        ? null
        : parsePence(input.limit).toString();
    paymentMinor =
      input.payment === "" || input.payment === null
        ? null
        : parsePence(input.payment).toString();
  } catch {
    throw new HttpError(
      400,
      "Enter GBP statement figures with at most two decimal places",
    );
  }
  const due = input.due === "" ? "" : date(input.due);
  if (
    typeof input.source !== "string" ||
    input.source.length > 120 ||
    typeof input.applyCurrent !== "boolean"
  )
    throw new HttpError(400, "Invalid statement source or balance option");
  const signature = fingerprint({
    action: "statement.save",
    owner,
    version,
    account,
    accountVersion: Number(input.accountVersion),
    ledgerVersion: Number(input.ledgerVersion),
    asOf,
    balanceMinor,
    limitMinor,
    paymentMinor,
    due,
    source: input.source,
    applyCurrent: input.applyCurrent,
  });

  return forOwner(owner, async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
      "accounts:" + owner,
    ]);
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
      "planning:" + owner,
    ]);
    const receipt = (
      await c.query(
        "SELECT fingerprint,result FROM command_receipts WHERE user_id=$1 AND key=$2",
        [owner, key],
      )
    ).rows[0];
    if (receipt) {
      if (receipt.fingerprint !== signature)
        throw new HttpError(
          409,
          "The earlier statement save has different details. Reload before saving again.",
        );
      return receipt.result;
    }
    const current = await loadStatements(c, owner);
    if (current.version !== version)
      throw new HttpError(
        409,
        "Statement history changed. Reload before saving again.",
      );
    const row = (
      await c.query(
        "SELECT kind,payload,version FROM accounts WHERE user_id=$1 AND id=$2 FOR UPDATE",
        [owner, account],
      )
    ).rows[0];
    if (!row || row.version !== input.accountVersion)
      throw new HttpError(
        409,
        "Account changed. Reload and review the statement again.",
      );
    const accountContext = (v: number) =>
        `veloquid:accounts:v1:${owner}:${account}:${row.kind}:${v}`,
      details = open<AccountDetails>(row.payload, accountContext(row.version));
    const existing = current.statements.find(
      (s) =>
        s.account === account &&
        s.asOf === asOf &&
        s.balanceMinor === balanceMinor,
    );
    if (existing && !(input.applyCurrent && !existing.applied))
      throw new HttpError(
        409,
        "A matching closing balance is already recorded for this statement date",
      );
    if (!existing && current.statements.length >= 1000)
      throw new HttpError(400, "Use up to 1,000 reviewed statements");
    if (input.applyCurrent) {
      if (existing && existing.kind !== row.kind)
        throw new HttpError(
          409,
          "The account type changed since this statement was reviewed. Keep it as history and review the current account balance separately.",
        );
      if (
        current.statements.some(
          (s) => s.account === account && s.applied && s.asOf > asOf,
        )
      )
        throw new HttpError(
          409,
          "A newer statement anchor exists. Save this one as history only.",
        );
      const ledger = await loadLedger(c, owner);
      if (ledger.version !== input.ledgerVersion)
        throw new HttpError(
          409,
          "Transactions changed. Reload before rebasing the balance.",
        );
      const after = ledger.transactions
          .filter(
            (t) => t.account === account && t.affectsBalance && t.date > asOf,
          )
          .reduce((total, t) => total + BigInt(t.amountMinor), 0n),
        signed =
          (isDebt(row.kind) ? -BigInt(balanceMinor) : BigInt(balanceMinor)) +
          after,
        stored = isDebt(row.kind) ? -signed : signed;
      if (stored > 1000000000000n || stored < -1000000000000n)
        throw new HttpError(400, "Rebased balance exceeds supported range");
      details.balanceMinor = stored.toString();
      details.statementAsOf = asOf;
      delete details.balanceType;
      delete details.balanceObservedAt;
      details.ledgerAnchorIds = [];
      if (limitMinor !== null) details.limitMinor = limitMinor;
      if (paymentMinor !== null) details.paymentMinor = paymentMinor;
      if (due) details.due = due;
      await c.query(
        "UPDATE accounts SET payload=$3,version=$4 WHERE user_id=$1 AND id=$2",
        [
          owner,
          account,
          JSON.stringify(seal(details, accountContext(row.version + 1))),
          row.version + 1,
        ],
      );
      await captureBalanceSnapshot(c, owner);
    }
    const record = {
        id: existing?.id || randomUUID(),
        account,
        accountName: details.name,
        asOf,
        balanceMinor,
        kind: row.kind,
        // Blank fields retain the figures already reviewed in this historical
        // record; applying it must not silently erase that earlier evidence.
        limitMinor: limitMinor ?? existing?.limitMinor ?? null,
        paymentMinor: paymentMinor ?? existing?.paymentMinor ?? null,
        due: due || existing?.due || "",
        source: input.source || existing?.source || "",
        applied: input.applyCurrent,
      },
      statements = existing
        ? current.statements.map((s) => (s.id === existing.id ? record : s))
        : [...current.statements, record],
      next = version + 1;
    await c.query(
      "INSERT INTO statement_sets(user_id,payload,version) VALUES($1,$2,$3) ON CONFLICT(user_id) DO UPDATE SET payload=excluded.payload,version=excluded.version",
      [owner, JSON.stringify(seal({ statements }, context(owner, next))), next],
    );
    const result = { action: "statement.save", version: next };
    await c.query(
      "INSERT INTO command_receipts(user_id,key,fingerprint,result) VALUES($1,$2,$3,$4)",
      [owner, key, signature, JSON.stringify(result)],
    );
    return result;
  });
}
