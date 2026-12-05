import type { Budget, Progress } from "@/lib/budgets/model";
import { formatMinor } from "@/lib/home/money";
import { budgetTone, remainingText, toneColour } from "@/lib/spending/tidy";
import { iconFor } from "@/components/tidy/ring";
import { cn } from "@/lib/utils";

/** One budget allocation: icon dot, name, remaining (or over), target on the right, a thin bar and the % used underneath. */
export function BudgetRow({ budget: b, progress: p, color, iconName, onOpen, heading = false }: { color?: string; iconName?: string; budget: Budget; progress: Progress; onOpen?: () => void; heading?: boolean }) {
  const tone = budgetTone(p.spentMinor, BigInt(b.limitMinor)), Icon = iconFor(iconName ?? b.name);
  const name = heading
    ? <h1 id="budget-detail-title" className="m-0 truncate text-[28px] font-semibold leading-tight tracking-[-0.02em]">{b.name}</h1>
    : <button type="button" data-budget-open={b.id} aria-label={`Details for ${b.name}`} onClick={onOpen} className="block max-w-full truncate rounded py-0.5 text-left text-[17px] leading-tight cursor-pointer hover:underline underline-offset-4">{b.name}</button>;
  return (
    <div>
      <div className="grid grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-3">
        <span aria-hidden className="grid h-8 w-8 place-items-center rounded-full" style={{ background: color ?? b.color }}><Icon width={16} height={16} color="#151a2e" strokeWidth={2.2} /></span>
        <div className="min-w-0">{name}<span className={cn("block text-sm", tone === "over" ? "text-danger" : "text-muted-foreground")}>{remainingText(p.remainingMinor)}</span></div>
        <span className="text-right text-[17px]">{formatMinor(b.limitMinor)}</span>
      </div>
      <div role="progressbar" aria-label={`${b.name} budget`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={p.barPercent}
        aria-valuetext={`${p.percent}% used${p.over ? ", over budget" : ""}`} className="mt-2 h-1 overflow-hidden rounded-full bg-faint sm:ml-[44px]">
        <i className="block h-full rounded-full" style={{ width: `${p.barPercent}%`, background: toneColour[tone] }} />
      </div>
      <p className="m-0 mt-1 text-[13px] text-muted-foreground sm:ml-[44px]">{p.percent}% used, {formatMinor(p.spentMinor)} of {formatMinor(b.limitMinor)}</p>
    </div>
  );
}
