"use client";
import { TABS, type TabKey } from "@/lib/ui/nav-model";
import { cn } from "@/lib/utils";
import type { PeekHighlights } from "@/lib/ui/peek-highlights";
import { ICONS } from "./icons";

const link = "relative flex w-full items-center rounded py-1.5 text-left text-base text-muted-foreground cursor-pointer hover:text-foreground";
const dot = "before:absolute before:-left-4 before:top-1/2 before:h-1.5 before:w-1.5 before:-translate-y-1/2 before:rounded-full before:bg-accent before:content-['']";
const slim = "flex w-full flex-col items-center gap-1 rounded-xl px-1 py-2 text-[12px] leading-tight text-muted-foreground cursor-pointer hover:text-foreground";

/** Quiet side rail. From the `duo` breakpoint it is a slim icon rail; from `xl` the full text rail with peeks. No boxes. */
export function DesktopRail({ active, onNavigate, onMenu, onAsk, onAskSheet, askOpen, highlights }: { highlights?: PeekHighlights; active: TabKey | null; onNavigate: (hash: string) => void; onMenu: () => void; onAsk: () => void; onAskSheet: () => void; askOpen: boolean }) {
  const MenuIcon = ICONS.menu, AskIcon = ICONS.ask;
  return (
    <>
      {/* Slim rail (720–1279px): icons with short labels, Everything else and Ask (a sheet) kept reachable. */}
      <div role="navigation" aria-label="Sections" className="hidden duo:flex xl:hidden sticky top-0 h-dvh w-[88px] shrink-0 flex-col items-stretch gap-1 overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(0.5rem,env(safe-area-inset-left))] pr-2 pt-[max(1.25rem,env(safe-area-inset-top))]">
        {TABS.map((tab) => {
          const Icon = ICONS[tab.icon];
          const lit = active === tab.key;
          return (
            <button key={tab.key} aria-current={lit ? "page" : undefined} onClick={() => onNavigate(tab.hash)} className={cn(slim, lit && "bg-foreground/12 text-foreground")}>
              <Icon className="h-5 w-5" strokeWidth={lit ? 2.2 : 1.7} aria-hidden />{tab.label}
            </button>
          );
        })}
        <button title="Everything else" onClick={onMenu} className={cn(slim, "mt-2")}>
          <MenuIcon className="h-5 w-5" strokeWidth={1.7} aria-hidden />More
        </button>
        <button onClick={onAskSheet} className={cn(slim, "mt-auto text-accent hover:text-accent")}>
          <AskIcon className="h-5 w-5" aria-hidden />Ask
        </button>
      </div>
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
    </>
  );
}
