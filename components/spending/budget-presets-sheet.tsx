"use client";
import { useEffect, useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { BUDGET_PRESETS } from "@/lib/budgets/model";
import { formatMinor } from "@/lib/home/money";


/** Example budgets: picking one hands the preset to the budget sheet, where the user reviews it and saves. Nothing is saved here. */
export function BudgetPresetsSheet({ open, onOpenChange, onPick }: { open: boolean; onOpenChange: (open: boolean) => void; onPick: (index: number) => void }) {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => { setDesktop(window.matchMedia("(min-width:800px)").matches); }, [open]);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side={desktop ? "right" : "bottom"}>
        <SheetHeader><SheetTitle>Example budgets</SheetTitle><SheetDescription>Illustrative starting points, not recommendations. Review the target and tags before saving.</SheetDescription></SheetHeader>
        <ul className="m-0 flex list-none flex-col p-0">
          {BUDGET_PRESETS.map((p, i) => (
            <li key={p.name}>
              <button type="button" onClick={() => onPick(i)} className="grid min-h-[44px] w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded py-2.5 text-left cursor-pointer hover:text-accent">
                <span className="min-w-0"><span className="block text-[17px] leading-tight">{p.name}</span><span className="block truncate text-sm text-muted-foreground">{p.tags.join(", ")}</span></span>
                <span className="text-[17px]">{formatMinor(String(p.limit * 100))}</span>
              </button>
            </li>
          ))}
        </ul>
      </SheetContent>
    </Sheet>
  );
}
