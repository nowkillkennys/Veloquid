// Wallet card colours per institution (white text on every gradient). Matched on the
// normalised provider or account name; anything unknown gets the neutral card.
export interface BankStyle { key: string; from: string; to: string }
const STYLES: [string[], BankStyle][] = [
  [["monzo"], { key: "monzo", from: "#1e2c5c", to: "#3a6aa8" }],
  [["barclay"], { key: "barclays", from: "#1f78bf", to: "#145a96" }],
  [["revolut"], { key: "revolut", from: "#1c1c1e", to: "#3a3a3f" }],
  [["aqua", "newday"], { key: "aqua", from: "#1d1aa8", to: "#0c0a7a" }],
  [["capitalone"], { key: "capital-one", from: "#004977", to: "#0a2f4f" }],
  [["amex", "americanexpress"], { key: "amex", from: "#2e77bb", to: "#1a4f8a" }],
  [["lloyds"], { key: "lloyds", from: "#006a4d", to: "#024731" }],
  [["halifax"], { key: "halifax", from: "#005eb8", to: "#0b3d91" }],
  [["natwest"], { key: "natwest", from: "#5a287d", to: "#42145f" }],
  [["hsbc"], { key: "hsbc", from: "#db0011", to: "#8b0000" }],
  [["santander"], { key: "santander", from: "#d40000", to: "#9a0000" }],
  [["nationwide"], { key: "nationwide", from: "#1a4a8a", to: "#00205b" }],
  [["tsb"], { key: "tsb", from: "#1a6aaf", to: "#0d4a85" }],
  [["starling"], { key: "starling", from: "#6935d3", to: "#3a1c8a" }],
  [["chase"], { key: "chase", from: "#117aca", to: "#0b4f8a" }],
  [["firstdirect"], { key: "first-direct", from: "#2b2b2b", to: "#000000" }],
  [["endute"], { key: "endute-sandbox", from: "#4a5a50", to: "#2f3b34" }],
];
export const NEUTRAL_BANK: BankStyle = { key: "neutral", from: "#3a3f58", to: "#252a40" };
// Unbranded cards (unknown banks, the Endute sandbox) are told apart by account kind instead of all sharing one colour.
const KIND_STYLES: Record<string, BankStyle> = {
  current: { key: "kind-current", from: "#1f6f78", to: "#124a55" },
  savings: { key: "kind-savings", from: "#6b4a8f", to: "#43305e" },
  credit_card: { key: "kind-credit", from: "#8a4b3c", to: "#5a2f26" },
  loan: { key: "kind-loan", from: "#7a5a2a", to: "#4f3a18" },
};
/** Bank colour when the bank is known; otherwise a colour per account kind. */
export function walletStyle(kind: string | null | undefined, ...names: (string | null | undefined)[]): BankStyle {
  const s = bankStyle(...names);
  return s === NEUTRAL_BANK || s.key === "endute-sandbox" ? (KIND_STYLES[String(kind)] ?? NEUTRAL_BANK) : s;
}
/** Every word-start suffix with separators removed: "My Capital One" → mycapitalone, capitalone, one. */
const starts = (v: string | null | undefined) => { const w = String(v ?? "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean); return w.map((_, i) => w.slice(i).join("")); };

export function bankStyle(...names: (string | null | undefined)[]): BankStyle {
  for (const name of names) {
    const n = starts(name);
    if (!n.length) continue;
    const hit = STYLES.find(([aliases]) => aliases.some((a) => n.some((s) => s.startsWith(a))));
    if (hit) return hit[1];
  }
  return NEUTRAL_BANK;
}
export const bankGradient = (s: BankStyle) => `linear-gradient(135deg, ${s.from}, ${s.to})`;
