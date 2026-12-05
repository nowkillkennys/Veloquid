import { forOwner } from "../db";
import { loadLedger } from "../ledger-storage";
import { loadBudgets } from "../budget-storage";
import { loadPlanner } from "../planner-storage";
import { loadPreferences } from "../preference-storage";
import { loadTags } from "../tags";
import { listMonzoStates, monzoSchemaReady } from "../monzo/storage";
import { endutePresent, loadWorkspace } from "../endute/storage";
import { consentReminders } from "../endute/consent";
import { formatMinor } from "@/lib/home/money";
import { tagMap } from "@/lib/home/spending";
import { addDays, nextPayday } from "@/lib/home/bills";
import { detectRecurring } from "@/lib/home/recurring";
import { effectivePayday } from "@/lib/bills/payday";
import { budgetProgress, budgetWindow, type Duration } from "@/lib/budgets/model";
import { pushConfigured } from "./config";
import { claimSent, prunePushSent, pushSchemaReady, releaseSent } from "./storage";
import { notify, typeAllowed, type PushMessage } from "./send";

const london = (at = new Date()) => at.toLocaleDateString("en-CA", { timeZone: "Europe/London" });
const londonHour = (at = new Date()) => Number(at.toLocaleString("en-GB", { timeZone: "Europe/London", hour: "2-digit", hour12: false }));
const money = (minor: string) => formatMinor(minor.replace("-", ""));
const trim = (s: string, n = 40) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

// Serialise per owner so a webhook burst and the hourly check cannot double-claim.
const running = new Map<string, Promise<void>>();
function exclusive(owner: string, work: () => Promise<void>) {
  const next = (running.get(owner) ?? Promise.resolve()).catch(() => {}).then(work);
  running.set(owner, next);
  return next.finally(() => { if (running.get(owner) === next) running.delete(owner); });
}

async function ready(owner: string) {
  return pushConfigured() && (await forOwner(owner, (c) => pushSchemaReady(c)));
}

/** New Monzo-imported transactions (and any budget that just went over) since the last check. The first ever run records
 * what already exists without notifying, so enabling push never replays history. Called after a Monzo refresh. */
export function notifyAfterRefresh(owner: string) {
  return exclusive(owner, async () => {
    if (!(await ready(owner))) return;
    await newTransactions(owner);
    await budgetsOver(owner);
  });
}

async function newTransactions(owner: string) {
  const found = await forOwner(owner, async (c) => {
    const ledger = await loadLedger(c, owner);
    const imported = new Set<string>();
    if (await monzoSchemaReady(c)) for (const row of await listMonzoStates(c, owner, "connection")) for (const s of row.data.sources) if (s.ledgerId) imported.add(s.ledgerId);
    if (await endutePresent(c)) for (const s of (await loadWorkspace(c, owner)).data.sources) if (s.ledgerId) imported.add(s.ledgerId);
    const since = addDays(london(), -3);
    const baseline = await claimSent(c, owner, "tx-baseline");
    const fresh = [];
    for (const t of ledger.transactions) {
      if (!imported.has(t.id) || t.date < since || t.transferId || t.bankMovement || t.excludeFromReports || BigInt(t.amountMinor) === 0n) continue;
      if (await claimSent(c, owner, "tx:" + t.id)) fresh.push(t);
    }
    await prunePushSent(c, owner);
    return { fresh: baseline ? [] : fresh, prefs: (await loadPreferences(c, owner))?.data };
  });
  if (!found.fresh.length) return;
  const hide = found.prefs?.pushHideAmounts === true, list = found.fresh;
  let body = "New transaction";
  if (list.length > 1) body = `${list.length} new transactions`;
  else if (!hide) {
    const t = list[0], out = BigInt(t.amountMinor) < 0n;
    body = `${money(t.amountMinor)} ${out ? "at" : "from"} ${trim(t.name)}`;
  }
  await notify(owner, "transactions", { title: "Veloquid", body, route: "#transactions", tag: "transactions" }, found.prefs);
}

async function budgetsOver(owner: string) {
  const found = await forOwner(owner, async (c) => {
    const [ledger, set, tags, prefs] = await Promise.all([loadLedger(c, owner), loadBudgets(c, owner), loadTags(c, owner), loadPreferences(c, owner)]);
    const today = london(), map = tagMap(tags.tags), window = budgetWindow(set.duration as Duration, set.start, today);
    const baseline = await claimSent(c, owner, "budget-baseline");
    const over = [];
    for (const b of set.budgets) {
      const p = budgetProgress(b, ledger.transactions, map, window);
      if (p.over && (await claimSent(c, owner, `budget:${b.id}:${window.start}`))) over.push({ name: b.name, spent: p.spentMinor.toString(), limit: b.limitMinor });
    }
    return { over: baseline ? [] : over, prefs: prefs?.data };
  });
  if (!found.over.length) return;
  const hide = found.prefs?.pushHideAmounts === true, many = found.over.length > 1;
  // Hidden: no budget names or amounts, on the lock screen or in the payload.
  const title = hide ? (many ? `${found.over.length} budgets are over their limits` : "A budget is over its limit") : "Budget over limit";
  const body = hide ? "Open Veloquid to see which." : many ? `${found.over.length} budgets are over their limit` : `${trim(found.over[0].name)}: ${money(found.over[0].spent)} spent of ${money(found.over[0].limit)}`;
  await notify(owner, "budgets", { title, body, route: "#budgets", tag: "budgets" }, found.prefs);
}

/** Bill-due-tomorrow and payday-tomorrow reminders. Runs from the hourly scheduler; sends once per item per day, in
 * the UK daytime (09:00-20:59) so a reminder never wakes you. */
export function dailyChecks(owner: string, now = new Date()) {
  return exclusive(owner, async () => {
    const hour = londonHour(now);
    if (hour < 9 || hour > 20 || !(await ready(owner))) return;
    const today = london(now), tomorrow = addDays(today, 1);
    const data = await forOwner(owner, async (c) => ({
      planner: await loadPlanner(c, owner), ledger: await loadLedger(c, owner), prefs: (await loadPreferences(c, owner))?.data,
    }));
    const prefs = data.prefs, hide = prefs?.pushHideAmounts === true;
    const due = data.planner.events.filter((e) => !e.paid && BigInt(e.amountMinor) < 0n && e.date === tomorrow);
    const messages: { type: "bills" | "payday" | "bankConsent"; key: string; message: PushMessage }[] = [];
    if (due.length) messages.push({ type: "bills", key: `bills:${tomorrow}:${due.map((e) => e.id).sort().join(",")}`.slice(0, 190), message: hide ? {
      title: due.length > 1 ? `${due.length} bills are due tomorrow` : "A bill is due tomorrow", body: "Open Veloquid to see which.", route: "#planner", tag: "bills" } : {
      title: due.length > 1 ? `${due.length} bills due tomorrow` : "Bill due tomorrow",
      body: due.length > 1 ? due.slice(0, 3).map((e) => trim(e.name, 24)).join(", ") : `${trim(due[0].name)} · ${money(due[0].amountMinor)}`,
      route: "#planner", tag: "bills" } });
    const recurring = detectRecurring(data.ledger.transactions, data.planner.events.map((e) => e.name));
    const payday = effectivePayday(nextPayday({ today, events: data.planner.events, recurring, after: "tomorrow" }), prefs?.payday ?? null, today, "tomorrow");
    if (payday && payday.date === tomorrow) messages.push({ type: "payday", key: `payday:${tomorrow}`, message: hide ? { title: "Reminder for tomorrow", body: "Open Veloquid for details.", route: "#dashboard", tag: "payday" } : { title: "Payday tomorrow", body: "Your payday is expected tomorrow.", route: "#dashboard", tag: "payday" } });
    const consent = await forOwner(owner, async (c) => {
      if (!(await endutePresent(c))) return [];
      const ws = (await loadWorkspace(c, owner)).data, linked = new Set(ws.mappings.map((m) => m.endAccountId));
      return ws.accounts.filter((a) => linked.has(a.id)); // reminders only for accounts Veloquid actually reads
    });
    for (const r of consentReminders(consent, today)) messages.push({ type: "bankConsent", key: r.key, message: { title: "Bank access needs renewing", body: hide ? "Open Veloquid for details." : r.body, route: "#bankconnections", tag: "bankconsent" } });
    for (const m of messages) {
      // Claim only when allowed, so turning a type on later still sends today's reminder once.
      if (!typeAllowed(prefs, m.type)) continue;
      const claimed = await forOwner(owner, (c) => claimSent(c, owner, m.key));
      // No device reached (none registered, or the push service failed): release the claim so the next hourly check retries today.
      if (claimed && !(await notify(owner, m.type, m.message, prefs))) await forOwner(owner, (c) => releaseSent(c, owner, m.key));
    }
  });
}
