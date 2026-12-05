"use client";
import { useCallback, useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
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
  if (view.kind === "loading") return <div role="status" aria-label="Loading AI insights" aria-busy="true" className="mb-14 h-20 animate-pulse rounded-2xl bg-muted motion-reduce:animate-none" />;
  if (view.kind === "problem") {
    if (view.problem === "unconfigured") return null;
    return (
      <p role="status" className="mb-14 flex flex-wrap items-center gap-x-1 self-start text-sm text-muted-foreground"><Sparkles className="h-3.5 w-3.5 text-accent" aria-hidden />
        {view.problem === "off" ? <>Automatic AI is off. <button type="button" onClick={() => onNavigate("#aisettings")} className="rounded text-accent underline-offset-4 hover:underline cursor-pointer">Turn it on in Insights &amp; AI</button></> : "AI insights are unavailable right now."}</p>
    );
  }
  return (
    <section role="region" aria-labelledby="home-ai" className="mb-14 min-w-0 lg:mb-16">
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <h2 id="home-ai" className="m-0 text-[22px] font-semibold tracking-[-0.015em]">AI insights</h2>
        {view.canRefresh && <button type="button" disabled={busy} onClick={() => void load(true)} className="min-h-[44px] rounded px-1 text-base text-accent cursor-pointer disabled:opacity-60">{busy ? "Refreshing…" : "Refresh"}</button>}
      </div>
      <p className="m-0 mb-4 text-base text-muted-foreground">Suggestions from AI based on your saved data, not financial advice.</p>
      <ul className="m-0 flex list-none flex-col gap-4 p-0">
        {view.cards.map((c) => (
          <li key={c.title + c.body} className="text-base">
            {c.route
              ? <button type="button" onClick={() => onNavigate(c.route!)} className="block w-full rounded text-left cursor-pointer group"><span className="block text-[17px] font-medium group-hover:underline underline-offset-4">{c.title}</span><span className="block text-muted-foreground">{c.body}</span></button>
              : <><span className="block text-[17px] font-medium">{c.title}</span><span className="block text-muted-foreground">{c.body}</span></>}
          </li>
        ))}
      </ul>
      {view.profileUpdated && <p className="m-0 mt-4 text-sm text-muted-foreground">AI updated your money profile. <button type="button" onClick={() => onNavigate("#aisettings")} className="rounded text-accent underline-offset-4 hover:underline cursor-pointer">Review it</button></p>}
    </section>
  );
}
