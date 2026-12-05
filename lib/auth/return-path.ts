// Where to send someone back to after the sign-in page, kept strictly inside /accounts.
// Only a bounded query string (no scheme, host, slashes or fragments) is carried through the server redirect;
// the #section survives the redirect on its own because browsers keep the fragment.
const SAFE_QUERY = /^[A-Za-z0-9_\-=&%.]{1,512}$/;
export function backQuery(params: Record<string, string | string[] | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (k === "back" || v === undefined) continue;
    for (const one of Array.isArray(v) ? v : [v]) q.append(k, one);
  }
  const s = q.toString();
  return SAFE_QUERY.test(s) ? s : "";
}
/** The in-app address to return to: always /accounts, plus a validated query and the current fragment. */
export function returnTarget(back: string | null | undefined, hash: string, monzoReturn: boolean): string {
  const query = back && SAFE_QUERY.test(back) ? `?${back}` : "";
  const safeHash = /^#[A-Za-z0-9_-]{1,64}$/.test(hash) ? hash : monzoReturn ? "#monzodirect" : "";
  return `/accounts${query}${safeHash}`;
}
