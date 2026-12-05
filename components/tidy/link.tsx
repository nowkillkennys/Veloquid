import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/** Amber text link, used sparingly ("All bills", "20 to sort"). */
export const moreCls = "inline-flex min-h-[44px] items-center rounded text-base text-accent cursor-pointer hover:underline underline-offset-4 disabled:cursor-not-allowed disabled:opacity-50";
/** Muted text action ("Choose categories", "Edit"). */
export const quietCls = "inline-flex min-h-[44px] items-center rounded text-sm text-muted-foreground cursor-pointer hover:text-foreground underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:no-underline";
/** The one filled action on a sheet or form (Save, Tag 12). */
export const solidCls = "inline-flex min-h-[44px] items-center justify-center rounded-full bg-primary px-5 text-base font-semibold text-primary-foreground cursor-pointer disabled:cursor-not-allowed disabled:opacity-60";
/** Destructive confirm in a dialog. */
export const dangerCls = "inline-flex min-h-[44px] items-center justify-center rounded-full bg-danger px-5 text-base font-semibold text-danger-foreground cursor-pointer disabled:cursor-not-allowed disabled:opacity-60";

/** Plain field: an underline, not a box. Labels sit above in plain muted text. */
export const fieldCls = "min-h-[44px] w-full min-w-0 rounded-none border-0 border-b border-faint bg-transparent px-0.5 text-base text-foreground focus-visible:border-accent disabled:opacity-60";
export const labelCls = "mb-0.5 block text-sm text-muted-foreground";
export const checkCls = "flex min-h-[44px] items-start gap-2.5 py-2 text-base cursor-pointer";

export function TidyLink({ tone = "accent", className, ...button }: { tone?: "accent" | "muted" } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type">) {
  return <button type="button" {...button} className={cn(tone === "accent" ? moreCls : quietCls, className)} />;
}

/** Text toggle group (All / Out / In): the chosen one is foreground with an amber underline. */
export function Toggle<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex items-center gap-4">
      {options.map(([v, l]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}
          className={cn("min-h-[44px] rounded text-base cursor-pointer underline-offset-[6px] decoration-2", value === v ? "text-foreground underline decoration-accent" : "text-muted-foreground hover:text-foreground")}>{l}</button>
      ))}
    </div>
  );
}
