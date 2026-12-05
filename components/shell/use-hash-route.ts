"use client";
import { useCallback, useEffect, useState } from "react";
import { flushSync } from "react-dom";
export function useHashRoute() {
  const [hash, setHash] = useState<string | null>(null);
  useEffect(() => {
    let lastHash = location.hash;
    let hashEvents = 0;
    let shown = location.hash;
    // Opening or leaving an account page morphs its card (shared view-transition name) like Monzo; everything else just swaps.
    const update = () => {
      const next = location.hash, prev = shown; shown = next;
      const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
      const w = window as Window & { __vqSkipTransition?: boolean };
      const involvesAccount = /^#accountdetail\b/.test(next) || /^#accountdetail\b/.test(prev);
      const animate = involvesAccount && prev !== next && typeof doc.startViewTransition === "function" && !w.__vqSkipTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches;
      w.__vqSkipTransition = false;
      if (animate) doc.startViewTransition!(() => flushSync(() => setHash(next))); else setHash(next);
    };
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
