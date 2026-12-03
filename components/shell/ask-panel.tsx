"use client";
import { Sparkles } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";

function AskBody() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-sm text-muted-foreground">
      <Sparkles className="h-8 w-8 text-ask" aria-hidden />
      <p className="font-semibold text-foreground">✦ Ask is coming soon</p>
      <p>The assistant arrives in a later stage of the redesign. For now, Money insights lives under Bills.</p>
    </div>
  );
}

export function AskPanel({ open, onOpenChange, desktopOpen }: { open: boolean; onOpenChange: (v: boolean) => void; desktopOpen: boolean }) {
  return (
    <>
      {desktopOpen && (
        <aside aria-label="Ask" className="hidden xl:flex w-80 shrink-0 flex-col border-l border-border bg-glass backdrop-blur-xl">
          <div className="flex items-center gap-2 border-b border-border p-4 font-semibold"><Sparkles className="h-4 w-4 text-ask" aria-hidden />Ask</div>
          <AskBody />
        </aside>
      )}
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="bottom" className="xl:hidden min-h-[50dvh]">
          <SheetHeader><SheetTitle>✦ Ask</SheetTitle><SheetDescription>Your money assistant</SheetDescription></SheetHeader>
          <AskBody />
        </SheetContent>
      </Sheet>
    </>
  );
}
