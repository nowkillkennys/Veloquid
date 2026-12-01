import type { BankingStatus } from "@/lib/banking/types";
// Configuration alone must never enable an unimplemented or unverified provider.
export function bankingStatus(): BankingStatus {
  return {
    providers: [
      { id: "plaid", name: "Plaid", enabled: false, reason: "awaiting-provider-confirmation" },
      { id: "enable-banking", name: "Enable Banking", enabled: false, reason: "awaiting-provider-confirmation" },
    ],
    institutions: [
      { id: "monzo-uk", name: "Monzo UK", coverage: "unconfirmed" },
      { id: "barclays-uk", name: "Barclays UK", coverage: "unconfirmed" },
      { id: "revolut-uk", name: "Revolut UK", coverage: "unconfirmed" },
      { id: "capital-one-uk", name: "Capital One UK", coverage: "unconfirmed" },
      { id: "aqua-uk", name: "Aqua / NewDay", coverage: "unconfirmed" },
    ],
  };
}
