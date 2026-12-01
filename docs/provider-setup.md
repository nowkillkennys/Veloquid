# Provider setup: Enable Banking and optional Gemini

Status checked 2026-12-01. Stripe Financial Connections is not a UK bank-feed substitute; Enable Banking UK coverage is not confirmed and its current published list is EEA-only. TrueLayer Data API v3 is a UK-supported candidate to evaluate before any provider registration. https://docs.truelayer.com/docs/enable-your-users-to-connect-their-bank-account

 The user has an Enable Banking account but has not registered an API application. No bank feed or external AI request has been activated. Local PDF/CSV processing works without either provider.

## Enable Banking — UK coverage hold

Do not register or activate this for Veloquid’s UK feeds yet. Enable Banking’s current official knowledge base lists EEA coverage and omits the UK: https://enablebanking.com/knowledge-base. The earlier recommendation was premature. The prepared certificate is unused; no application was registered and no bank data was connected. The steps below are retained only as sandbox reference, not a recommendation for UK accounts.

Use read-only Account Information Services. Do not implement payment initiation.

The prepared sandbox signing certificate is `/Users/daniel/veloquid/.local/enable-banking/public.crt`. Upload only the public certificate to Enable Banking's application registration form. Its private key stays in the same private directory and must never be inspected, pasted into chat, uploaded or committed. `node scripts/prepare-enable-banking.mjs` retains existing key material.

Registration details:

- Name: Veloquid Sandbox
- Environment: SANDBOX (a separate production registration is needed later)
- Certificate: the public.crt file above
- Proposed local callback: `http://127.0.0.1:13032/api/banking/callback` (must be accepted and whitelisted by the provider; use a registered HTTPS development URL if required)

The callback currently fails closed and does not accept/store OAuth codes. Once the app is registered, the application ID and private-key configuration are needed to complete and verify owner-bound consent, session storage and import/reconciliation. Do not treat registration alone as a functioning live bank link. No credentials are collected in Veloquid's bank preview screens.

Before real bank data: resume the approved verification process, configure secure deployment/callbacks, complete user consent and review retention/security. Registering and linking real accounts remains a user action.

Official setup and API reference:
- https://enablebanking.com/docs/api/quick-start/
- https://enablebanking.com/docs/api/reference/
- https://enablebanking.com/docs/api/linked-accounts/

## Why Stripe is not the substitute here

Stripe Financial Connections currently covers US and Canadian bank accounts. UK businesses can be eligible to use that product, but that does not make UK bank accounts supported. Stripe Pay by Bank supports UK payments; it is not an equivalent ongoing UK balance/transaction feed.

- https://docs.stripe.com/financial-connections
- https://docs.stripe.com/payments/pay-by-bank

## Gemini: free-only preference means disabled for now

The user's preference is Gemini only if free and suitable for private financial data. Google's current terms specify Paid Services for API clients made available to UK users, and define API Paid Service access through an active billing-linked Cloud project. UK data-use protections also apply to unpaid quota, but do not remove the separate service-eligibility requirement or establish zero retention. Paid-service terms say prompts/responses are not used for product improvement, while allowing limited safety/abuse retention.

Do not activate billing, send financial information, copy an old API key into the new app or silently fall back to a paid model. A future integration needs an approved project/cost setup, clear Google/Gemini labelling, server-only credentials, bounded requests and explicit review of the exact redacted data being sent. Keep AI outputs as reviewable drafts; they must not execute ledger commands.

No API key is needed for the current local PDF extraction/parser. It has no AI upload path.

Official terms and billing:
- https://aistudio.google.com/docs/terms
- https://aistudio.google.com/docs/billing

## Requested institutions and coverage evidence

User requested Monzo, Barclays, Revolut, Capital One UK and Aqua (2026-12-01). Barclays current accounts and Barclaycard must be treated as separate institutions; the user has not specified Barclaycard.

Plaid's official European coverage CSV, generated 2026-11-13 and checked 2026-12-01, marks GB personal data access for Monzo (`ins_117243`), Barclays personal (`ins_59`), Revolut (`ins_63`) and Capital One (`ins_126345`). No GB Aqua/NewDay row was found. This is published institution-level coverage, not a verified connection or guarantee of specific account/product support. Production eligibility, scopes, access and pricing remain unconfirmed. Do not activate or silently select a provider.

- https://plaid.com/docs/institutions/europe/
- https://plaid.com/documents/eu_institution_coverage.csv

Aqua's own FAQ confirms authorised TPPs may read recent transactions and outstanding balance after Online Account Manager registration. This does not establish a particular aggregator's coverage. Capital One UK also publishes an AISP interface. Neither should be marked inherently unsupported merely because an aggregator omits it.

- https://www.aquacard.co.uk/faqs/your-online-account
- https://developer.capitalone.co.uk/docs/index.html

TrueLayer's current supported-provider details require Console access or its providers API; exact coverage for these five remains unverified. Do not substitute payment-provider coverage for Data/AIS coverage. Manual accounts and reviewed statement/CSV import remain the fallback.

- https://docs.truelayer.com/docs/supported-providers-table

## Disabled bank-provider foundation (2026-12-01)

Shared Plaid/Enable Banking adapter contracts and authenticated, owner-checked `/api/banking/status` are prepared. The production UI bridge reports both providers disabled and all five target institutions (Monzo UK, Barclays UK, Revolut UK, Capital One UK, Aqua/NewDay) as coverage unconfirmed. Existing published-coverage evidence is not production approval. Legacy provider-success simulations cannot save accounts through the bank-feed flow; manual entry and statement imports remain available.

No provider SDK/client, external request, accepting OAuth callback, encrypted connection records, durable jobs or live transaction synchronisation is implemented in this phase. Existing callback still fails closed. Next phase needs provider transports and encrypted authorisation/connection lifecycle storage; mapping/reconciliation and durable syncing follow. No credentials or paid services were activated.

## Encrypted bank lifecycle storage (2026-12-01)

Source now includes validated ten-minute authorisation attempts, owner/resource/version-bound AES-256-GCM connection records, one-time state verification and version/generation-checked lifecycle transitions. Public connection views explicitly omit tokens, session IDs, state and external identifiers. A separate owner advisory-lock namespace serialises capacity checks and local attempt completion; completion must run inside the authenticated `forOwner` transaction. Limits are 100 retained attempts and 50 retained connections per owner, with no automatic record deletion.

Migration `011-bank-connections.sql` is **unapplied**. No new records, provider codes, tokens or live connections were created. No route invokes the repository; callback still rejects authorisation codes and provider status remains disabled. Lifecycle saves currently accept only validated transitions and reject metadata/secret replacements; verified reconnect/consent/sync operations require a subsequent service. Local attempt completion does not solve uncertainty from a remote token exchange. Remote revocation must be confirmed by that future service before it records disconnected.

`createAttempt` reads only an exact trusted server redirect configuration (`VELOQUID_PLAID_REDIRECT_URI` or `VELOQUID_ENABLE_BANKING_REDIRECT_URI`); neither is configured here. No API client, key migration, external network call or paid activation was added. Before eventual schema application, take an encrypted backup and resume role/ownership/rollback verification. Do not deploy this as functioning bank connectivity.
