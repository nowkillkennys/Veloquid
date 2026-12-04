import { forOwner } from "./db";
import { fingerprint } from "./encryption";
import { HttpError, onlyFields, uuid } from "./http";
import { loadTags, builtinTagIds } from "./tags";
import {
  loadPreferences,
  storePreferences,
  type Preferences,
} from "./preference-storage";
export async function readPreferences(owner: string) {
  return forOwner(owner, async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
      "planning:" + owner,
    ]);
    const current = await loadPreferences(c, owner);
    if (current) return current;
    const tags = await loadTags(c, owner);
    return {
      version: 0,
      data: {
        view: "auto",
        hidden: false,
        launchQuickView: true,
        notifications: false,
        billReminders: true,
        productEmails: false,
        researchEmails: false,
        reportGrouping: "Monthly",
        viewMonth: new Date().toISOString().slice(0, 7),
        dashboardTagIds: [...builtinTagIds, ...tags.tags.map((t) => t.id)],
        includeCredits: false,
        institutions: [],
        feedback: "",
      } as Preferences,
    };
  });
}
const PAYDAY_FREQUENCIES = ["weekly", "fourweekly", "monthly", "lastworkingday"];
function checkedPayday(value: unknown) {
  const bad = () => new HttpError(400, "Invalid payday setting");
  if (!value || typeof value !== "object" || Array.isArray(value)) throw bad();
  const p = value as Record<string, unknown>;
  onlyFields(p, ["mode", "next", "frequency"]);
  if (p.mode !== "auto" && p.mode !== "manual") throw bad();
  if (typeof p.frequency !== "string" || !PAYDAY_FREQUENCIES.includes(p.frequency)) throw new HttpError(400, "Choose a valid payday frequency");
  if (typeof p.next !== "string") throw bad();
  if (p.mode === "auto" ? p.next !== "" : !/^\d{4}-\d{2}-\d{2}$/.test(p.next) || Number(p.next.slice(0, 4)) < 2000 || !Number.isFinite(Date.parse(p.next + "T12:00:00Z")) || new Date(p.next + "T12:00:00Z").toISOString().slice(0, 10) !== p.next)
    throw new HttpError(400, p.mode === "auto" ? "Automatic payday takes no date" : "Enter a valid payday date from 2000");
  return { mode: p.mode, next: p.next, frequency: p.frequency };
}
export const MONEY_PROFILE_MAX = 2000;
function checkedProfile(value: unknown) {
  const bad = () => new HttpError(400, "Invalid money profile");
  if (!value || typeof value !== "object" || Array.isArray(value)) throw bad();
  const p = value as Record<string, unknown>;
  onlyFields(p, ["notes", "updatedAt", "aiWritten", "previousNotes"]);
  if (typeof p.notes !== "string" || p.notes.length > MONEY_PROFILE_MAX) throw new HttpError(400, "Use up to 2,000 characters for your money profile");
  if (typeof p.updatedAt !== "string" || !Number.isFinite(Date.parse(p.updatedAt)) || new Date(p.updatedAt).toISOString() !== p.updatedAt) throw bad();
  if (p.aiWritten !== undefined && typeof p.aiWritten !== "boolean") throw bad();
  if (p.previousNotes !== undefined && (typeof p.previousNotes !== "string" || p.previousNotes.length > MONEY_PROFILE_MAX)) throw bad();
  return { notes: p.notes, updatedAt: p.updatedAt, ...(p.aiWritten === undefined ? {} : { aiWritten: p.aiWritten }), ...(p.previousNotes === undefined ? {} : { previousNotes: p.previousNotes }) };
}
function checked(value: unknown): Preferences {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new HttpError(400, "Invalid preferences");
  const data = value as Record<string, unknown>;
  onlyFields(data, [
    "view",
    "hidden",
    "launchQuickView",
    "notifications",
    "billReminders",
    "productEmails",
    "researchEmails",
    "reportGrouping",
    "viewMonth",
    "dashboardTagIds",
    "includeCredits",
    "institutions",
    "feedback",
    "payday",
    "automaticAi",
    "moneyProfile",
    "moneyProfileLocked",
    "pushTypes",
    "pushHideAmounts",
  ]);
  if (
    typeof data.view !== "string" ||
    !["auto", "desktop", "phone"].includes(data.view) ||
    typeof data.reportGrouping !== "string" ||
    !["Monthly", "Quarterly", "Half-yearly", "Yearly"].includes(
      data.reportGrouping,
    ) ||
    typeof data.viewMonth !== "string" ||
    !/^\d{4}-(0[1-9]|1[0-2])$/.test(data.viewMonth) ||
    Number(data.viewMonth.slice(0, 4)) < 1900 ||
    Number(data.viewMonth.slice(0, 4)) > 9998
  )
    throw new HttpError(400, "Invalid display or reporting preference");
  for (const key of [
    "hidden",
    "launchQuickView",
    "notifications",
    "billReminders",
    "productEmails",
    "researchEmails",
    "includeCredits",
  ])
    if (typeof data[key] !== "boolean")
      throw new HttpError(400, "Invalid preference switch");
  if (
    !Array.isArray(data.dashboardTagIds) ||
    data.dashboardTagIds.length > 33 ||
    data.dashboardTagIds.some((id) => typeof id !== "string") ||
    new Set(data.dashboardTagIds).size !== data.dashboardTagIds.length
  )
    throw new HttpError(400, "Choose available dashboard tags");
  if (typeof data.feedback !== "string" || data.feedback.length > 2000)
    throw new HttpError(
      400,
      "Use up to 2,000 characters for your local feedback draft",
    );
  if (!Array.isArray(data.institutions) || data.institutions.length > 50)
    throw new HttpError(400, "Use up to 50 custom institutions");
  const names = new Set<string>(),
    ids = new Set<string>();
  const institutions = data.institutions.map((value) => {
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw new HttpError(400, "Invalid institution");
    const row = value as Record<string, unknown>;
    onlyFields(row, ["id", "name", "kind"]);
    const id = uuid(row.id);
    if (
      ids.has(id) ||
      typeof row.name !== "string" ||
      !row.name.trim() ||
      row.name.length > 80 ||
      typeof row.kind !== "string" ||
      !["bank", "card", "catalogue", "savings", "other"].includes(row.kind)
    )
      throw new HttpError(400, "Invalid institution");
    const name = row.name.trim();
    if (names.has(name.toLowerCase()))
      throw new HttpError(400, "Institution names must be unique");
    names.add(name.toLowerCase());
    ids.add(id);
    return { id, name, kind: row.kind };
  });
  if (data.payday !== undefined) data.payday = checkedPayday(data.payday);
  if (data.automaticAi !== undefined && typeof data.automaticAi !== "boolean")
    throw new HttpError(400, "Invalid automatic AI setting");
  if (data.moneyProfile !== undefined) data.moneyProfile = checkedProfile(data.moneyProfile);
  if (data.moneyProfileLocked !== undefined && typeof data.moneyProfileLocked !== "boolean")
    throw new HttpError(400, "Invalid money profile lock setting");
  if (data.pushTypes !== undefined) {
    const t = data.pushTypes as Record<string, unknown>;
    if (!t || typeof t !== "object" || Array.isArray(t)) throw new HttpError(400, "Invalid notification types");
    onlyFields(t, ["transactions", "bills", "payday", "budgets", "bankConsent"]);
    for (const k of ["transactions", "bills", "payday", "budgets"]) if (typeof t[k] !== "boolean") throw new HttpError(400, "Invalid notification types");
    // bankConsent (bank access renewal reminders) is optional so existing saved choices stay valid; absent = on.
    if (t.bankConsent !== undefined && typeof t.bankConsent !== "boolean") throw new HttpError(400, "Invalid notification types");
    data.pushTypes = { transactions: t.transactions, bills: t.bills, payday: t.payday, budgets: t.budgets, ...(t.bankConsent !== undefined ? { bankConsent: t.bankConsent } : {}) };
  }
  if (data.pushHideAmounts !== undefined && typeof data.pushHideAmounts !== "boolean")
    throw new HttpError(400, "Invalid notification amount setting");
  return { ...data, institutions } as unknown as Preferences;
}
export async function savePreferences(
  owner: string,
  keyValue: unknown,
  input: Record<string, unknown>,
) {
  onlyFields(input, ["version", "data"]);
  const key = uuid(keyValue);
  if (!Number.isSafeInteger(input.version) || Number(input.version) < 0)
    throw new HttpError(400, "A current preference version is required");
  const version = Number(input.version),
    data = checked(input.data),
    signature = fingerprint({
      action: "preferences.save",
      owner,
      version,
      data,
    });
  return forOwner(owner, async (c) => {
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
          "The earlier preference save has different details. Reload before saving again.",
        );
      return receipt.result;
    }
    const current = await loadPreferences(c, owner);
    if ((current?.version || 0) !== version)
      throw new HttpError(
        409,
        "Preferences changed in another tab. Reload before saving again.",
      );
    const tags = await loadTags(c, owner),
      allowed = new Set([...builtinTagIds, ...tags.tags.map((t) => t.id)]);
    if (data.dashboardTagIds.some((id) => !allowed.has(id)))
      throw new HttpError(
        409,
        "A selected tag changed. Reload before saving again.",
      );
    const next = await storePreferences(c, owner, version, data),
      result = { action: "preferences.save", version: next };
    await c.query(
      "INSERT INTO command_receipts(user_id,key,fingerprint,result) VALUES($1,$2,$3,$4)",
      [owner, key, signature, JSON.stringify(result)],
    );
    return result;
  });
}
