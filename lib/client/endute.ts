import { request, type Requester } from "./request";
import type { EnduteStatus, Discovery, Review } from "@/lib/endute/model";
// Browser side of the Endute screens. Nothing here stores anything but a pending command's UUID (in memory).
export const readEnduteStatus = (userId: string, background = false) => request<EnduteStatus>(userId, "/api/endute/status", { background });
export const enduteCommand = <T = Record<string, unknown>>(userId: string, action: string, body: unknown = {}, key?: string) =>
  request<T>(userId, "/api/endute/" + action, { method: "POST", body, headers: key ? { "Idempotency-Key": key } : undefined });
export const discoverEndute = (userId: string) => enduteCommand<Discovery>(userId, "discover");
export const stageEndute = (userId: string, body: unknown) => enduteCommand<Review>(userId, "combined", body);
export type { Requester };
