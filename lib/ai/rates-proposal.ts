// Statement imports (legacy renderer) can propose AI-read rates for an account. The proposal is transient (memory only),
// unconfirmed, and only pre-fills the rates sheet: the user still saves through the normal account update.
import { checkRates, checkRatesSource, type AccountRate } from "@/lib/domain/account-rates";
export interface RatesProposal { accountId: string; rates: AccountRate[]; source: string }
let current: RatesProposal | null = null;
export function offerRatesProposal(raw: unknown): boolean {
  const r = raw as { accountId?: unknown; rates?: unknown; source?: unknown } | null;
  current = null;
  if (!r || typeof r.accountId !== "string" || !/^[0-9a-f-]{36}$/i.test(r.accountId)) return false;
  try { current = { accountId: r.accountId, rates: checkRates(r.rates), source: checkRatesSource(typeof r.source === "string" ? r.source : "") ?? "" }; return true; }
  catch { return false; }
}
/** Hands the proposal to the account it is for, once. */
export function takeRatesProposal(accountId: string): RatesProposal | null {
  if (!current || current.accountId !== accountId) return null;
  const p = current; current = null; return p;
}
export function installRatesProposalHook(): () => void {
  if (typeof window === "undefined") return () => {};
  Object.defineProperty(window, "veloquidOfferRatesProposal", { configurable: true, get: () => offerRatesProposal, set: () => {} });
  return () => { current = null; };
}
