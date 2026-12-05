import { loadLedger } from "./ledger-storage";
import { isDebt } from "@/lib/domain/accounts";
import { captureBalanceSnapshot } from "./balance-snapshots";
import { randomUUID } from "node:crypto";
import {
  accountKinds,
  parsePence,
  type AccountKind,
  type AccountDetails,
} from "@/lib/domain/accounts";
import { forOwner } from "./db";
import { detachLedgerAccount } from "./ledger-storage";
import { detachPlannerAccount } from "./planner-storage";
import { seal, open, fingerprint } from "./encryption";
import { HttpError, uuid, onlyFields } from "./http";
import { checkRates, checkRatesSource, RateInputError, type AccountRate } from "@/lib/domain/account-rates";
function checkedAccount(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new HttpError(400, "Invalid account details");
  const input = value as Record<string, unknown>;
  onlyFields(input, [
    "name",
    "provider",
    "kind",
    "balance",
    "included",
    "limit",
    "payment",
    "due",
    "displayType",
    "rates",
    "ratesSource",
  ]);
  const kind = input.kind as AccountKind;
  if (!accountKinds.includes(kind))
    throw new HttpError(400, "Choose an account type");
  const text = (v: unknown) => {
    if (typeof v !== "string" || !v.trim() || v.length > 80)
      throw new HttpError(
        400,
        "Account names and providers must contain 1–80 characters",
      );
    return v.trim();
  };
  const money = (v: unknown, negative = false) => {
    try {
      return parsePence(v, negative).toString();
    } catch {
      throw new HttpError(
        400,
        "Enter GBP amounts with at most two decimal places",
      );
    }
  };
  const optionalMoney = (v: unknown) =>
    v === undefined || v === null || v === "" ? null : money(v);
  if (input.included !== undefined && typeof input.included !== "boolean")
    throw new HttpError(400, "Invalid totals setting");
  let due = "";
  if (input.due !== undefined && input.due !== "") {
    if (
      typeof input.due !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(input.due) ||
      input.due.startsWith("0000") ||
      !Number.isFinite(Date.parse(input.due + "T12:00:00Z")) ||
      new Date(input.due + "T12:00:00Z").toISOString().slice(0, 10) !==
        input.due
    )
      throw new HttpError(400, "Enter a valid due date");
    due = input.due;
  }
  const displayTypes: Record<AccountKind, string[]> = {
    current: ["Current account"],
    savings: ["Savings account"],
    cash: ["Manual account", "Other account", "Cash wallet"],
    credit_card: ["Credit card"],
    catalogue: ["Catalogue / retail credit", "Store card"],
    loan: ["Loan", "Other credit account"],
    mortgage: ["Mortgage"],
  };
  if (
    input.displayType !== undefined &&
    (typeof input.displayType !== "string" ||
      !displayTypes[kind].includes(input.displayType))
  )
    throw new HttpError(400, "Choose a matching account type");
  const details: AccountDetails = {
    name: text(input.name),
    ...(input.displayType ? { displayType: input.displayType as string } : {}),
    provider: input.provider === "" ? "Manual" : text(input.provider),
    balanceMinor: money(
      input.balance,
      kind === "current" ||
        ["credit_card", "catalogue", "loan", "mortgage"].includes(kind),
    ),
    currency: "GBP",
    included: input.included !== false,
    limitMinor: optionalMoney(input.limit),
    paymentMinor: optionalMoney(input.payment),
    due,
  };
  const ratesProvided = input.rates !== undefined;
  let rates: AccountRate[] = [];
  let ratesSource: string | undefined;
  try {
    if (ratesProvided) rates = checkRates(input.rates);
    ratesSource = checkRatesSource(input.ratesSource);
  } catch (error) {
    if (error instanceof RateInputError) throw new HttpError(400, error.message);
    throw new HttpError(400, "Check the rates and fees");
  }
  if (rates.length && !isDebt(kind))
    throw new HttpError(400, "Rates and fees can only be saved for cards and loans");
  return { kind, details, ratesProvided, rates, ratesSource };
}
export async function accountCommand(
  owner: string,
  keyValue: unknown,
  input: Record<string, unknown>,
) {
  const key = uuid(keyValue),
    action = input.action;
  let rows: ReturnType<typeof checkedAccount>[] = [];
  let id = "",
    version = 0;
  if (action === "accounts.create") {
    onlyFields(input, ["action", "accounts"]);
    if (
      !Array.isArray(input.accounts) ||
      !input.accounts.length ||
      input.accounts.length > 20
    )
      throw new HttpError(400, "Choose 1–20 accounts");
    rows = input.accounts.map(checkedAccount);
  } else if (action === "account.update" || action === "account.remove") {
    onlyFields(
      input,
      action === "account.update"
        ? ["action", "id", "version", "account"]
        : ["action", "id", "version"],
    );
    id = uuid(input.id);
    if (!Number.isSafeInteger(input.version) || Number(input.version) < 1)
      throw new HttpError(400, "A current account version is required");
    version = Number(input.version);
    if (action === "account.update") rows = [checkedAccount(input.account)];
  } else throw new HttpError(400, "Unknown account action");
  const signature = fingerprint({ action, owner, id, version, rows });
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
          "The original save has different details. Resolve it before saving another change.",
        );
      return prior.result;
    }
    const ids: string[] = [];
    if (action === "accounts.create") {
      for (const { kind, details, rates, ratesSource } of rows) {
        if (rates.length && isDebt(kind)) {
          details.rates = rates;
          if (ratesSource) details.ratesSource = ratesSource;
          details.ratesConfirmedAt = new Date().toISOString();
        }
        const newId = randomUUID();
        const payload = seal(
          details,
          `veloquid:accounts:v1:${owner}:${newId}:${kind}:1`,
        );
        await c.query(
          "INSERT INTO accounts(id,user_id,kind,payload) VALUES($1,$2,$3,$4)",
          [newId, owner, kind, JSON.stringify(payload)],
        );
        ids.push(newId);
      }
    } else {
      const row = (
        await c.query(
          "SELECT version,kind,payload FROM accounts WHERE user_id=$1 AND id=$2 FOR UPDATE",
          [owner, id],
        )
      ).rows[0];
      if (!row) throw new HttpError(404, "Account no longer exists");
      if (row.version !== version)
        throw new HttpError(
          409,
          "Account changed. Reload before making this change.",
        );
      if (action === "account.remove") {
        await (await import("./banking/service")).assertAccountUnlinked(c, owner, id);
        await (await import("./monzo/imports")).assertMonzoAccountUnlinked(c, owner, id);
        await (await import("./endute/guard")).assertEnduteAccountUnlinked(c, owner, id);
        await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
          "planning:" + owner,
        ]);
        await detachLedgerAccount(c, owner, id);
        await detachPlannerAccount(c, owner, id);
        await c.query("DELETE FROM accounts WHERE user_id=$1 AND id=$2", [
          owner,
          id,
        ]);
      } else {
        const { kind, details, ratesProvided, rates, ratesSource } = rows[0];
        const previous = open<AccountDetails>(
          row.payload,
          `veloquid:accounts:v1:${owner}:${id}:${row.kind}:${version}`,
        );
        if(kind!==row.kind){await (await import("./banking/service")).assertAccountUnlinked(c,owner,id);await (await import("./monzo/imports")).assertMonzoAccountUnlinked(c,owner,id);await (await import("./endute/guard")).assertEnduteAccountUnlinked(c,owner,id);}
        const signed = (value: string, type: AccountKind) =>
          isDebt(type) ? -BigInt(value) : BigInt(value);
        if (
          signed(details.balanceMinor, kind) !==
          signed(previous.balanceMinor, row.kind)
        ) {
          const ledger = await loadLedger(c, owner);
          details.ledgerAnchorIds = ledger.transactions
            .filter((t) => t.account === id && t.affectsBalance)
            .map((t) => t.id);
        } else {
          if (previous.statementAsOf)
            details.statementAsOf = previous.statementAsOf;
          if (previous.ledgerAnchorIds)
            details.ledgerAnchorIds = previous.ledgerAnchorIds;
        }
        if (ratesProvided) {
          if (rates.length && isDebt(kind)) {
            details.rates = rates;
            if (ratesSource) details.ratesSource = ratesSource;
            details.ratesConfirmedAt = new Date().toISOString();
          }
        } else if (isDebt(kind) && previous.rates?.length) {
          details.rates = previous.rates;
          if (previous.ratesSource) details.ratesSource = previous.ratesSource;
          if (previous.ratesConfirmedAt) details.ratesConfirmedAt = previous.ratesConfirmedAt;
        }
        if(previous.parentAccountId)details.parentAccountId=previous.parentAccountId;
        if(previous.balanceType&&details.balanceMinor===previous.balanceMinor&&kind===row.kind){details.balanceType=previous.balanceType;details.balanceObservedAt=previous.balanceObservedAt;}
        const next = version + 1,
          payload = seal(
            details,
            `veloquid:accounts:v1:${owner}:${id}:${kind}:${next}`,
          );
        await c.query(
          "UPDATE accounts SET kind=$3,payload=$4,version=$5 WHERE user_id=$1 AND id=$2",
          [owner, id, kind, JSON.stringify(payload), next],
        );
        ids.push(id);
      }
    }
    await captureBalanceSnapshot(c, owner);
    const result = { action, ids };
    await c.query(
      "INSERT INTO command_receipts(user_id,key,fingerprint,result) VALUES($1,$2,$3,$4)",
      [owner, key, signature, JSON.stringify(result)],
    );
    return result;
  });
}
