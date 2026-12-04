import type { PlannerBody } from "../bills/model";
import { signInChanged } from "./request";

export type PlannerResult = { ok: true } | { ok: false; status: number; message: string };
export async function postPlanner(userId: string, body: PlannerBody, idempotencyKey: string = crypto.randomUUID()): Promise<PlannerResult> {
  try {
    const r = await fetch("/api/planner", { method: "POST", headers: { "Content-Type": "application/json", "X-Veloquid-Owner": userId, "Idempotency-Key": idempotencyKey }, body: JSON.stringify(body) });
    if (r.ok) return { ok: true };
    if (await signInChanged(r)) { return { ok: false, status: 401, message: "Please sign in again" }; }
    if (r.status === 409) return { ok: false, status: 409, message: "Your planner changed elsewhere — reloaded the latest" };
    let message = "Couldn't save the planner change. Try again";
    if (r.status === 400 || r.status === 404 || r.status === 413) { try { const j = await r.json(); if (typeof j.error === "string") message = j.error; } catch {} }
    return { ok: false, status: r.status, message };
  } catch {
    return { ok: false, status: 0, message: "Couldn't reach the server. Try again" };
  }
}
