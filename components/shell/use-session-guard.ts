"use client";
import { useEffect } from "react";
import { confirmSession } from "@/lib/client/request";

/** On focus / returning to the tab, confirm the cookie's user is still this page's owner (else -> /login).
 * Equivalent to the legacy bridge's checkSession triggers. A transient network failure changes nothing here:
 * every saving screen re-checks the session before its command. */
export function useSessionGuard(userId: string) {
  useEffect(() => {
    const check = () => { if (document.visibilityState === "visible") void confirmSession(userId).catch(() => { /* signed-out error already redirected; network errors are retried on the next trigger */ }); };
    addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => { removeEventListener("focus", check); document.removeEventListener("visibilitychange", check); };
  }, [userId]);
}
