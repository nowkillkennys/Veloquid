"use client";
import { useCallback, useSyncExternalStore } from "react";

/** True while `query` matches. False on the server and before hydration, so the narrow layout is the safe default. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback((change: () => void) => {
    const m = matchMedia(query);
    m.addEventListener("change", change);
    return () => m.removeEventListener("change", change);
  }, [query]);
  return useSyncExternalStore(subscribe, () => matchMedia(query).matches, () => false);
}
