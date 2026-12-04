"use client";
import { useCallback, useEffect, useState } from "react";
import { Card, CardTitle } from "@/components/ui/card";
import { loadAiStatus } from "@/lib/client/ai-api";
import type { AiStatus } from "@/lib/ai/routes";
import { Failed, Frame, Loading, btn } from "./frame";
import { usePreferences } from "./use-preferences";
import type { SettingsProps } from "./types";

export const AI_SENT_STATEMENT = "Google Gemini via your AI Studio key. What you ask and a summary of your saved data are sent, and that may include account names, numbers, balances, transaction descriptions and amounts. On the free tier, Google may use this data.";
const time = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const FEATURE = { ask: "Ask", insights: "Home insights", statement: "Statement reading" } as const;

export function AiSettingsScreen(p: SettingsProps) {
  const prefs = usePreferences(p.userId, p.data?.fetchedAt, p.reload);
  const [status, setStatus] = useState<AiStatus>();
  const [statusError, setStatusError] = useState("");
  const [note, setNote] = useState("");
  const [bad, setBad] = useState("");
  const refreshStatus = useCallback(() => {
    void loadAiStatus(p.userId).then((s) => { setStatus(s); setStatusError(""); }).catch(() => setStatusError("Couldn't load AI status. Try again"));
  }, [p.userId]);
  useEffect(() => { refreshStatus(); }, [refreshStatus]);
  if (!prefs.prefs) return prefs.error ? <Failed message={prefs.error} retry={prefs.refresh} /> : <Loading label="Loading Insights & AI" />;
  const on = prefs.prefs.data.automaticAi !== false;
  async function change(value: boolean) {
    setNote(""); setBad("");
    const res = await prefs.save({ automaticAi: value });
    if (res.ok) { setNote(value ? "Automatic AI is on." : "Automatic AI is off; nothing more will be sent."); refreshStatus(); } else setBad(res.message);
  }
  return (
    <Frame title="Insights & AI" back="#settings" backLabel="Settings" onNavigate={p.onNavigate}>
      <Card>
        <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 py-1">
          <span className="text-sm"><span className="font-medium">Automatic AI</span><span className="block text-xs text-muted-foreground">On by default. Off stops all automatic AI sending. Money insights' Explain still asks each time.</span></span>
          <input type="checkbox" role="switch" checked={on} disabled={prefs.saving} onChange={(e) => void change(e.target.checked)} className="h-5 w-5 shrink-0" />
        </label>
        {status && !status.configured && <p className="mt-1 text-xs text-muted-foreground">AI is not configured on this server, so nothing is sent whatever this switch says.</p>}
      </Card>
      {note && <p role="status" className="text-sm text-muted-foreground">{note}</p>}
      {bad && <p role="alert" className="text-sm text-danger">{bad}</p>}
      <Card aria-label="What is sent"><CardTitle>What is sent, and where</CardTitle><p className="text-sm">{AI_SENT_STATEMENT}</p>
        <p className="mt-2 text-xs text-muted-foreground">AI only suggests. It cannot change, move or pay anything, and answers are not saved.</p></Card>
      <Card aria-label="Daily allowance"><CardTitle>Daily allowance</CardTitle>
        {status ? <p className="text-sm">{status.used} of {status.limit} used today · {status.remaining} left</p> : statusError ? <p role="alert" className="text-sm text-danger">{statusError} <button type="button" onClick={refreshStatus} className={btn}>Try again</button></p> : <p className="text-sm text-muted-foreground">Loading…</p>}
      </Card>
      <Card aria-label="Recent AI requests"><CardTitle>Recent AI requests</CardTitle>
        {status && status.recent.length > 0
          ? <ul className="m-0 flex list-none flex-col p-0 text-sm">{status.recent.map((r, i) => <li key={r.at + i} className="flex justify-between gap-2 py-1"><span>{FEATURE[r.feature]}</span><span className="text-muted-foreground">{time(r.at)} · {r.ok ? "ok" : "failed"}</span></li>)}</ul>
          : <p className="text-sm text-muted-foreground">No AI requests since the app last restarted.</p>}
        <p className="mt-2 text-xs text-muted-foreground">Only the time, feature and result are listed, never your questions or answers.</p>
      </Card>
      <button type="button" onClick={() => p.onNavigate("#insights")} className={btn}>Money insights &amp; debt planner</button>
    </Frame>
  );
}
