/** Detail routes keep their selected record's UUID in the URL (#accountdetail?account=<uuid>) so reload, a new tab and Back keep the selection. */
export const DETAIL_ROUTES = { accountdetail: "account", transactiondetail: "transaction", budgetdetail: "budget" } as const;
export type DetailRoute = keyof typeof DETAIL_ROUTES;

/** URL that selects `id` on `route`: replaces a stale selection of the same kind, drops other detail ids and keeps every other parameter (e.g. ?view=). */
export function detailUrl(href: string, route: DetailRoute, id: string): URL {
  const u = new URL(href);
  for (const p of Object.values(DETAIL_ROUTES)) u.searchParams.delete(p);
  u.searchParams.set(DETAIL_ROUTES[route], id);
  u.hash = route;
  return u;
}

/** The selected record id for `route`, or null when absent: nothing ever falls back to "the first record". */
export function detailId(search: string, route: DetailRoute): string | null {
  const v = new URLSearchParams(search).get(DETAIL_ROUTES[route]);
  return v && v.trim() ? v : null;
}
