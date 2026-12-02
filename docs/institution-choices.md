# Institution choices and account types

The institution catalogue is a starter list for account entry, not a claim of live aggregator coverage. It now contains Capital One and Aqua (NewDay) under Cards, using the existing locally authored generic account icon. Search matches both Aqua and NewDay. No brand assets or new financial records were copied.

The normal Monzo entry and **Monzo — direct API** are separate. The direct entry opens an honest setup screen and does not start OAuth, call a provider or use aggregator credentials. It requires a registered Monzo application, privately configured client credentials and an exact callback before a real connector can be enabled. No Monzo credentials are configured in this change.

Known institutions choose the connection method before asking for manual account type. Capital One/Aqua manual entries default to Credit card without an extra type-selection step. For normal banks, manual entry asks which product is being recorded, with Monzo defaulting to Current account and guidance for separate manually recorded pots/savings. The generic “Add a manual account” flow retains its type choice. An eventual connected discovery flow must use returned account metadata; an institution name is not authority for every account's type.

Monzo documents current/joint account listing and a separate pots endpoint scoped to a current account. `balance` is main spending balance; `total_balance` also includes pots. A future importer must avoid counting `total_balance` plus the individual pots again, preserve their account association, and not invent unsupported savings products. The current direct setup is not an implemented importer or parent/pot grouping system. A manually entered pot is a separately named savings record until real provider mapping is available.

## Verified API distinction

- [Monzo Developer API](https://docs.monzo.com/): personal use or a small explicitly allowed user set; separate [regulated Open Banking API](https://docs.monzo.com/open-banking/).
- [Capital One UK Open Banking](https://developer.capitalone.co.uk/docs/index.html): FCA-registered AISP/CBPII access, including balances and transactions. Developer documentation does not imply an unrestricted personal API key.
- [NewDay Open Banking](https://docs.newdaytechnology.co.uk/api-products/open-banking): AIS and other Open Banking products; [authentication](https://docs.newdaytechnology.co.uk/api-products/open-banking/open-banking-authentication) documents software statements, directory credentials and transport certificates. Aqua/NewDay live access through an aggregator remains unconfirmed.

Existing banking release gates and migrations011/012 are unchanged. No direct/aggregator bank was registered or connected, and no institution returned a live coverage list during this work.

## Repayment source checks

[Aqua's current summary box](https://www.aquacard.co.uk/api-acq/product/legal/9100693AA000DSE00100.pdf) distinguishes purchase, cash and transfer rates, describes daily interest and highest-rate-first allocation, and notes instalment/PayDown exceptions and loss of promotions for missed requirements. Veloquid does not assume a representative published rate is the user's rate or implement those exceptional plans. Users confirm their own statement split, dates and applicable allocation before estimates.


Update2026-12-02: the user supplied Plaid's personal-use production denial. Plaid is now explicitly Sandbox/test-data only for this app; production is blocked independently of readiness environment flags. The separate Enable Banking reply remains pending. Monzo direct is the documented own-account route, but its current setup screen is not yet a working OAuth connector.

Monzo direct now has its own confidential OAuth, app-approval, current-account/pot discovery and explicit review flow. It remains disabled pending private client configuration. See [Monzo direct](monzo-direct.md); no aggregator access is implied.
