import {applyAutoTagRules} from "@/lib/domain/auto-tags";
import {presentMonzoTransactions} from "./monzo/presentation";
import { nextBalanceSnapshots } from "./balance-snapshots";
import { randomUUID, createHash } from "node:crypto";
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
import { readAccountsWithin } from "./accounts";
import { loadTags, builtinTagIds } from "./tags";
import { loadLedger, storeLedger, type Transaction } from "./ledger-storage";
export async function readLedger(owner: string) {
  return forOwner(owner, async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
      "accounts:" + owner,
    ]);
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
      "planning:" + owner,
    ]);
    const ledger=await loadLedger(c,owner);
    return {
      ...ledger,
      transactions:await presentMonzoTransactions(c,owner,ledger.transactions),
      accounts: await readAccountsWithin(c, owner),
      tagSet: await loadTags(c, owner),
    };
  });
}
function checked(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new HttpError(400, "Invalid transaction");
  const row = value as Record<string, unknown>;
  onlyFields(row, [
    "name",
    "date",
    "amount",
    "account",
    "tagId",
    "notes",
    "affectsBalance",
    "excludeFromReports",
  ]);
  if (typeof row.name !== "string" || !row.name.trim() || row.name.length > 80)
    throw new HttpError(400, "Enter a description with 1–80 characters");
  if (
    typeof row.date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(row.date) ||
    Number(row.date.slice(0, 4)) < 1900 ||
    !Number.isFinite(Date.parse(row.date + "T12:00:00Z")) ||
    new Date(row.date + "T12:00:00Z").toISOString().slice(0, 10) !== row.date
  )
    throw new HttpError(400, "Choose a valid transaction date");
  let amountMinor: string;
  try {
    const amount = parsePence(row.amount, true);
    if (amount === 0n || amount > 100000000n || amount < -100000000n)
      throw new Error();
    amountMinor = amount.toString();
  } catch {
    throw new HttpError(
      400,
      "Enter a nonzero GBP amount up to £1,000,000 with at most two decimal places",
    );
  }
  if (
    typeof row.tagId !== "string" ||
    typeof row.notes !== "string" ||
    row.notes.length > 200 ||
    typeof row.affectsBalance !== "boolean"
  )
    throw new HttpError(400, "Invalid transaction details");
  if (
    row.excludeFromReports !== undefined &&
    typeof row.excludeFromReports !== "boolean"
  )
    throw new HttpError(400, "Invalid report classification");
  return {
    name: row.name.trim(),
    date: row.date,
    amountMinor,
    account: row.account === null ? null : uuid(row.account),
    tagId: row.tagId,
    notes: row.notes,
    excludeFromReports: row.excludeFromReports === true,
    affectsBalance: row.affectsBalance,
  };
}
async function adjust(c: PoolClient, owner: string, id: string, delta: bigint) {
  if (!delta) return;
  const row = (
    await c.query(
      "SELECT kind,payload,version FROM accounts WHERE user_id=$1 AND id=$2 FOR UPDATE",
      [owner, id],
    )
  ).rows[0];
  if (!row) throw new HttpError(409, "Account changed. Reload before saving.");
  const context = (version: number) =>
      `veloquid:accounts:v1:${owner}:${id}:${row.kind}:${version}`,
    data = open<AccountDetails>(row.payload, context(row.version));
  const amount =
    BigInt(data.balanceMinor) +
    (isDebt(row.kind as AccountKind) ? -delta : delta);
  if (amount > 1000000000000n || amount < -1000000000000n)
    throw new HttpError(400, "Resulting balance exceeds the supported range");
  data.balanceMinor = amount.toString();
  delete data.balanceType;
  delete data.balanceObservedAt;
  await c.query(
    "UPDATE accounts SET payload=$3,version=$4 WHERE user_id=$1 AND id=$2",
    [
      owner,
      id,
      JSON.stringify(seal(data, context(row.version + 1))),
      row.version + 1,
    ],
  );
}
export async function ledgerCommand(
  owner: string,
  keyValue: unknown,
  input: Record<string, unknown>,
) {
  const key = uuid(keyValue),
    action = input.action;
  if (!Number.isSafeInteger(input.version) || Number(input.version) < 0)
    throw new HttpError(400, "A current transaction version is required");
  const version = Number(input.version);
  let id = "",
    rows: ReturnType<typeof checked>[] = [];
  let ids: string[] = [],
    tagId = "";
  let source = "";
  if (action === "transfer.create") {
    onlyFields(input, [
      "action",
      "version",
      "from",
      "to",
      "amount",
      "date",
      "name",
    ]);
    const from = uuid(input.from),
      to = uuid(input.to);
    if (from === to) throw new HttpError(400, "Choose two different accounts");
    let amount: bigint;
    try {
      amount = parsePence(input.amount);
      if (amount <= 0n) throw new Error();
    } catch {
      throw new HttpError(400, "Enter a positive transfer amount");
    }
    rows = [
      checked({
        name: input.name,
        date: input.date,
        amount: "-" + (input.amount as string),
        account: from,
        tagId: "uncategorised",
        notes: "Internal transfer",
        affectsBalance: true,
      }),
      checked({
        name: input.name,
        date: input.date,
        amount: input.amount,
        account: to,
        tagId: "uncategorised",
        notes: "Internal transfer",
        affectsBalance: true,
      }),
    ];
  } else if (action === "transaction.create") {
    onlyFields(input, ["action", "version", "transaction"]);
    rows = [checked(input.transaction)];
    if (!rows[0].account) throw new HttpError(400, "Choose an account");
  } else if (action === "transaction.update") {
    onlyFields(input, ["action", "version", "id", "transaction"]);
    id = uuid(input.id);
    rows = [checked(input.transaction)];
  } else if (action === "transaction.remove") {
    onlyFields(input, ["action", "version", "id"]);
    id = uuid(input.id);
  } else if (action === "transaction.tags") {
    onlyFields(input, ["action", "version", "ids", "tagId"]);
    if (
      !Array.isArray(input.ids) ||
      !input.ids.length ||
      input.ids.length > 1000 ||
      typeof input.tagId !== "string"
    )
      throw new HttpError(400, "Choose transactions and a tag");
    ids = input.ids.map(uuid);
    tagId = input.tagId;
  } else if (action === "transaction.import") {
    onlyFields(input, ["action", "version", "transactions", "source"]);
    if (
      !Array.isArray(input.transactions) ||
      !input.transactions.length ||
      input.transactions.length > 200 ||
      typeof input.source !== "string" ||
      input.source.length > 64
    )
      throw new HttpError(400, "Import 1–200 reviewed transactions");
    rows = input.transactions.map(checked);
    if (rows.some((row) => !row.account || row.affectsBalance))
      throw new HttpError(
        400,
        "Statement history imports must keep balances unchanged",
      );
    source = input.source;
  } else throw new HttpError(400, "Unknown transaction action");
  const signature = fingerprint({
    owner,
    action,
    version,
    id,
    rows,
    ids,
    tagId,
    source,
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
          "The earlier transaction save has different details. Reload before saving again.",
        );
      return receipt.result;
    }
    const current = await loadLedger(c, owner);
    if (current.version !== version)
      throw new HttpError(
        409,
        "Transactions or their linked records changed. Reload before saving again.",
      );
    const owned = new Set(
        (
          await c.query("SELECT id FROM accounts WHERE user_id=$1", [owner])
        ).rows.map((row) => row.id as string),
      ),
      tags = await loadTags(c, owner),
      allowed = new Set([...builtinTagIds, ...tags.tags.map((t) => t.id)]);
    if (
      rows.some((row) => row.account && !owned.has(row.account)) ||
      rows.some((row) => !allowed.has(row.tagId)) ||
      (action === "transaction.tags" && !allowed.has(tagId))
    )
      throw new HttpError(
        409,
        "An account or tag changed. Reload before saving again.",
      );
    let transactions = current.transactions;
    const deltas = new Map<string, bigint>();
    const accountRows = (
      await c.query(
        "SELECT id,kind,payload,version FROM accounts WHERE user_id=$1",
        [owner],
      )
    ).rows;
    const anchors = new Map<string, AccountDetails>(
      accountRows.map((row) => [
        row.id,
        open<AccountDetails>(
          row.payload,
          `veloquid:accounts:v1:${owner}:${row.id}:${row.kind}:${row.version}`,
        ),
      ]),
    );
    const effect = (
      row: Omit<Transaction, "id"> & { id?: string },
      factor: bigint,
    ) => {
      if (!row.account || !row.affectsBalance) return;
      const anchor = anchors.get(row.account);
      if (
        (anchor?.statementAsOf && row.date <= anchor.statementAsOf) ||
        (row.id && anchor?.ledgerAnchorIds?.includes(row.id))
      )
        return;
      deltas.set(
        row.account,
        (deltas.get(row.account) || 0n) + BigInt(row.amountMinor) * factor,
      );
    };
    if (
      action === "transaction.create" ||
      action === "transaction.import" ||
      action === "transfer.create"
    ) {
      if (transactions.length + rows.length > 1000)
        throw new HttpError(400, "Use up to 1,000 saved transactions");
      if (action === "transaction.import") {
        const digest = (row: Omit<Transaction, "id">) =>
          createHash("sha256")
            .update(
              JSON.stringify([
                row.name,
                row.date,
                row.amountMinor,
                row.account,
              ]),
            )
            .digest("hex");
        const existing = new Set(transactions.map(digest));
        const seen = new Set<string>();
        if (
          rows.some((row) => {
            const hash = digest(row);
            if (existing.has(hash) || seen.has(hash)) return true;
            seen.add(hash);
            return false;
          })
        )
          throw new HttpError(
            409,
            "The reviewed import includes matching transactions. Remove duplicates before importing.",
          );
      }
      for (const row of rows) effect(row, 1n);
      const transferId =
        action === "transfer.create" ? randomUUID() : undefined;
      transactions = [
        ...transactions,
        ...rows.map((row) => ({
          id: randomUUID(),
          ...row,
          ...(action==='transaction.create'?{manualTag:true}:{}),
          ...(transferId ? { transferId } : {}),
        })),
      ];
    } else if (action === "transaction.tags") {
      const selected = new Set(ids);
      if (
        [...selected].some((id) => !transactions.some((row) => row.id === id))
      )
        throw new HttpError(409, "A selected transaction changed");
      transactions = transactions.map((row) =>
        selected.has(row.id) ? { ...row, tagId, manualTag:true, tagRuleId:undefined } : row,
      );
    } else {
      const original = transactions.find((row) => row.id === id);
      if (!original) throw new HttpError(404, "Transaction no longer exists");
      if (original.transferId && action === "transaction.update")
        throw new HttpError(
          400,
          "Delete both sides of a transfer and recreate it to change its details",
        );
      const targets = original.transferId
        ? transactions.filter((t) => t.transferId === original.transferId)
        : [original];
      for (const row of targets) effect(row, -1n);
      if (action === "transaction.remove")
        transactions = transactions.filter(
          (row) => !targets.some((t) => t.id === row.id),
        );
      else {
        effect({ ...rows[0], id }, 1n);
        transactions = transactions.map((row) =>
          row.id === id ? { ...row, ...rows[0],id,manualTag:rows[0].tagId!==row.tagId?true:row.manualTag,tagRuleId:rows[0].tagId!==row.tagId?undefined:row.tagRuleId } : row,
        );
      }
    }
    for (const [account, delta] of deltas)
      await adjust(c, owner, account, delta);
    if(action==='transaction.import')transactions=applyAutoTagRules(transactions,(await loadTags(c,owner)).rules,new Set(transactions.filter(t=>!current.transactions.some(old=>old.id===t.id)).map(t=>t.id)));
    const next = await storeLedger(
        c,
        owner,
        version,
        transactions,
        await nextBalanceSnapshots(c, owner, current.snapshots),
      ),
      result = { action, version: next };
    await c.query(
      "INSERT INTO command_receipts(user_id,key,fingerprint,result) VALUES($1,$2,$3,$4)",
      [owner, key, signature, JSON.stringify(result)],
    );
    return result;
  });
}
