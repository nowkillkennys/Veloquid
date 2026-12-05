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
    const page = () => document.querySelector<HTMLElement>("[data-vq-page]");
    const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
    let start: { x: number; y: number } | null = null, dragging = false;
    const reset = (el: HTMLElement | null, animate: boolean) => {
      if (!el) return;
      el.style.transition = animate ? "transform .25s cubic-bezier(.2,.7,.2,1)" : "";
      el.style.transform = "";
      el.style.boxShadow = "";
    };
    const down = (e: TouchEvent) => {
      const t = e.touches[0];
      start = e.touches.length === 1 && t && t.clientX <= EDGE && !ROOTS.has(location.hash.split("?")[0]) ? { x: t.clientX, y: t.clientY } : null;
      dragging = false;
    };
    const move = (e: TouchEvent) => {
      const t = e.touches[0], el = page();
      if (!start || !t || !el) return;
      const dx = t.clientX - start.x, dy = t.clientY - start.y;
      if (!dragging) { if (Math.abs(dy) > MAX_DY && Math.abs(dy) > dx) { start = null; return; } if (dx < 8) return; dragging = true; }
      if (reduced()) return;
      el.style.transition = "none";
      el.style.transform = `translateX(${Math.max(0, dx)}px)`;
      el.style.boxShadow = "-12px 0 24px rgba(0,0,0,.18)";
    };
    const up = (e: TouchEvent) => {
      const t = e.changedTouches[0], el = page();
      if (start && t && shouldSwipeBack(start, { x: t.clientX, y: t.clientY }, location.hash.split("?")[0]) && history.length > 1) {
        // Finish the slide, then go back without the card morph (the finger already animated it).
        (window as Window & { __vqSkipTransition?: boolean }).__vqSkipTransition = true;
        if (el && !reduced()) { el.style.transition = "transform .18s ease-out"; el.style.transform = "translateX(100%)"; setTimeout(() => { history.back(); requestAnimationFrame(() => reset(el, false)); }, 170); }
        else history.back();
      } else if (dragging) reset(el, true);
      start = null; dragging = false;
    };
    addEventListener("touchstart", down, { passive: true });
    addEventListener("touchmove", move, { passive: true });
    addEventListener("touchend", up, { passive: true });
    addEventListener("touchcancel", up, { passive: true });
    return () => { removeEventListener("touchstart", down); removeEventListener("touchmove", move); removeEventListener("touchend", up); removeEventListener("touchcancel", up); };
  }, []);
}
