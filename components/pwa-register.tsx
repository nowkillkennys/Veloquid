"use client";
import { useEffect } from "react";
import { registerServiceWorker } from "@/lib/client/push";
/** Registers the service worker once the user is signed in (rendered only by the signed-in page). */
export function PwaRegister() {
  useEffect(() => { void registerServiceWorker(); }, []);
  return null;
}
