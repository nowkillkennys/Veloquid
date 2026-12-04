// Client for the automatic-AI endpoints. Answers and cards are kept in component state only: never in browser storage.
import { insightsRequest, InsightsApiError } from "./insights-api";
import { isAiRoute, type AiCard, type AiStatus, type AiSuggestion, type FoundOutgoing, type SortSuggestion } from "@/lib/ai/routes";

export type AiProblem = "off" | "unconfigured" | "limit" | "failed";
/** Maps the server's status codes (403 off, 503 not configured, 429 allowance/in flight) to what the UI shows. */
export function aiProblem(error: unknown): AiProblem {
  const status = error instanceof InsightsApiError ? error.status : 0;
  return status === 403 ? "off" : status === 503 ? "unconfigured" : status === 429 ? "limit" : "failed";
}
export const PROBLEM_TEXT: Record<AiProblem, string> = {
  off: "Automatic AI is off.",
  unconfigured: "AI is not configured on this server.",
  limit: "AI is busy or today's allowance is used. Try again later.",
  failed: "AI couldn't answer just now. Nothing was changed.",
};

export async function askAi(userId: string, question: string, screen: string, signal?: AbortSignal): Promise<{ answer: string; suggestions: AiSuggestion[] }> {
  const r = await insightsRequest<{ answer?: unknown; suggestions?: unknown }>(userId, "/api/ai/ask", { method: "POST", body: { question, screen }, signal });
  if (typeof r.answer !== "string") throw new InsightsApiError("Unexpected answer", 502);
  const suggestions = Array.isArray(r.suggestions) ? r.suggestions.filter((s): s is AiSuggestion => !!s && typeof s.label === "string" && isAiRoute(s.route)) : [];
  return { answer: r.answer, suggestions };
}
export async function loadAiCards(userId: string, refresh: boolean, signal?: AbortSignal): Promise<{ cards: AiCard[]; canRefresh: boolean; profileUpdated: boolean }> {
  const r = await insightsRequest<{ cards?: unknown; canRefresh?: unknown; profileUpdated?: unknown }>(userId, "/api/ai/insights", refresh ? { method: "POST", body: { refresh: true }, signal } : { signal });
  if (!Array.isArray(r.cards)) throw new InsightsApiError("Unexpected insights", 502);
  const cards = r.cards.filter((c): c is AiCard => !!c && typeof c.title === "string" && typeof c.body === "string").map((c) => ({ title: c.title, body: c.body, ...(isAiRoute(c.route) ? { route: c.route } : {}) }));
  return { cards, canRefresh: r.canRefresh === true, profileUpdated: r.profileUpdated === true };
}
export async function loadAiStatus(userId: string, signal?: AbortSignal): Promise<AiStatus> {
  return insightsRequest<AiStatus>(userId, "/api/ai/status", { signal });
}

const CONF = ["low", "medium", "high"];
export async function loadSortSuggestions(userId: string, signal?: AbortSignal): Promise<SortSuggestion[]> {
  const r = await insightsRequest<{ suggestions?: unknown }>(userId, "/api/ai/sort-suggestions", { method: "POST", body: {}, signal });
  if (!Array.isArray(r.suggestions)) throw new InsightsApiError("Unexpected suggestions", 502);
  return r.suggestions.filter((s): s is SortSuggestion => !!s && typeof s.merchant === "string" && typeof s.tagId === "string" && typeof s.reason === "string" && CONF.includes(s.confidence))
    .map((s) => ({ merchant: s.merchant, tagId: s.tagId, confidence: s.confidence, reason: s.reason }));
}
export async function loadFoundOutgoings(userId: string, signal?: AbortSignal): Promise<FoundOutgoing[]> {
  const r = await insightsRequest<{ items?: unknown }>(userId, "/api/ai/outgoings", { method: "POST", body: {}, signal });
  if (!Array.isArray(r.items)) throw new InsightsApiError("Unexpected outgoings", 502);
  return r.items.filter((i): i is FoundOutgoing => !!i && typeof i.name === "string" && typeof i.amountPounds === "string" && (i.direction === "out" || i.direction === "in") && typeof i.frequency === "string" && Number.isInteger(i.interval) && typeof i.nextDate === "string" && typeof i.evidence === "string")
    .map((i) => ({ name: i.name, amountPounds: i.amountPounds, direction: i.direction, frequency: i.frequency, interval: i.interval, nextDate: i.nextDate, evidence: i.evidence }));
}
