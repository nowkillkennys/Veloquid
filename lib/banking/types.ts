export type ProviderId = "plaid" | "enable-banking";
export type InstitutionId = "monzo-uk" | "barclays-uk" | "revolut-uk" | "capital-one-uk" | "aqua-uk";
export type Environment = "sandbox" | "production";
export interface ProviderStatus {
  id: ProviderId;
  name: string;
  enabled: false;
  reason: "awaiting-provider-confirmation";
}
export interface BankingStatus {
  providers: ProviderStatus[];
  institutions: { id: InstitutionId; name: string; coverage: "unconfirmed" }[];
}
