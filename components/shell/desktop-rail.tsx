"use client";
import { TABS, type TabKey } from "@/lib/ui/nav-model";
import { cn } from "@/lib/utils";
import type { PeekHighlights } from "@/lib/ui/peek-highlights";

const link = "relative flex w-full items-center rounded py-1.5 text-left text-base text-muted-foreground cursor-pointer hover:text-foreground";
const dot = "before:absolute before:-left-4 before:top-1/2 before:h-1.5 before:w-1.5 before:-translate-y-1/2 before:rounded-full before:bg-accent before:content-['']";

/** Quiet text rail: current page = foreground text and a small amber dot; no boxes. */
export function DesktopRail({ active, onNavigate, onMenu, onAsk, askOpen, highlights }: { highlights?: PeekHighlights; active: TabKey | null; onNavigate: (hash: string) => void; onMenu: () => void; onAsk: () => void; askOpen: boolean }) {
  return (
    <div role="navigation" aria-label="Sections" className="hidden xl:flex sticky top-0 h-dvh w-[200px] shrink-0 flex-col gap-1.5 px-7 py-10">
      <div className="mb-9 text-xl font-[650]">Veloquid</div>
      {TABS.map((tab) => {
        const lit = active === tab.key;
        const notes = highlights?.[tab.key as keyof PeekHighlights] ?? [];
        return (
          <div key={tab.key}>
            <button aria-current={lit ? "page" : undefined} onClick={() => onNavigate(tab.hash)} className={cn(link, lit && cn("text-foreground", dot))}>{tab.label}</button>
            {lit && tab.peek.length > 0 && (
              <div className="flex flex-col pb-2 pl-3">
                {notes.length > 0 && (
                  <ul className="m-0 mb-1 list-none p-0">
                    {notes.map((h) => <li key={h.label} className="py-0.5 text-[13px] text-muted-foreground"><span className="block truncate">{h.label}</span><span className={cn("text-sm text-foreground", h.tone === "danger" && "text-danger")}>{h.tone === "danger" && <span className="sr-only">Overdue </span>}{h.value}</span></li>)}
                  </ul>
                )}
                {tab.peek.map((l) => (
                  <button key={l.hash} onClick={() => onNavigate(l.hash)} className="rounded py-1 text-left text-sm text-muted-foreground cursor-pointer hover:text-foreground">{l.label}</button>
                ))}
              </div>
            )}
          </div>
        );
      })}
      <button onClick={onMenu} className={cn(link, "mt-2")}>Everything else</button>
      <button aria-expanded={askOpen} onClick={onAsk} className={cn(link, "mt-auto text-foreground")}>{askOpen ? "Close Ask" : "Ask"}</button>
    </div>
  );
}
