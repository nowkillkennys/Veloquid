import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ListLink { key: string; label: string; hint?: string; icon?: LucideIcon; onClick: () => void; disabled?: boolean; danger?: boolean }

/** Destinations grouped under a quiet heading: small icon, label, optional muted one-line description. No boxes or rules. */
export function LinkGroup({ id, title, links, compact }: { id: string; title?: ReactNode; links: ListLink[]; compact?: boolean }) {
  const Wrap = title ? "section" : "div";
  return (
    <Wrap {...(title ? { "aria-labelledby": id } : {})} className="min-w-0">
      {title && <h2 id={id} className="m-0 mb-1 text-sm font-normal text-muted-foreground">{title}</h2>}
      <ul className="m-0 flex list-none flex-col p-0">
        {links.map(({ key, label, hint, icon: Icon, onClick, disabled, danger }) => (
          <li key={key}>
            <button type="button" onClick={onClick} disabled={disabled}
              className={cn("group flex min-h-[44px] w-full items-start gap-3 rounded-lg text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator disabled:cursor-not-allowed disabled:opacity-60", compact ? "py-2" : "py-2.5", danger && "text-danger")}>
              {Icon && <Icon className={cn("mt-0.5 h-5 w-5 shrink-0", danger ? "text-danger" : "text-muted-foreground group-hover:text-foreground")} aria-hidden />}
              <span className="min-w-0 flex-1">
                <span className="block text-base group-hover:underline underline-offset-4">{label}</span>
                {hint && <span className="block text-sm text-muted-foreground">{hint}</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Wrap>
  );
}
