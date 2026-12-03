import * as React from "react";
import { cn } from "@/lib/utils";
export function Card({ className, ...props }: React.ComponentProps<"section">) {
  return <section className={cn("rounded-3xl border border-border bg-card p-4 text-card-foreground", className)} {...props} />;
}
export function CardTitle({ className, ...props }: React.ComponentProps<"h2">) {
  return <h2 className={cn("mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground", className)} {...props} />;
}
