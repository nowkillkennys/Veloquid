import { BANKING_RELEASE_READY } from "./configuration";
import type { BankingStatus } from "@/lib/banking/types";
// Configuration alone must never enable an unimplemented or unverified provider.
export function bankingStatus(): BankingStatus {
  const enabled = (id: "plaid" | "enable-banking") => BANKING_RELEASE_READY &&
    process.env.VELOQUID_BANKING_ENABLED === "true" && process.env.VELOQUID_BANKING_VERIFIED === "true" &&
    process.env[id === "plaid" ? "VELOQUID_PLAID_ACCESS_CONFIRMED" : "VELOQUID_ENABLE_BANKING_ACCESS_CONFIRMED"] === "true";
  return {
    environment: process.env.VELOQUID_BANKING_ENVIRONMENT === "sandbox" ? "sandbox" : process.env.VELOQUID_BANKING_ENVIRONMENT === "production" ? "production" : null,
    providers: [
      { id: "plaid", name: "Plaid", enabled: enabled("plaid"), reason: enabled("plaid") ? "ready" : "awaiting-provider-confirmation" },
      { id: "enable-banking", name: "Enable Banking", enabled: enabled("enable-banking"), reason: enabled("enable-banking") ? "ready" : "awaiting-provider-confirmation" },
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
