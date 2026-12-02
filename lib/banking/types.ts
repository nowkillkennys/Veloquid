export type ProviderId = "plaid" | "enable-banking";
export type InstitutionId = "monzo-uk" | "barclays-uk" | "revolut-uk" | "capital-one-uk" | "aqua-uk";
export type Environment = "sandbox" | "production";
export interface ProviderStatus {
  id: ProviderId;
  name: string;
  enabled: boolean;
  reason: "awaiting-provider-confirmation" | "personal-production-unavailable" | "ready";
}
export interface BankingStatus {
  environment: Environment | null;
  providers: ProviderStatus[];
  institutions: { id: InstitutionId; name: string; coverage: "unconfirmed" }[];
}
