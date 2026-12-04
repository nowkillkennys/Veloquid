import type { BudgetBody } from "../budgets/model";
import { signInChanged } from "./request";

export type BudgetResult = { ok: true } | { ok: false; status: number; message: string };
export async function postBudgets(userId: string, body: BudgetBody, idempotencyKey: string = crypto.randomUUID()): Promise<BudgetResult> {
  try {
    const r = await fetch("/api/budgets", { method: "POST", headers: { "Content-Type": "application/json", "X-Veloquid-Owner": userId, "Idempotency-Key": idempotencyKey }, body: JSON.stringify(body) });
    if (r.ok) return { ok: true };
    if (await signInChanged(r)) { return { ok: false, status: 401, message: "Please sign in again" }; }
    if (r.status === 409) return { ok: false, status: 409, message: "Budgets changed elsewhere — reloaded the latest budgets" };
    let message = "Couldn't save the budget. Try again";
    if (r.status === 400 || r.status === 413) { try { const j = await r.json(); if (typeof j.error === "string") message = j.error; } catch {} }
    return { ok: false, status: r.status, message };
  } catch {
    return { ok: false, status: 0, message: "Couldn't reach the server. Try again" };
  }
}
