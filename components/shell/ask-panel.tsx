"use client";
import { useRef, useState } from "react";
import { Sparkles, X } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { askAi, aiProblem, PROBLEM_TEXT, type AiProblem } from "@/lib/client/ai-api";
import { isAiRoute, type AiSuggestion } from "@/lib/ai/routes";
import { normaliseHash } from "@/lib/ui/nav-model";
import { field, focus, hint, lbl, primaryBtn } from "@/components/settings/frame";
import { moreCls } from "@/components/tidy/link";


function AskBody({ userId, hash, onNavigate, onClose }: { userId: string; hash: string | null; onNavigate: (hash: string) => void; onClose?: () => void }) {
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<{ text: string; suggestions: AiSuggestion[] } | null>(null);
  const [problem, setProblem] = useState<AiProblem | null>(null);
  const run = useRef(0);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const q = question.trim();
    if (!q || busy) return;
    const id = ++run.current;
    setBusy(true); setProblem(null);
    const here = normaliseHash(hash ?? "#dashboard");
    try {
      const r = await askAi(userId, q, isAiRoute(here) ? here : "#dashboard");
      if (id === run.current) setAnswer({ text: r.answer, suggestions: r.suggestions });
    } catch (error) {
      if (id === run.current) { setProblem(aiProblem(error)); setAnswer(null); }
    } finally { if (id === run.current) setBusy(false); }
  }
  const go = (route: string) => { onClose?.(); onNavigate(route); };
  return (
    <div className={`flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto text-base ${onClose ? "" : "p-5"}`}>
      <form onSubmit={submit} className="flex flex-col gap-2">
        <div><label htmlFor="ask-question" className={lbl}>Ask about your money</label>
          <textarea id="ask-question" value={question} maxLength={500} rows={3} onChange={(e) => setQuestion(e.target.value)} placeholder="e.g. What did I spend on eating out this month?" className={`${field} resize-none py-2`} /></div>
        <button type="submit" disabled={busy || !question.trim()} className={`${primaryBtn} gap-2 self-end`}><Sparkles className="h-4 w-4" aria-hidden />{busy ? "Thinking…" : "Ask"}</button>
      </form>
      <div aria-live="polite" className="flex flex-col gap-2">
        {problem && (
          <div role="status" className="flex flex-col items-start">
            <p className="m-0">{PROBLEM_TEXT[problem]}</p>
            {(problem === "off" || problem === "unconfigured") && <button type="button" onClick={() => go("#aisettings")} className={`${moreCls} ${focus}`}>Open Insights &amp; AI</button>}
          </div>
        )}
        {answer && (
          <section aria-label="Answer" className="flex flex-col gap-2">
            <p className="m-0 flex items-center gap-1.5 text-sm text-ask"><Sparkles className="h-3.5 w-3.5" aria-hidden />AI answer</p>
            <p className="m-0 whitespace-pre-wrap">{answer.text}</p>
            {answer.suggestions.length > 0 && <div className="flex flex-wrap gap-x-5">{answer.suggestions.map((s) => <button key={s.route + s.label} type="button" onClick={() => go(s.route)} className={`${moreCls} ${focus}`}>{s.label}</button>)}</div>}
            <p className={hint}>A suggestion from AI, not financial advice. Nothing is changed or saved.</p>
          </section>
        )}
      </div>
      <p className={`${hint} mt-auto`}>Questions and a summary of your saved data are sent to Google Gemini. <button type="button" onClick={() => go("#aisettings")} className={`rounded text-foreground underline underline-offset-4 cursor-pointer ${focus}`}>Insights &amp; AI settings</button></p>
    </div>
  );
}

export function AskPanel({ open, onOpenChange, desktopOpen, onDesktopClose, userId, hash, onNavigate }: { open: boolean; onOpenChange: (v: boolean) => void; desktopOpen: boolean; onDesktopClose: () => void; userId: string; hash: string | null; onNavigate: (hash: string) => void }) {
  return (
    <>
      {desktopOpen && (
        <aside aria-label="Ask" className="hidden xl:flex w-80 shrink-0 flex-col border-l border-border bg-glass backdrop-blur-xl">
          <div className="flex items-center gap-2 px-5 pt-5 text-lg font-semibold"><Sparkles className="h-4 w-4 text-ask" aria-hidden /><span className="flex-1">Ask</span>
            <button type="button" aria-label="Close Ask panel" onClick={onDesktopClose} className={`rounded-lg p-1.5 text-muted-foreground hover:text-foreground cursor-pointer ${focus}`}><X className="h-4 w-4" aria-hidden /></button></div>
          <AskBody userId={userId} hash={hash} onNavigate={onNavigate} />
        </aside>
      )}
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="bottom" className="xl:hidden min-h-[50dvh]">
          <SheetHeader><SheetTitle className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-ask" aria-hidden />Ask</SheetTitle><SheetDescription>Your money assistant</SheetDescription></SheetHeader>
          <AskBody userId={userId} hash={hash} onNavigate={onNavigate} onClose={() => onOpenChange(false)} />
        </SheetContent>
      </Sheet>
    </>
  );
}
