"use client";
import type { ReactNode } from "react";
import { BackLink, h1Cls, pageCls } from "@/components/tidy/section";
import { fieldCls, labelCls, quietCls, solidCls } from "@/components/tidy/link";
import { cn } from "@/lib/utils";

export const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator";
/** Secondary action: muted text, no box. */
export const btn = cn(quietCls, "text-base", focus);
/** The one filled action of a form or section. */
export const primaryBtn = cn(solidCls, focus);
/** Plain underline field; labels sit above in muted text. */
export const field = fieldCls;
export const lbl = labelCls;
/** Multi-line text: a soft filled area (an underline alone gives no sense of the writing space). */
export const area = "block w-full min-w-0 rounded-lg border-0 bg-muted px-3 py-2 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator disabled:opacity-60";
/** File picker: plain text with a soft pill button. */
export const fileCls = "block w-full min-w-0 py-2 text-base text-muted-foreground file:mr-3 file:min-h-[44px] file:cursor-pointer file:rounded-full file:border-0 file:bg-muted file:px-4 file:text-base file:text-foreground disabled:opacity-60";
export const hint = "m-0 text-sm text-muted-foreground";
/** Small switch/checkbox input, amber when on. */
export const tick = "h-5 w-5 shrink-0 cursor-pointer accent-[var(--accent)]";

/** Page chrome shared by the settings screens: quiet back link, one h1, then sections grouped by whitespace. */
export function Frame({ title, back, backLabel, onNavigate, children }: { title: string; back: string; backLabel: string; onNavigate: (hash: string) => void; children: ReactNode }) {
  return (
    <div className={pageCls}>
      <BackLink label={backLabel} onClick={() => onNavigate(back)} />
      <h1 className={cn(h1Cls, "mb-8")}>{title}</h1>
      <div className="flex min-w-0 flex-col gap-10">{children}</div>
    </div>
  );
}

/** A titled group inside a settings page: heading, optional one-line lede, content. No box. */
export function Part({ id, title, lede, children, className }: { id: string; title: ReactNode; lede?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section aria-labelledby={id} className={cn("flex min-w-0 flex-col gap-3", className)}>
      <div>
        <h2 id={id} className="m-0 text-lg font-semibold tracking-[-0.01em]">{title}</h2>
        {lede && <p className={cn(hint, "mt-1")}>{lede}</p>}
      </div>
      {children}
    </section>
  );
}

/** A setting toggle as a plain row: label and one-line explanation on the left, switch on the right. */
export function SwitchRow({ label, hint: explain, checked, busy, onChange }: { label: ReactNode; hint?: ReactNode; checked: boolean; busy: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-4 py-1.5">
      <span className="min-w-0"><span className="block text-base">{label}</span>{explain && <span className="block text-sm text-muted-foreground">{explain}</span>}</span>
      <input type="checkbox" role="switch" checked={checked} disabled={busy} onChange={(e) => onChange(e.target.checked)} className={tick} />
    </label>
  );
}

/** Saved/failed lines under a form. */
export function Notes({ note, bad }: { note?: string; bad?: string }) {
  return <>{note && <p role="status" className={hint}>{note}</p>}{bad && <p role="alert" className="m-0 text-sm text-danger">{bad}</p>}</>;
}

export function Loading({ label }: { label: string }) {
  return <div role="status" aria-label={label} aria-busy="true" className={cn(pageCls, "space-y-6")}>{[0, 1].map((i) => <div key={i} className="h-20 max-w-xl animate-pulse rounded-2xl bg-muted motion-reduce:animate-none" />)}</div>;
}
export function Failed({ message, retry }: { message?: string; retry: () => void }) {
  return <div className="p-6 text-center"><p role="alert" className="mb-3 text-base">{message}</p><button type="button" onClick={retry} className={cn("rounded text-base text-accent cursor-pointer hover:underline underline-offset-4", focus)}>Try again</button></div>;
}
