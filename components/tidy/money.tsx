import { splitMoney } from "@/lib/home/tidy";

/** An amount with the pence dimmed: £1,486<span>.20</span>. `sign` adds "+" for money in. */
export function Money({ minor, pence = "text-muted-foreground font-normal", sign = false }: { minor: bigint; pence?: string; sign?: boolean }) {
  const m = splitMoney(minor);
  return <>{sign && minor > 0n ? "+" : ""}{m.whole}<span className={pence}>{m.pence}</span></>;
}
