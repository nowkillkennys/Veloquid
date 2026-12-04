// Screens the assistant may mention or be asked from. Shared by the server (schema whitelist) and the client (links).
export const AI_ROUTES = [
  "#dashboard", "#accounts", "#bankstart", "#monzodirect", "#transactions", "#quicktag", "#budgets", "#reports",
  "#planner", "#suggestions", "#insights", "#tags", "#merchants", "#settings", "#aisettings", "#dashboardoptions",
] as const;
export type AiRoute = (typeof AI_ROUTES)[number];
export const isAiRoute = (value: unknown): value is AiRoute => typeof value === "string" && (AI_ROUTES as readonly string[]).includes(value);
export interface AiSuggestion { label: string; route: AiRoute }
export interface AiCard { title: string; body: string; route?: AiRoute }
export interface AiRequestMeta { at: string; feature: "ask" | "insights" | "statement" | "sort" | "outgoings"; ok: boolean }
export interface AiStatus { configured: boolean; enabled: boolean; allowed: boolean; limit: number; used: number; remaining: number; recent: AiRequestMeta[] }
export interface SortSuggestion { merchant: string; tagId: string; confidence: "low" | "medium" | "high"; reason: string }
export interface FoundOutgoing { name: string; amountPounds: string; direction: "out" | "in"; frequency: "One-off" | "Weekly" | "Monthly" | "Yearly"; interval: number; nextDate: string; evidence: string }
