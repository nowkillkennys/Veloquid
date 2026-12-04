"use client";
import { useEffect } from "react";
import { monzoScheduler } from "./scheduler";

/** Mount once (AppShell): status read, then the automatic refresh loop while this signed-in page lives. */
export function useMonzoScheduler(userId: string) {
  useEffect(() => {
    void monzoScheduler.start(userId);
    const detach = monzoScheduler.attach(window, document);
    return () => { detach(); monzoScheduler.stop(); };
  }, [userId]);
}
