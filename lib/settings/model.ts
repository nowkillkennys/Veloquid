import type { PlannerEvent } from "../home/types";

/** Hashes rendered by the React settings family (the ☰ "Settings & security" and "Profile questions" entries). */
export const SETTINGS_ROUTES = [
  "settings", "accountsettings", "authpreview", "loginsettings", "securitypreview", "subscriptions", "notifications",
  "communications", "dashboardoptions", "about", "support", "help", "profile", "profilewizard", "aisettings",
] as const;
export type SettingsRoute = (typeof SETTINGS_ROUTES)[number];
export const isSettingsRoute = (name: string): name is SettingsRoute => (SETTINGS_ROUTES as readonly string[]).includes(name);

export const HUB_LINKS: readonly { hash: string; label: string; hint: string; group: string }[] = [
  { hash: "#accountsettings", label: "My account", hint: "Sign out and session information", group: "Account and security" },
  { hash: "#loginsettings", label: "Login", hint: "Change your password", group: "Account and security" },
  { hash: "#securitypreview", label: "Connection and security status", hint: "What is and isn't configured", group: "Account and security" },
  { hash: "#profile", label: "Profile", hint: "Your name and optional answers", group: "About you" },
  { hash: "#profilewizard", label: "Profile questions", hint: "Answer step by step; every question is optional", group: "About you" },
  { hash: "#notifications", label: "Notifications", hint: "Reminders and push alerts on your devices", group: "Preferences" },
  { hash: "#communications", label: "Communication preferences", hint: "Saved preferences; delivery is not configured", group: "Preferences" },
  { hash: "#aisettings", label: "Insights & AI", hint: "Automatic AI switch, what is sent and your allowance", group: "Preferences" },
  { hash: "#dashboardoptions", label: "Dashboard options", hint: "Categories and credits on Home", group: "Preferences" },
  { hash: "#subscriptions", label: "Subscriptions & recurring bills", hint: "Your saved planner series", group: "Preferences" },
  { hash: "#help", label: "Quick tips", hint: "Short guides to each screen", group: "Help" },
  { hash: "#support", label: "Feedback & support", hint: "Keep a private feedback draft", group: "Help" },
  { hash: "#about", label: "About", hint: "What Veloquid is", group: "Help" },
];

export const SETTINGS_NOTE = "Profile and preferences are saved. Bank feeds and external notification delivery are not configured.";
export const DELIVERY_NOTE = "Preferences are saved in this workspace. No external notifications, invitations or emails are sent.";
export const DELIVERY_HINT = "Saved preference; delivery is not configured";
export const PREFS_SAVED = "Preferences saved. No external notification or message was sent.";

export const HELP_TOPICS: readonly { key: string; name: string; title: string; text: string }[] = [
  { key: "dashboard", name: "Dashboard", title: "Tap to see transactions", text: "Tap a spending category to see its total. Select View Transactions to open the records for that category. Dashboard Options lets you choose categories for the chart." },
  { key: "transactions", name: "Transactions", title: "Tag your transactions", text: "Open a transaction to change its tag or details. Use the selection boxes to tag several records together. Filters allow account, tag, date and incoming/outgoing selections." },
  { key: "budgets", name: "Budgets", title: "Tap to see transactions", text: "Budget spending follows saved outgoing transactions with the selected tags and saved period settings. Internal transfers and incoming refunds are excluded from gross spending." },
  { key: "planner", name: "Planner", title: "Planner", text: "Saved bills project recorded balances for 30 days. Overdue bills are included on day one. Paid markers do not make payments. Series edits can apply to one, following or all occurrences." },
];
export const helpTarget = (key: string) => "#" + (key === "dashboard" ? "dashboard" : key);

/** Why a password change can't be sent yet, or null. The server enforces the same 12–128 rule and re-checks everything. */
export function passwordProblem(current: string, next: string, confirm: string): string | null {
  if (next !== confirm) return "New passwords do not match.";
  if (!current) return "Enter your current password.";
  if (next.length < 12 || next.length > 128 || next === current) return "Use a different new password with 12–128 characters";
  return null;
}

/** Unpaid planner events due within seven days (overdue included), soonest first: the in-app reminders. */
export function dueReminders(events: PlannerEvent[], today: string, days = 7): PlannerEvent[] {
  const end = new Date(new Date(today + "T12:00:00Z").getTime() + days * 86400000).toISOString().slice(0, 10);
  return events.filter((e) => !e.paid && e.date <= end).sort((a, b) => a.date.localeCompare(b.date));
}

export interface SubscriptionSeries { id: string; name: string; frequency: string; amountMinor: string; next: string; allPaid: boolean }
/** One row per saved recurring series: the next unpaid occurrence, or the last when all are marked paid. */
export function subscriptionSeries(events: PlannerEvent[]): SubscriptionSeries[] {
  const groups = new Map<string, PlannerEvent[]>();
  for (const e of events) {
    if (!e.frequency || e.frequency === "One-off") continue;
    const id = e.seriesId || e.id;
    groups.set(id, [...(groups.get(id) ?? []), e]);
  }
  return [...groups.entries()].map(([id, rows]) => {
    const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
    const next = sorted.find((r) => !r.paid) ?? sorted[sorted.length - 1];
    return { id, name: next.name, frequency: next.frequency ?? "", amountMinor: next.amountMinor, next: next.date, allPaid: !sorted.some((r) => !r.paid) };
  });
}

/** Dashboard Options: "Toggle all" selects everything unless everything is already selected. */
export function toggleAll(all: string[], selected: string[]): string[] {
  return all.every((id) => selected.includes(id)) ? [] : [...all];
}
/** Selected ids in the order of the tag list, limited to tags that exist (the server rejects unknown ids). */
export function orderedSelection(all: string[], selected: Iterable<string>): string[] {
  const set = new Set(selected);
  return all.filter((id) => set.has(id));
}

export interface ProfileForm { firstName: string; pronoun: string; salary: string; goal: string }
export const EMPTY_PROFILE: ProfileForm = { firstName: "", pronoun: "", salary: "", goal: "" };
export const PRONOUNS = ["He", "She", "Zhe (They)"] as const;
export const GOALS = ["Reduce my spending", "Save money", "Control my finances", "Other goal"] as const;
export const SALARY_ERROR = "Enter a yearly salary from £0 to £10,000,000 with at most two decimal places, or skip.";

/** Stored pence (as a string) to the plain decimal shown in the salary field. */
export function decimal(minor: string | null): string {
  if (minor === null) return "";
  const value = BigInt(minor);
  return `${value / 100n}.${String(value % 100n).padStart(2, "0")}`;
}
export function salaryValid(value: string): boolean {
  return value === "" || (/^(0|[1-9]\d{0,7})(\.\d{1,2})?$/.test(value) && Number(value) <= 10000000);
}
export function profileFromServer(p: { firstName: string; pronoun: string; salaryMinor: string | null; goal: string } | null): ProfileForm {
  return p ? { firstName: p.firstName, pronoun: p.pronoun, salary: decimal(p.salaryMinor), goal: p.goal } : { ...EMPTY_PROFILE };
}
export const WIZARD_FIELDS = ["firstName", "pronoun", "salary", "goal"] as const;
export const WIZARD_COPY = ["Hi, nice to meet you!", "I prefer the pronoun…", "My yearly salary is approximately…", "My goal is to…"] as const;
/** Applies one wizard answer (or a skip, which clears just that answer) and reports the first problem. */
export function wizardAnswer(form: ProfileForm, step: number, raw: string, skip: boolean): { form: ProfileForm; error: string | null } {
  const key = WIZARD_FIELDS[step], value = skip ? "" : raw.trim();
  if (key === "salary" && !salaryValid(value)) return { form, error: SALARY_ERROR };
  return { form: { ...form, [key]: value }, error: null };
}
/** The profile fields the server accepts: `salary` is a decimal string, never a number. */
export const profileBody = (p: ProfileForm) => ({ firstName: p.firstName.trim(), pronoun: p.pronoun, salary: p.salary, goal: p.goal });

/** Notifications screen copy: push delivery is optional per server (see the device card), email is never sent. */
export const NOTIFY_SWITCH_HINT = "Saved preference. Alerts reach a device only after you enable it below";
export const NOTIFY_NOTE = "Preferences are saved in this workspace. Veloquid sends no emails; push alerts go only to devices you enable below, when this server has push set up. Signing out of all devices or changing your password turns them off on every device.";
