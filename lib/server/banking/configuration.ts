import type { ProviderId, Environment } from "@/lib/banking/types";
import type { BankAdapter } from "./contracts";
import { HttpError } from "../http";
import { createPlaidAdapter } from "./plaid";
import { createEnableBankingAdapter } from "./enable-banking";
// Release latch cannot be opened by credentials or environment variables. Resume
// verification and review provider access/coverage/cost before changing this source.
export const BANKING_RELEASE_READY = false;
// User-provided Plaid reply, 2026-12-02: registered businesses only in
// production. Free Sandbox data is synthetic, not a personal bank feed.
export const PLAID_PERSONAL_PRODUCTION_ALLOWED = false;
export function requireBankingRelease(): void {
  if (!BANKING_RELEASE_READY) throw new HttpError(503, "Bank connections await provider confirmation and verification. Manual accounts and statement imports remain available.");
}
export function configuredAdapter(provider: ProviderId, environment: Environment): BankAdapter {
  if (provider === "plaid" && environment === "production" && !PLAID_PERSONAL_PRODUCTION_ALLOWED)
    throw new HttpError(503, "Plaid production access is unavailable for this personal app. Sandbox uses test data only.");
  requireBankingRelease();
  if (process.env.VELOQUID_BANKING_ENABLED !== "true" ||
      process.env.VELOQUID_BANKING_ENVIRONMENT !== environment ||
      process.env.VELOQUID_BANKING_VERIFIED !== "true" ||
      process.env[provider === "plaid" ? "VELOQUID_PLAID_ACCESS_CONFIRMED" : "VELOQUID_ENABLE_BANKING_ACCESS_CONFIRMED"] !== "true") throw new HttpError(503, "Bank connection is disabled");
  if (provider === "plaid") return createPlaidAdapter({
    clientId: process.env.VELOQUID_PLAID_CLIENT_ID || "", secret: process.env.VELOQUID_PLAID_SECRET || "", environment,
  });
  if (provider !== "enable-banking") throw new HttpError(400, "Unknown bank provider");
  return createEnableBankingAdapter({
    applicationId: process.env.VELOQUID_ENABLE_BANKING_APPLICATION_ID || "",
    privateKey: process.env.VELOQUID_ENABLE_BANKING_PRIVATE_KEY || "", environment,
    aspsp: { name: process.env.VELOQUID_ENABLE_BANKING_ASPSP || "", country: "GB" },
    authorizationHosts: (process.env.VELOQUID_ENABLE_BANKING_AUTHORIZATION_HOSTS || "").split(",").filter(Boolean),
  });
}
