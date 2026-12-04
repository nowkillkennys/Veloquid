// Institution catalogue for the Add account screen. Mirrors the legacy flowCatalogue
// (app.js banks + bank-flow.js extras + ui/institution-logos.js extras) and ui/add-account.js rules.
export type InstitutionKind = "bank" | "card" | "catalogue" | "savings" | "other";
export interface Institution { key: string; name: string; kind: InstitutionKind; custom?: boolean }
export interface SavedInstitution { id: string; name: string; kind: string }

export const MONZO_KEY = "monzo";
const kinds: InstitutionKind[] = ["bank", "card", "catalogue", "savings", "other"];

const STATIC: Institution[] = [
  ...([["Barclays", "barclays"], ["Lloyds Bank", "lloyds"], ["NatWest", "natwest"], ["Halifax", "halifax"], ["HSBC", "hsbc"], ["Santander", "santander"], ["Nationwide", "nationwide"], ["TSB", "tsb"], ["Monzo", MONZO_KEY], ["Starling Bank", "starlingbank"], ["Revolut", "revolut"], ["Metro Bank", "metrobank"]] as const).map(([name, key]): Institution => ({ name, key, kind: "bank" })),
  { name: "Capital One", key: "capital-one", kind: "card" },
  { name: "Aqua (NewDay)", key: "aqua", kind: "card" },
  { name: "Very", key: "very", kind: "catalogue" },
  { name: "JD Williams", key: "jd-williams", kind: "catalogue" },
  { name: "Octopus Energy", key: "octopus", kind: "other" },
  { name: "Apple", key: "apple", kind: "other" },
];

export function buildCatalogue(saved: SavedInstitution[] = []): Institution[] {
  const custom = saved
    .filter((s) => s && typeof s.name === "string" && s.name.trim())
    .map((s): Institution => ({ key: s.id, name: s.name.trim(), kind: (kinds as string[]).includes(s.kind) ? (s.kind as InstitutionKind) : "other", custom: true }));
  return [...STATIC, ...custom];
}

/** Monzo is the only live route today (direct developer API); everything else is statement or manual. */
export const isLive = (i: Institution) => i.key === MONZO_KEY && !i.custom;

/** Legacy rules: query matches names; 3+ characters also match the institution kind. Live first; no query shows a short list. */
export function search(catalogue: Institution[], query: string, limit = 6): Institution[] {
  const q = query.trim().toLowerCase();
  const rows = catalogue.filter((b) => !q || b.name.toLowerCase().includes(q) || (q.length >= 3 && b.kind.includes(q)));
  const sorted = [...rows].sort((a, b) => Number(isLive(b)) - Number(isLive(a)));
  return q ? sorted : sorted.slice(0, limit);
}

/** Legacy pick-bank behaviour: card, catalogue and other kinds pre-select a type; everything else stays current. */
export function defaultTypeFor(i: Pick<Institution, "kind">): string {
  if (i.kind === "card") return "Credit card";
  if (i.kind === "catalogue") return "Catalogue / retail credit";
  if (i.kind === "other") return "Other account";
  return "Current account";
}
export function defaultNameFor(i: Pick<Institution, "name" | "kind">): string {
  return i.name + (i.kind === "card" ? " credit card" : i.kind === "catalogue" || i.kind === "other" ? " account" : " current account");
}

/** Add-account type list (legacy ui/add-account.js) with the account kind each maps to (ui/session-bridge.js). */
export const ADD_TYPES: { display: string; kind: "current" | "savings" | "credit_card" | "catalogue" | "loan" | "mortgage" | "cash" }[] = [
  { display: "Current account", kind: "current" }, { display: "Savings account", kind: "savings" }, { display: "Credit card", kind: "credit_card" },
  { display: "Catalogue / retail credit", kind: "catalogue" }, { display: "Store card", kind: "catalogue" }, { display: "Loan", kind: "loan" },
  { display: "Mortgage", kind: "mortgage" }, { display: "Other credit account", kind: "loan" }, { display: "Other account", kind: "cash" },
];
export const kindForType = (display: string) => ADD_TYPES.find((t) => t.display === display)?.kind;
export const isDebtType = (display: string) => ["credit_card", "catalogue", "loan", "mortgage"].includes(kindForType(display) ?? "");

export const KIND_LABELS: Record<InstitutionKind, string> = { bank: "Banks", card: "Cards", catalogue: "Catalogue / retail credit", savings: "Savings", other: "Other" };
export const KIND_ORDER: readonly InstitutionKind[] = ["bank", "card", "catalogue", "savings", "other"];
/** Browse-all list: every institution matching the query (names, or the kind for 3+ characters) and kind filter,
 * grouped by kind in a fixed order with each group alphabetical. Empty groups are omitted. */
export function groupCatalogue(catalogue: Institution[], query: string, kind: InstitutionKind | "all" = "all"): { kind: InstitutionKind; label: string; items: Institution[] }[] {
  const q = query.trim().toLowerCase();
  const rows = catalogue.filter((b) => (kind === "all" || b.kind === kind) && (!q || b.name.toLowerCase().includes(q) || (q.length >= 3 && b.kind.includes(q))));
  return KIND_ORDER.map((k) => ({ kind: k, label: KIND_LABELS[k], items: rows.filter((b) => b.kind === k).sort((a, b) => a.name.localeCompare(b.name)) })).filter((g) => g.items.length > 0);
}
/** A user message when a custom institution name is unusable (legacy: required, unique among all institutions; server: <=60 chars checked there). */
export function institutionNameProblem(catalogue: Institution[], name: string, ownKey?: string): string | null {
  const n = name.trim();
  if (!n) return "Enter an institution name";
  if (n.length > 60) return "Institution names must be at most 60 characters";
  if (catalogue.some((c) => c.key !== ownKey && c.name.toLowerCase() === n.toLowerCase())) return "Choose a unique institution name.";
  return null;
}
