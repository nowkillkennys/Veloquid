import { randomUUID } from "node:crypto";
import { forOwner } from "./db";
import { fingerprint } from "./encryption";
import { HttpError, onlyFields, uuid } from "./http";
import { parsePence } from "@/lib/domain/accounts";
import { readAccountsWithin } from "./accounts";
import { loadPlanner, storePlanner } from "./planner-storage";
export async function readPlanner(owner: string) {
  return forOwner(owner, async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
      "accounts:" + owner,
    ]);
    const accounts = await readAccountsWithin(c, owner),
      data = await loadPlanner(c, owner);
    return {
      ...data,
      selectedAccounts: data.version
        ? data.selectedAccounts
        : accounts.map((a) => a.id),
      accounts,
    };
  });
}
function date(value: unknown): string {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number(value.slice(0, 4)) < 1900 ||
    !Number.isFinite(Date.parse(value + "T12:00:00Z")) ||
    new Date(value + "T12:00:00Z").toISOString().slice(0, 10) !== value
  )
    throw new HttpError(400, "Enter a valid date from 1900 to 9999");
  return value;
}
function offset(value: string, days: number) {
  return date(
    new Date(Date.parse(value + "T12:00:00Z") + days * 86400000)
      .toISOString()
      .slice(0, 10),
  );
}
function month(value: string, months: number) {
  const [year, m, day] = value.split("-").map(Number),
    target = new Date(Date.UTC(year, m - 1 + months, 1, 12));
  const last = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0, 12),
  ).getUTCDate();
  target.setUTCDate(Math.min(day, last));
  return date(target.toISOString().slice(0, 10));
}
function details(value: unknown, create: boolean) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new HttpError(400, "Invalid prediction");
  const input = value as Record<string, unknown>;
  onlyFields(
    input,
    create
      ? [
          "name",
          "amount",
          "date",
          "account",
          "frequency",
          "interval",
          "count",
          "weekdays",
          "end",
        ]
      : ["name", "amount", "date", "account"],
  );
  if (
    typeof input.name !== "string" ||
    !input.name.trim() ||
    input.name.length > 60
  )
    throw new HttpError(400, "Enter a prediction name with 1–60 characters");
  let amountMinor: string;
  try {
    const amount = parsePence(input.amount, true);
    if (amount === 0n || amount > 100000000n || amount < -100000000n)
      throw new Error();
    amountMinor = amount.toString();
  } catch {
    throw new HttpError(
      400,
      "Enter a nonzero GBP amount up to £1,000,000 with at most two decimal places",
    );
  }
  const common = {
    name: input.name.trim(),
    amountMinor,
    date: date(input.date),
    account: uuid(input.account),
  };
  if (!create)
    return {
      ...common,
      frequency: "One-off",
      interval: 1,
      count: 1,
      weekdays: [] as number[],
      end: "",
    };
  if (
    typeof input.frequency !== "string" ||
    !["One-off", "Daily", "Weekly", "Monthly", "Yearly"].includes(
      input.frequency,
    )
  )
    throw new HttpError(400, "Choose a prediction frequency");
  if (
    !Number.isInteger(input.interval) ||
    Number(input.interval) < 1 ||
    Number(input.interval) > 12 ||
    !Number.isInteger(input.count) ||
    Number(input.count) < 1 ||
    Number(input.count) > 24
  )
    throw new HttpError(400, "Use an interval of 1–12 and 1–24 occurrences");
  if (
    !Array.isArray(input.weekdays) ||
    input.weekdays.length > 7 ||
    input.weekdays.some(
      (day) => !Number.isInteger(day) || day < 0 || day > 6,
    ) ||
    new Set(input.weekdays).size !== input.weekdays.length
  )
    throw new HttpError(400, "Choose valid repeat days");
  const end = input.end === "" ? "" : date(input.end);
  if (end && end < common.date)
    throw new HttpError(400, "Series end must be on or after its start");
  return {
    ...common,
    frequency: input.frequency,
    interval: Number(input.interval),
    count: input.frequency === "One-off" ? 1 : Number(input.count),
    weekdays: [...(input.weekdays as number[])].sort((a, b) => a - b),
    end,
  };
}
function occurrences(input: ReturnType<typeof details>) {
  const rows: string[] = [];
  if (input.frequency === "Weekly" && input.weekdays.length) {
    for (let step = 0; step < 3650 && rows.length < input.count; step++) {
      const candidate = offset(input.date, step);
      if (
        Math.floor(step / 7) % input.interval === 0 &&
        input.weekdays.includes(new Date(candidate + "T12:00:00Z").getUTCDay())
      )
        rows.push(candidate);
    }
  } else
    for (let n = 0; n < input.count; n++)
      rows.push(
        input.frequency === "Monthly"
          ? month(input.date, n * input.interval)
          : input.frequency === "Yearly"
            ? month(input.date, n * input.interval * 12)
            : offset(
                input.date,
                n * input.interval * (input.frequency === "Weekly" ? 7 : 1),
              ),
      );
  const kept = input.end ? rows.filter((value) => value <= input.end) : rows;
  if (!kept.length)
    throw new HttpError(400, "No occurrences fall within this series");
  return kept;
}
export async function plannerCommand(
  owner: string,
  keyValue: unknown,
  input: Record<string, unknown>,
) {
  const key = uuid(keyValue),
    action = input.action;
  if (!Number.isSafeInteger(input.version) || Number(input.version) < 0)
    throw new HttpError(400, "A current planner version is required");
  const version = Number(input.version);
  let id = "",
    scope = "one",
    data: ReturnType<typeof details> | null = null,
    paid: boolean | null = null,
    selection: string[] | null = null;
  if (action === "prediction.create" || action === "prediction.update") {
    onlyFields(
      input,
      action === "prediction.create"
        ? ["action", "version", "details"]
        : ["action", "version", "id", "scope", "details"],
    );
    data = details(input.details, action === "prediction.create");
  } else if (action === "prediction.remove")
    onlyFields(input, ["action", "version", "id", "scope"]);
  else if (action === "prediction.paid") {
    onlyFields(input, ["action", "version", "id", "paid"]);
    if (typeof input.paid !== "boolean")
      throw new HttpError(400, "Invalid paid marker");
    paid = input.paid;
  } else if (action === "planner.selection") {
    onlyFields(input, ["action", "version", "accounts"]);
    if (!Array.isArray(input.accounts) || input.accounts.length > 200)
      throw new HttpError(400, "Choose up to 200 accounts");
    selection = input.accounts.map(uuid);
    if (new Set(selection).size !== selection.length)
      throw new HttpError(400, "Duplicate account selection");
  } else throw new HttpError(400, "Unknown planner action");
  if (action !== "prediction.create" && action !== "planner.selection")
    id = uuid(input.id);
  if (action === "prediction.update" || action === "prediction.remove") {
    if (
      typeof input.scope !== "string" ||
      !["one", "following", "all"].includes(input.scope)
    )
      throw new HttpError(400, "Choose a series scope");
    scope = input.scope;
  }
  const signature = fingerprint({
    owner,
    action,
    version,
    id,
    scope,
    data,
    paid,
    selection,
  });
  return forOwner(owner, async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
      "accounts:" + owner,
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
          "The earlier planner save has different details. Reload before saving again.",
        );
      return receipt.result;
    }
    const current = await loadPlanner(c, owner);
    if (current.version !== version)
      throw new HttpError(
        409,
        "Planner or linked accounts changed. Reload before saving again.",
      );
    const owned = new Set(
      (
        await c.query("SELECT id FROM accounts WHERE user_id=$1", [owner])
      ).rows.map((row) => row.id as string),
    );
    if (
      (data && !owned.has(data.account)) ||
      selection?.some((account) => !owned.has(account))
    )
      throw new HttpError(
        409,
        "Choose an existing account in this workspace. Reload to refresh accounts.",
      );
    let rows = current.events,
      selectedAccounts = current.version
        ? current.selectedAccounts
        : [...owned];
    if (action === "prediction.create" && data) {
      const days = occurrences(data);
      if (rows.length + days.length > 240)
        throw new HttpError(400, "Use up to 240 saved predictions");
      const seriesId = days.length > 1 ? randomUUID() : null;
      rows = [
        ...rows,
        ...days.map((day) => ({
          id: randomUUID(),
          name: data.name,
          amountMinor: data.amountMinor,
          date: day,
          account: data.account,
          frequency: data.frequency,
          interval: data.interval,
          seriesId,
          paid: false,
        })),
      ];
    } else if (action === "planner.selection" && selection)
      selectedAccounts = selection;
    else {
      const event = rows.find((row) => row.id === id);
      if (!event) throw new HttpError(404, "Prediction no longer exists");
      const applies = (row: typeof event) =>
        row.id === id ||
        (scope !== "one" &&
          event.seriesId !== null &&
          row.seriesId === event.seriesId &&
          (scope === "all" || row.date >= event.date));
      if (action === "prediction.remove")
        rows = rows.filter((row) => !applies(row));
      else if (action === "prediction.paid")
        rows = rows.map((row) =>
          row.id === id ? { ...row, paid: paid! } : row,
        );
      else if (data) {
        const delta =
          (Date.parse(data.date + "T12:00:00Z") -
            Date.parse(event.date + "T12:00:00Z")) /
          86400000;
        rows = rows.map((row) =>
          applies(row)
            ? {
                ...row,
                name: data.name,
                amountMinor: data.amountMinor,
                account: data.account,
                date: offset(row.date, delta),
              }
            : row,
        );
      }
    }
    const next = await storePlanner(c, owner, version, {
        events: rows,
        selectedAccounts,
      }),
      result = { action, version: next };
    await c.query(
      "INSERT INTO command_receipts(user_id,key,fingerprint,result) VALUES($1,$2,$3,$4)",
      [owner, key, signature, JSON.stringify(result)],
    );
    return result;
  });
}
