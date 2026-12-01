# Current asset status

All graphics now use locally authored Veloquid SVGs. Extracted PNG/WebP assets were removed. See ASSET-PROVENANCE.md; historical layout references below concern screen structure, not current artwork.

# Recovered client screen coverage

The reference folder is an incomplete Android decompilation, not the original web/desktop code or a server implementation. The template copies available layouts, wording and structure, with newly authored icons and artwork; wide mode adapts those same components for desktop.

| Recovered area | Offline representation |
| --- | --- |
| Main navigation and dashboard | Original navigation order, pie/list pager, category selection, filtered transaction links and dashboard options |
| Quick View / financial summary | Average-spend/budget/untagged/account cards with sample figures |
| Bank selection | Popular/all-bank layouts, generic institution tiles and search; illustrative directory |
| Account connection | Explicit unavailable-service state; sample account creation for downstream screens |
| Account list/details/edit | Totals, account details/actions, edit and in-memory removal/reset |
| Transactions and merchants | Dated rows, detail/edit, sorting/filtering, merchant browse, multiple selection and tag assignment |
| Tag chooser/manage tags | Sample tags, custom names/colours/parent, rename/delete; colour input uses a native browser control |
| Budgets | List/details, tracked tags, create/edit/delete, preset-selection examples, period preferences |
| Spending reports | In/out, category, merchant spend and merchant frequency from sample records |
| Planner | Summary, upcoming/existing/suggested predictions, new/series drafts, weekly days/interval/end-date controls, paid status, occurrence/series edit and deletion, included-account settings |
| Settings | Profile, local notification preferences, subscription/login/account unavailable states, About and communication preferences |
| Onboarding / quick tips | New Veloquid onboarding artwork, offline explanatory slides and topic help |
| Support/feedback | Original-style message screen with sending disabled |
| Login/registration/recovery | Disabled credential-layout previews with no submissions |
| OAuth account matching | Imaginary connection and local account selector; import disabled |
| Android fingerprint / actual MFA | Not reproduced as working functionality; listed under service screens |
| Terms / regulatory claims | Not presented as applicable agreements or claims about this unofficial copy |
| Server loading, failures, connection lifecycle | Summarised as explicit offline/unavailable states; no simulated successful real connections |
| Android support libraries, media router, SDK dialogs | Framework components, not additional product screens to port |

Limitations: charts are illustrative; account balances are sample snapshots; budget-period preferences do not recompute historical periods; there is no real annual history or server prediction engine. Series generation is limited to 24 sample occurrences and may be shortened by the selected end date. The original service supplied bank-directory contents, provider-specific credentials and preset catalogue, so those cannot be exactly recovered from layouts alone.

All data changes are local memory, reversible through reload/reset. The working app at port 13022 and its database are separate and were not modified for this template. No automated tests were run or added.
