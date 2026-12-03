"use client";
import { useCallback, useEffect, useState } from "react";
export function useHashRoute() {
  const [hash, setHash] = useState<string | null>(null);
  useEffect(() => {
    let lastHash = location.hash;
    let hashEvents = 0;
    const update = () => setHash(location.hash);
    const onHashChange = () => { hashEvents++; lastHash = location.hash; update(); };
    // Back/Forward after a pushState that changed only the query fires popstate but no
    // hashchange, so the legacy renderer would never see the route change. Re-dispatch one.
    const onPopState = () => {
      update();
      if (location.hash === lastHash) return;
      const seen = hashEvents;
      lastHash = location.hash;
      setTimeout(() => { if (hashEvents === seen) dispatchEvent(new HashChangeEvent("hashchange")); }, 0);
    };
    update();
    addEventListener("hashchange", onHashChange);
    addEventListener("popstate", onPopState);
    return () => { removeEventListener("hashchange", onHashChange); removeEventListener("popstate", onPopState); };
  }, []);
  const navigate = useCallback((target: string) => {
    if (target && location.hash !== target) location.hash = target;
  }, []);
  return { hash, navigate };
}
