"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { readPrefs, updatePrefs, type Attempt, type PrefsData, type PrefsResult, type UpdateOptions } from "@/lib/client/preferences";

/** Saved preferences (version + all fields) with a read-modify-write `save`. Re-reads when `trigger` changes. */
export function usePreferences(userId: string, trigger: unknown, onSaved: () => void) {
  const [prefs, setPrefs] = useState<{ version: number; data: PrefsData }>();
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);
  const [saving, setSaving] = useState(false);
  const attempt = useRef<Attempt>({ current: null }).current;
  const background = useRef(true);
  const first = useRef(true);
  const refresh = useCallback(() => { background.current = false; setTick((n) => n + 1); }, []);
  useEffect(() => {
    let alive = true;
    const bg = background.current && !first.current;
    first.current = false; background.current = true;
    void readPrefs(userId, bg).then((res) => {
      if (!alive) return;
      if (res.ok) { setPrefs({ version: res.version, data: res.data }); setError(""); } else setError(res.message);
    });
    return () => { alive = false; };
  }, [userId, tick, trigger]);
  const save = useCallback(async (patch: PrefsData, options?: UpdateOptions): Promise<PrefsResult> => {
    setSaving(true);
    const res = await updatePrefs(userId, patch, attempt, options);
    setSaving(false);
    refresh(); onSaved(); // a conflict also reloads the latest
    return res;
  }, [userId, attempt, refresh, onSaved]);
  return { prefs, error, saving, save, refresh };
}
