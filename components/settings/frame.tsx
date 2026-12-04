"use client";
import { ChevronLeft } from "lucide-react";

export const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator";
export const btn = `inline-flex min-h-[44px] items-center justify-center rounded-xl border border-border px-4 text-sm font-medium cursor-pointer hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50 ${focus}`;
export const primaryBtn = `inline-flex min-h-[44px] items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${focus}`;
export const field = `min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-sm disabled:opacity-60 ${focus}`;
export const lbl = "mb-1 block text-xs text-muted-foreground";

/** Page chrome shared by the settings screens: back link, one h1, optional intro. */
export function Frame({ title, back, backLabel, onNavigate, children }: { title: string; back: string; backLabel: string; onNavigate: (hash: string) => void; children: React.ReactNode }) {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3 p-4">
      <button type="button" onClick={() => onNavigate(back)} className={`inline-flex min-h-[44px] items-center gap-1 self-start rounded-xl px-1 text-sm font-semibold text-primary cursor-pointer ${focus}`}><ChevronLeft className="h-4 w-4" aria-hidden />{backLabel}</button>
      <h1 className="text-lg font-semibold">{title}</h1>
      {children}
    </div>
  );
}
export function Loading({ label }: { label: string }) {
  return <div role="status" aria-label={label} aria-busy="true" className="space-y-3 p-4">{[0, 1].map((i) => <div key={i} className="h-24 animate-pulse rounded-3xl bg-muted motion-reduce:animate-none" />)}</div>;
}
export function Failed({ message, retry }: { message?: string; retry: () => void }) {
  return <div className="p-6 text-center"><p role="alert" className="mb-3 text-sm">{message}</p><button onClick={retry} className={`min-h-[44px] rounded-xl border border-border px-4 py-2 text-sm cursor-pointer ${focus}`}>Try again</button></div>;
}
