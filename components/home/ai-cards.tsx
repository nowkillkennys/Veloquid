"use client";
import { useCallback, useEffect, useState } from "react";
import { ChevronRight, Sparkles } from "lucide-react";
import { Card, CardTitle } from "@/components/ui/card";
import { aiProblem, loadAiCards, type AiProblem } from "@/lib/client/ai-api";
import type { AiCard } from "@/lib/ai/routes";

type View = { kind: "loading" } | { kind: "cards"; cards: AiCard[]; canRefresh: boolean; profileUpdated: boolean } | { kind: "problem"; problem: AiProblem };

/** Home insight cards: generated automatically by the server (once per day), held in component state only. */
export function AiCards({ userId, onNavigate }: { userId: string; onNavigate: (hash: string) => void }) {
  const [view, setView] = useState<View>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const load = useCallback(async (refresh: boolean, signal?: AbortSignal) => {
    setBusy(true);
    try {
      const r = await loadAiCards(userId, refresh, signal);
      if (!signal?.aborted) setView({ kind: "cards", cards: r.cards, canRefresh: r.canRefresh, profileUpdated: r.profileUpdated });
    } catch (error) { if (!signal?.aborted) setView({ kind: "problem", problem: aiProblem(error) }); }
    finally { if (!signal?.aborted) setBusy(false); }
  }, [userId]);
  useEffect(() => { const c = new AbortController(); void load(false, c.signal); return () => c.abort(); }, [load]);
  if (view.kind === "loading") return <div role="status" aria-label="Loading AI insights" aria-busy="true" className="h-20 animate-pulse rounded-3xl bg-muted motion-reduce:animate-none xl:col-span-2" />;
  if (view.kind === "problem") {
    if (view.problem === "unconfigured") return null;
    return (
      <p role="status" className="flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground xl:col-span-2"><Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden />
        {view.problem === "off" ? <>Automatic AI is off — <button type="button" onClick={() => onNavigate("#aisettings")} className="font-semibold text-primary underline-offset-2 hover:underline cursor-pointer">turn on in Insights &amp; AI</button></> : "AI insights are unavailable right now."}</p>
    );
  }
  return (
    <Card role="region" aria-label="AI insights" className="xl:col-span-2">
      <div className="flex items-center justify-between gap-2"><CardTitle className="mb-0"><span className="text-ask"><span aria-hidden>✦</span> AI</span> insights</CardTitle>
        {view.canRefresh && <button type="button" disabled={busy} onClick={() => void load(true)} className="min-h-[44px] rounded-xl px-2 text-sm font-semibold text-primary cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator">{busy ? "Refreshing…" : "Refresh"}</button>}</div>
      <ul className="m-0 flex list-none flex-col p-0">
        {view.cards.map((c) => (
          <li key={c.title + c.body} className="py-2 text-sm">
            {c.route
              ? <button type="button" onClick={() => onNavigate(c.route!)} className="flex w-full items-start gap-2 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator"><span className="min-w-0 flex-1"><span className="block font-semibold">{c.title}</span><span className="block text-muted-foreground">{c.body}</span></span><ChevronRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden /></button>
              : <><span className="block font-semibold">{c.title}</span><span className="block text-muted-foreground">{c.body}</span></>}
          </li>
        ))}
      </ul>
      {view.profileUpdated && <p className="text-xs text-muted-foreground"><span aria-hidden className="text-ask">✦</span> AI updated your money profile · <button type="button" onClick={() => onNavigate("#aisettings")} className="font-semibold text-primary underline-offset-2 hover:underline cursor-pointer">Review</button></p>}
      <p className="text-xs text-muted-foreground">Suggestions from AI based on your saved data, not financial advice.</p>
    </Card>
  );
}
