"use client";
import { useCallback, useEffect, useState } from "react";
export function useHashRoute() {
  const [hash, setHash] = useState<string | null>(null);
  useEffect(() => {
    const update = () => setHash(location.hash);
    update();
    addEventListener("hashchange", update);
    return () => removeEventListener("hashchange", update);
  }, []);
  const navigate = useCallback((target: string) => {
    if (target && location.hash !== target) location.hash = target;
  }, []);
  return { hash, navigate };
}
