"use client";
import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import { TABS, type TabKey } from "@/lib/ui/nav-model";
import { cn } from "@/lib/utils";
import type { PeekHighlights } from "@/lib/ui/peek-highlights";
import { ICONS } from "./icons";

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
  return (
    <div className="xl:hidden">
      {peek && <button tabIndex={-1} aria-label="Close menu" className="fixed inset-0 z-40 bg-overlay cursor-default" onClick={() => setOpen(null)} />}
      {peek && (
        <div role="group" aria-label={peek.label} className="fixed inset-x-2 bottom-[84px] z-50 rounded-3xl border border-border bg-card px-4 py-1 text-card-foreground shadow-2xl motion-safe:animate-in motion-safe:slide-in-from-bottom-4 motion-safe:fade-in-0">
          {(highlights?.[peek.key as keyof PeekHighlights] ?? []).length > 0 && (
            <ul className="m-0 list-none border-b border-border p-0">
              {highlights![peek.key as keyof PeekHighlights].map((h) => <li key={h.label}><div className="flex items-baseline justify-between gap-3 py-2"><span className="min-w-0 truncate text-xs text-muted-foreground">{h.label}</span><span className={cn("tabular shrink-0 text-sm font-semibold", h.tone === "danger" && "text-danger")}>{h.tone === "danger" && <span className="sr-only">Overdue </span>}{h.value}</span></div></li>)}
            </ul>
          )}
          {peek.peek.map((link, i) => (
            <button key={link.hash} onClick={() => { setOpen(null); onNavigate(link.hash); }}
              className={cn("flex w-full items-center justify-between py-3 text-left text-sm cursor-pointer", i > 0 && "border-t border-border", i === 0 && "font-semibold text-primary")}>
              <span>{link.label}</span><ChevronRight className="h-4 w-4 text-muted-foreground" />
            </button>
          ))}
        </div>
      )}
      <div role="navigation" aria-label="Sections" className="fixed inset-x-2 bottom-2 z-50 flex gap-1 rounded-[26px] border border-border bg-glass p-1.5 backdrop-blur-xl pb-[max(0.375rem,env(safe-area-inset-bottom))]">
        {TABS.map((tab) => {
          const Icon = ICONS[tab.icon];
          const lit = active === tab.key;
          return (
            <button key={tab.key} aria-current={lit ? "page" : undefined} aria-expanded={tab.peek.length ? open === tab.key : undefined}
              onClick={() => { if (!tab.peek.length) { setOpen(null); onNavigate(tab.hash); } else setOpen(open === tab.key ? null : tab.key); }}
              className={cn("relative flex flex-1 flex-col items-center gap-0.5 rounded-2xl py-1.5 text-[10px] text-muted-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator", lit && "font-semibold text-foreground")}>
              {lit && <span aria-hidden className="absolute -top-1.5 left-1/4 right-1/4 h-0.5 rounded-full bg-indicator" />}
              <Icon className="h-5 w-5" strokeWidth={lit ? 2.3 : 1.7} aria-hidden />{tab.label}
            </button>
          );
        })}
        <button onClick={() => { setOpen(null); onAsk(); }}
          className="flex flex-1 flex-col items-center gap-0.5 rounded-2xl bg-ask py-1.5 text-[10px] font-bold text-ask-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator">
          <AskIcon className="h-5 w-5" aria-hidden />Ask
        </button>
      </div>
    </div>
  );
}
