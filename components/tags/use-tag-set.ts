"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { readTagSet } from "@/lib/client/tags-command";
import type { TagSet } from "@/lib/tags/model";

/** Loads the saved tag set (version, detailed flag, tags, rules). Re-reads when `trigger` changes (workspace refresh). */
export function useTagSet(userId: string, trigger: unknown) {
  const [set, setSet] = useState<TagSet>();
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);
  const background = useRef(true);
  const first = useRef(true);
  const refresh = useCallback(() => { background.current = false; setTick((n) => n + 1); }, []);
  useEffect(() => {
    let alive = true;
    const bg = background.current && !first.current;
    first.current = false; background.current = true;
    void readTagSet(userId, bg).then((res) => {
      if (!alive) return;
      if (res.ok) { setSet(res.set); setError(""); } else setError(res.message);
    });
    return () => { alive = false; };
  }, [userId, tick, trigger]);
  return { set, error, refresh };
}
