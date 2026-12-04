# Current Veloquid assets

Asset replacement completed on 1 December 2026 after the user reported that another assistant was refusing extracted artwork.

The current assets live in `public/assets/` (the former root `assets/` copy was removed on 2026-12-04 with the legacy renderer; it was a byte-identical subset, so every manifest hash still verifies against `public/assets/`). It contains 34 SVG files authored locally for Veloquid from vector primitives, plus the official institution icons recorded in the manifest. The locally authored SVGs are:

- The Veloquid ledger mark.
- Navigation and category icons.
- Three new onboarding illustrations and a new report illustration.
- Twelve generic institution tiles using a building symbol and plain institution name. These are not official bank logos or claims of bank approval/support.

All previously copied PNG/WebP artwork was removed from this project. The separate user-supplied recovery folder is unchanged and is not an asset source to ship. The current SVGs were authored directly rather than converted, traced or extracted from the recovered imagery.

`ASSET-MANIFEST.json` lists each current SVG with its SHA-256 hash. Use the manifest and actual current files to establish provenance. Historical descriptions of copied artwork in earlier conversations no longer describe the current asset directory.

The user's intent is to use Veloquid as the complete UI foundation, including these replacement assets. Backend integration, accessibility, behavior verification and release review remain separate work. This note does not claim a third-party licence, trademark clearance or legal certification of the overall product.
