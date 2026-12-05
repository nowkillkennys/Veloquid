import type { AiStatus } from "@/lib/ai/routes";
import type { MonzoStatusFull } from "@/lib/monzo/model";
import { enduteSecurityRow, type EnduteStatus } from "@/lib/endute/model";

/** Plain-language status rows for Connection and security status, from the existing status endpoints. null = not loaded / unavailable. */
export function securityRows(ai: AiStatus | null, monzo: MonzoStatusFull | null, endute: EnduteStatus | null = null): [string, string][] {
  const aiText = !ai ? "Status unavailable"
    : !ai.configured ? "Not configured on this server; nothing is sent"
    : ai.enabled ? "Automatic AI is on; your data summaries and statement PDFs may be sent to Gemini (up to 5 MB, unprotected PDFs only)"
    : "Automatic AI is off; nothing is sent";
  const connected = monzo?.connections.some((c) => c.phase === "connected");
  const monzoText = !monzo ? "Status unavailable"
    : monzo.configured === false ? "Not configured on this server"
    : connected ? "Connected" : "Not connected";
  return [
    ["AI (Gemini)", aiText],
    ["Monzo direct", monzoText],
    ["Endute (UK bank feeds)", enduteSecurityRow(endute)],
    ["Bank feeds (open banking)", "Not configured"],
    ["PDF processing", "Local extraction and manual review"],
  ];
}
