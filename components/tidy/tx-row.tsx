import type { ButtonHTMLAttributes } from "react";
import { displayName } from "@/lib/ui/display-name";
import { formatMinor } from "@/lib/home/money";
import { merchantTile } from "@/lib/home/tidy";
import { cn } from "@/lib/utils";

/** Initials logo tile in a stable merchant colour. */
export function MerchantTile({ name, size = 40 }: { name: string; size?: 40 | 48 }) {
  const tile = merchantTile(name);
  return <span aria-hidden className={cn("grid shrink-0 place-items-center rounded-xl font-bold tracking-[-0.02em] text-white", size === 48 ? "h-12 w-12 text-[15px]" : "h-10 w-10 text-[13px]")} style={{ background: tile.color }}>{tile.initials}</span>;
}

/** A transaction (or bill) row: tile, name, "<Category>, <account>" underneath, amount on the right (money in is mint with "+"). */
export function TxRow({ name, detail, amountMinor, detailClass, className, ...button }: { name: string; detail: string; amountMinor: bigint | string; detailClass?: string } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type" | "children">) {
  const amount = BigInt(amountMinor);
  return (
    <button type="button" {...button} className={cn("grid w-full grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3.5 rounded py-2.5 text-left cursor-pointer", className)}>
      <MerchantTile name={name} />
      <span className="min-w-0"><span className="block truncate text-[17px] leading-tight">{displayName(name)}</span><span className={cn("block truncate text-sm text-muted-foreground", detailClass)}>{detail}</span></span>
      <span className={cn("text-right text-[17px]", amount > 0n && "text-money-in")}>{amount > 0n ? `+${formatMinor(amount)}` : formatMinor(amount)}</span>
    </button>
  );
}
