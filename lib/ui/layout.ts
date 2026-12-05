/** Layout breakpoints in CSS pixels. The same values are the Tailwind `duo:` and `pane:` variants in app/theme.css. */
export const BREAKPOINTS = { duo: 720, pane: 900 } as const;
/** Media query for the list + detail (two-pane) layout. */
export const PANE_QUERY = `(min-width: ${BREAKPOINTS.pane}px)`;
