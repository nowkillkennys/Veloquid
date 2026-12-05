"use client";
import { useEffect, useState } from "react";
import { TABS, type TabKey } from "@/lib/ui/nav-model";
import { cn } from "@/lib/utils";
import type { PeekHighlights } from "@/lib/ui/peek-highlights";
import { ICONS } from "./icons";

/** Mobile floating pill tab bar. Tabs with sub-pages open a small sheet of links above the bar. */
export function PillDock({ active, onNavigate, onAsk, highlights }: { highlights?: PeekHighlights; active: TabKey | null; onNavigate: (hash: string) => void; onAsk: () => void }) {
  const [open, setOpen] = useState<TabKey | null>(null);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(null); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [open]);
  const peek = TABS.find((t) => t.key === open);
  const AskIcon = ICONS.ask;
  const item = "flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-full px-1 py-1.5 text-[11px] text-muted-foreground cursor-pointer";
  return (
    <div className="duo:hidden">
      {peek && <button tabIndex={-1} aria-label="Close menu" className="fixed inset-0 z-40 bg-overlay cursor-default" onClick={() => setOpen(null)} />}
      {peek && (
        <div role="group" aria-label={peek.label} className="fixed inset-x-3 bottom-[calc(84px+env(safe-area-inset-bottom))] z-50 rounded-3xl bg-card px-5 py-2 text-card-foreground shadow-2xl motion-safe:animate-in motion-safe:slide-in-from-bottom-4 motion-safe:fade-in-0">
          {(highlights?.[peek.key as keyof PeekHighlights] ?? []).length > 0 && (
            <ul className="m-0 mb-1 list-none p-0">
              {highlights![peek.key as keyof PeekHighlights].map((h) => <li key={h.label}><div className="flex items-baseline justify-between gap-3 py-1.5"><span className="min-w-0 truncate text-sm text-muted-foreground">{h.label}</span><span className={cn("shrink-0 text-base", h.tone === "danger" && "text-danger")}>{h.tone === "danger" && <span className="sr-only">Overdue </span>}{h.value}</span></div></li>)}
            </ul>
          )}
          {peek.peek.map((link, i) => (
            <button key={link.hash} onClick={() => { setOpen(null); onNavigate(link.hash); }}
              className={cn("block w-full rounded py-2.5 text-left text-base cursor-pointer", i === 0 ? "text-accent" : "text-foreground")}>
              {link.label}
            </button>
          ))}
        </div>
      )}
      <div role="navigation" aria-label="Sections" className="fixed inset-x-3 bottom-[calc(10px+env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-md gap-1 rounded-full bg-glass p-1.5 shadow-[0_8px_30px_rgba(0,0,0,.3)] backdrop-blur-[14px]">
        {TABS.map((tab) => {
          const Icon = ICONS[tab.icon];
          const lit = active === tab.key;
          return (
            <button key={tab.key} aria-current={lit ? "page" : undefined} aria-expanded={tab.peek.length ? open === tab.key : undefined}
              onClick={() => { if (!tab.peek.length) { setOpen(null); onNavigate(tab.hash); } else setOpen(open === tab.key ? null : tab.key); }}
              className={cn(item, lit && "bg-foreground/12 text-foreground")}>
              <Icon className="h-5 w-5" strokeWidth={lit ? 2.2 : 1.7} aria-hidden />{tab.label}
            </button>
          );
        })}
        <button onClick={() => { setOpen(null); onAsk(); }} className={cn(item, "text-accent")}>
          <AskIcon className="h-5 w-5" aria-hidden />Ask
        </button>
      </div>
    </div>
  );
}
