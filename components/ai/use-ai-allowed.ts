"use client";
import { useEffect, useState } from "react";
import { loadAiStatus } from "@/lib/client/ai-api";

export type AiAvailability = "checking" | "ready" | "off" | "unavailable";
/** Whether the AI helpers on a screen may be offered: ready (server connected and switch on), off (switch off) or unavailable (not configured / status failed). Never sends anything. */
export function useAiAllowed(userId: string): AiAvailability {
  const [state, setState] = useState<AiAvailability>("checking");
  useEffect(() => {
    const c = new AbortController();
    void loadAiStatus(userId, c.signal).then((s) => { if (!c.signal.aborted) setState(s.allowed ? "ready" : s.configured && !s.enabled ? "off" : "unavailable"); })
      .catch(() => { if (!c.signal.aborted) setState("unavailable"); });
    return () => c.abort();
  }, [userId]);
  return state;
}
