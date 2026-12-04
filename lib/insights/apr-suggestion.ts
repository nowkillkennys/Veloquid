// Statement imports (legacy renderer) offer an editable, unconfirmed APR suggestion via window.veloquidOfferAprSuggestion.
// The React Insights screen owns that hook now; the value is transient (memory only) and never confirmed automatically.
export interface AprSuggestion { value: string; source?: string; date?: string; page?: number }
let current: AprSuggestion | null = null;
const listeners = new Set<() => void>();
export const getAprSuggestion = () => current;
export const subscribeAprSuggestion = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export function offerAprSuggestion(raw: unknown): void {
  const r = raw as { value?: unknown; source?: unknown; date?: unknown; page?: unknown } | null;
  current = r && (typeof r.value === "string" || typeof r.value === "number")
    ? { value: String(r.value), ...(typeof r.source === "string" ? { source: r.source } : {}), ...(typeof r.date === "string" ? { date: r.date } : {}), ...(typeof r.page === "number" ? { page: r.page } : {}) }
    : null;
  listeners.forEach((fn) => fn());
}
/** Takes over the global the legacy statements bridge calls; the legacy insights bridge's own assignment is ignored. */
export function installAprHook(): () => void {
  if (typeof window === "undefined") return () => {};
  Object.defineProperty(window, "veloquidOfferAprSuggestion", { configurable: true, get: () => offerAprSuggestion, set: () => {} });
  return () => offerAprSuggestion(null);
}
