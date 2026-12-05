import { checkCls as tidyCheck, fieldCls as tidyField, labelCls, moreCls, quietCls, solidCls } from "@/components/tidy/link";

export const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator";
/** Quiet text action (Refresh, Add balance split). */
export const btn = `${quietCls} text-base`;
/** Amber text action for the one step that matters in a block (Confirm this APR). */
export const accentBtn = moreCls;
export const primaryBtn = solidCls;
export const fieldCls = tidyField;
export const lbl = labelCls;
export const checkCls = tidyCheck;
export const checkbox = "mt-0.5 h-5 w-5 shrink-0 accent-[var(--accent)]";
export const ESTIMATE_NOTE = "Estimates only, from your recorded information. They are not statement reproductions, lender quotes, affordability assessments or financial advice.";
