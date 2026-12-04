import { draftFromShortcut, type RuleDraft } from "./model";

// Hand-off from Transaction details ("Always tag this merchant") to the Rules screen. Module-level and
// in-memory only: it holds a merchant name and tag id, never a saved record, and is cleared once the screen opens.
let pending: RuleDraft | null = null;
export function presetRuleDraft(input: { merchant: string; tagId?: string }) { pending = draftFromShortcut(input); }
export const peekRuleDraft = (): RuleDraft | null => pending;
export function clearRuleDraft() { pending = null; }
