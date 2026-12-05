import { coverageLine } from "@/lib/home/tidy";
import { cn } from "@/lib/utils";

/** Mint dot "All covered by …" or danger dot "Short by …" (Home's Coming up and the top of Bills). */
export function CoverageLine({ coverage, hasPayday, className }: { coverage: Parameters<typeof coverageLine>[0]; hasPayday: boolean; className?: string }) {
  const line = coverageLine(coverage, hasPayday), short = line.tone === "short";
  return (
    <p className={cn("m-0 flex items-baseline gap-2.5 text-base", short && "text-danger", className)}>
      <i aria-hidden className={cn("h-2 w-2 shrink-0 -translate-y-px rounded-full", short ? "bg-danger" : "bg-money-in")} />{line.text}
    </p>
  );
}
