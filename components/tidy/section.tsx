import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";

export const h2Cls = "m-0 mb-1.5 text-[22px] font-semibold tracking-[-0.015em]";
export const ledeCls = "m-0 mb-5 text-base text-muted-foreground";
/** Single-column page used by the Spending screens: no boxes, same gutters as Home. */
export const pageCls = "mx-auto w-full max-w-[720px] px-5 pb-16 pt-6 duo:px-10 duo:pt-10 lg:pt-12";
/** A list row whose detail is open beside the list (two-pane layout): a soft fill, no box border. */
export const selectedRowCls = "bg-muted shadow-[0_0_0_6px_var(--muted)]";
export const h1Cls = "m-0 text-[28px] font-semibold leading-tight tracking-[-0.02em]";

/** A section heading with an optional one-line lede; grouping is by whitespace, not boxes. */
export function Section({ id, title, lede, children, className }: { id: string; title: ReactNode; lede?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section aria-labelledby={id} className={cn("mb-14 min-w-0", className)}>
      <h2 id={id} className={h2Cls}>{title}</h2>
      {lede && <p className={ledeCls}>{lede}</p>}
      {children}
    </section>
  );
}

/** Day heading in muted text with an optional right-aligned muted total. */
export function DayHeading({ children, total, first }: { children: ReactNode; total?: ReactNode; first?: boolean }) {
  return (
    <h3 className={cn("m-0 mb-0.5 flex items-baseline justify-between gap-3 text-sm font-normal text-muted-foreground", !first && "mt-6")}>
      <span>{children}</span>{total !== undefined && <span>{total}</span>}
    </h3>
  );
}

/** Quiet back link to the parent screen. */
export function BackLink({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="-ml-1 mb-4 inline-flex min-h-[44px] items-center gap-0.5 rounded px-1 text-base text-muted-foreground cursor-pointer hover:text-foreground">
      <ChevronLeft className="h-4 w-4" aria-hidden />{label}
    </button>
  );
}

export function Loading({ label }: { label: string }) {
  return <div role="status" aria-label={label} aria-busy="true" className="space-y-6 px-5 py-10 lg:px-16">{[0, 1, 2].map((i) => <div key={i} className="h-24 max-w-xl animate-pulse rounded-2xl bg-muted motion-reduce:animate-none" />)}</div>;
}
export function Failed({ message, retry }: { message?: string; retry: () => void }) {
  return <div className="p-6 text-center"><p role="alert" className="mb-3 text-base">{message}</p><button type="button" onClick={retry} className="rounded text-base text-accent cursor-pointer hover:underline underline-offset-4">Try again</button></div>;
}
