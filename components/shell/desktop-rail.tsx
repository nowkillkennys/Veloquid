"use client";
import { TABS, type TabKey } from "@/lib/ui/nav-model";
import { cn } from "@/lib/utils";
import { ICONS } from "./icons";

export function DesktopRail({ active, onNavigate, onMenu }: { active: TabKey | null; onNavigate: (hash: string) => void; onMenu: () => void }) {
  const MenuIcon = ICONS.menu;
  return (
    <div role="navigation" aria-label="Sections" className="hidden xl:flex w-60 shrink-0 flex-col gap-1 border-r border-border bg-glass p-4 backdrop-blur-xl">
      <div className="mb-4 flex items-center gap-2 px-2 text-lg font-semibold"><img src="/assets/veloquid.svg" alt="" className="h-7 w-7" />Veloquid</div>
      {TABS.map((tab) => {
        const Icon = ICONS[tab.icon];
        const lit = active === tab.key;
        return (
          <div key={tab.key}>
            <button aria-current={lit ? "page" : undefined} onClick={() => onNavigate(tab.hash)}
              className={cn("relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-muted-foreground hover:bg-muted cursor-pointer", lit && "bg-muted font-semibold text-foreground")}>
              {lit && <span aria-hidden className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full bg-indicator" />}
              <Icon className="h-5 w-5" aria-hidden />{tab.label}
            </button>
            {lit && tab.peek.length > 0 && (
              <div className="ml-11 flex flex-col py-1">
                {tab.peek.map((l) => (
                  <button key={l.hash} onClick={() => onNavigate(l.hash)} className="py-1.5 text-left text-xs text-muted-foreground hover:text-foreground cursor-pointer">{l.label}</button>
                ))}
              </div>
            )}
          </div>
        );
      })}
      <button onClick={onMenu} className="mt-auto flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-muted-foreground hover:bg-muted cursor-pointer">
        <MenuIcon className="h-5 w-5" aria-hidden />Everything else
      </button>
    </div>
  );
}
