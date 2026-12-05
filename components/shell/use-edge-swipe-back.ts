"use client";
import { useEffect } from "react";
// Installed (home-screen) iOS web apps have no back swipe; Safari tabs do. In the installed app only, a swipe in from
// the left edge on an inner page goes back one step in history, like Monzo. Main tab pages never swipe back.
const ROOTS = new Set(["", "#", "#dashboard", "#accounts", "#transactions", "#planner"]);
const EDGE = 24, MIN_DX = 70, MAX_DY = 60;
export function isInstalledApp(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(display-mode: standalone)").matches === true || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}
export function shouldSwipeBack(start: { x: number; y: number }, end: { x: number; y: number }, hash: string): boolean {
  return start.x <= EDGE && end.x - start.x >= MIN_DX && Math.abs(end.y - start.y) <= MAX_DY && !ROOTS.has(hash);
}
export function useEdgeSwipeBack() {
  useEffect(() => {
    if (!isInstalledApp()) return;
    let start: { x: number; y: number } | null = null;
    const down = (e: TouchEvent) => { const t = e.touches[0]; start = e.touches.length === 1 && t && t.clientX <= EDGE ? { x: t.clientX, y: t.clientY } : null; };
    const up = (e: TouchEvent) => {
      const t = e.changedTouches[0];
      if (start && t && shouldSwipeBack(start, { x: t.clientX, y: t.clientY }, location.hash) && history.length > 1) history.back();
      start = null;
    };
    addEventListener("touchstart", down, { passive: true });
    addEventListener("touchend", up, { passive: true });
    return () => { removeEventListener("touchstart", down); removeEventListener("touchend", up); };
  }, []);
}
