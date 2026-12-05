// Single source of truth for the redesign's navigation (spec §1).
// Stage 0 drives the legacy renderer, whose screens are location.hash routes.
export type TabKey = "home" | "accounts" | "spending" | "bills";
export type IconKey =
  | "home" | "accounts" | "spending" | "bills" | "ask" | "menu" | "search"
  | "connections" | "statements" | "tags" | "merchants" | "insights"
  | "settings" | "help" | "signout";
export interface NavLink { label: string; hash: string; icon?: IconKey; hint?: string; group?: string }
export interface Tab { key: TabKey; label: string; icon: IconKey; hash: string; peek: NavLink[] }

export const TABS: readonly Tab[] = [
  { key: "home", label: "Home", icon: "home", hash: "#dashboard", peek: [] },
  { key: "accounts", label: "Accounts", icon: "accounts", hash: "#accounts", peek: [
    { label: "All accounts", hash: "#accounts" },
    { label: "Add an account", hash: "#bankstart" },
    { label: "Monzo", hash: "#monzodirect" },
  ] },
  { key: "spending", label: "Spending", icon: "spending", hash: "#transactions", peek: [
    { label: "All transactions", hash: "#transactions" },
    { label: "Sort uncategorised", hash: "#quicktag" },
    { label: "Budgets", hash: "#budgets" },
    { label: "Spend report", hash: "#reports" },
  ] },
  { key: "bills", label: "Bills", icon: "bills", hash: "#planner", peek: [
    { label: "Upcoming & recurring", hash: "#planner" },
    { label: "Suggested repeating payments", hash: "#suggestions" },
    { label: "Money insights & debt planner", hash: "#insights" },
  ] },
];

export const EVERYTHING_ELSE: readonly NavLink[] = [
  { label: "Search transactions", hash: "#transactions", icon: "search", group: "Money", hint: "Find any saved payment" },
  { label: "Statements", hash: "#statementplaceholder", icon: "statements", group: "Money", hint: "Import a PDF and review it before saving" },
  { label: "Tags & rules", hash: "#tags", icon: "tags", group: "Money", hint: "Categories and automatic tagging" },
  { label: "Merchants", hash: "#merchants", icon: "merchants", group: "Money", hint: "Where your money goes, by name" },
  { label: "Bank connections & Monzo", hash: "#bankconnections", icon: "connections", group: "Connections", hint: "Monzo and bank feed status" },
  { label: "Insights & AI", hash: "#aisettings", icon: "insights", group: "You", hint: "Automatic AI switch and what is sent" },
  { label: "Settings & security", hash: "#settings", icon: "settings", group: "You", hint: "Profile, notifications, password and sessions" },
  { label: "Profile questions", hash: "#profilewizard", icon: "settings", group: "You", hint: "Four optional questions" },
  { label: "Quick tips", hash: "#help", icon: "help", group: "Help", hint: "Short guides to each screen" },
  { label: "Feedback & support", hash: "#support", icon: "help", group: "Help", hint: "Keep a private feedback draft" },
  { label: "Sign out", hash: "", icon: "signout" },
];

const TAB_OF: Record<string, TabKey> = {
  dashboard: "home", quickview: "home", dashboardoptions: "home",
  accounts: "accounts", accountdetail: "accounts", bankstart: "accounts", addaccount: "accounts",
  bankmanual: "accounts", connectionmethod: "accounts", bankhandoff: "accounts", bankpreview: "accounts",
  bankreview: "accounts", bankcomplete: "accounts", catalogentry: "accounts", monzodirect: "accounts", bankconnections: "accounts", endute: "accounts",
  statementplaceholder: "accounts",
  transactions: "spending", transactiondetail: "spending", quicktag: "spending", budgets: "spending", budgetdetail: "spending", reports: "spending",
  merchants: "spending", tags: "spending", tagrules: "spending",
  planner: "bills", predictions: "bills", predictionoptions: "bills", plannersettings: "bills",
  suggestions: "bills", insights: "bills",
};

// Legacy More-screen routes dropped on purpose (spec-approved). reportwelcome and
// connectionstatus are not listed: they redirect to reachable screens.
export const APPROVED_REMOVALS: readonly string[] = ["onboarding", "feedbackpreview"];

const REDIRECTS: Record<string, { hash: string; openMenu: boolean }> = {
  more: { hash: "#dashboard", openMenu: true },
  // Quick View redirects to Home (budget progress shows under Where it went; six-month figures are in the Spend report).
  quickview: { hash: "#dashboard", openMenu: false },
  onboarding: { hash: "#dashboard", openMenu: false },
  feedbackpreview: { hash: "#dashboard", openMenu: false },
  reportwelcome: { hash: "#reports", openMenu: false },
  connectionstatus: { hash: "#bankconnections", openMenu: false },
  // Predictions are managed in sheets inside the Bills screen.
  predictions: { hash: "#planner", openMenu: false },
  predictionoptions: { hash: "#planner", openMenu: false },
  plannersettings: { hash: "#planner", openMenu: false },
  existingprediction: { hash: "#planner", openMenu: false },
  // The legacy add-account wizard steps are one React screen (catalogue, manual form and custom institutions).
  ...Object.fromEntries(["addaccount", "bankpreview", "accounttype", "connectionmethod", "bankpermissions", "bankhandoff", "bankreturn", "bankdiscovery", "bankmatching", "bankmanual", "bankreview", "bankcomplete", "catalogentry"].map((h) => [h, { hash: "#bankstart", openMenu: false }])),
  // Example budgets are a sheet on Budgets; the legacy budget option/settings pages are gone.
  budgetoptions: { hash: "#budgets", openMenu: false },
  presetbudgets: { hash: "#budgets", openMenu: false },
  budgetsettings: { hash: "#budgets", openMenu: false },
};

export function normaliseHash(hash: string): string {
  const name = hash.replace(/^#/, "").split(/[/?&]/)[0].toLowerCase();
  return "#" + (name || "dashboard");
}
export function tabForHash(hash: string): TabKey | null {
  return TAB_OF[normaliseHash(hash).slice(1)] ?? null;
}
export function redirectFor(hash: string): { hash: string; openMenu: boolean } | null {
  return REDIRECTS[normaliseHash(hash).slice(1)] ?? null;
}
