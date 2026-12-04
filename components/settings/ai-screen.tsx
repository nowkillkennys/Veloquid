"use client";
import { useCallback, useEffect, useState } from "react";
import { Card, CardTitle } from "@/components/ui/card";
import { loadAiStatus } from "@/lib/client/ai-api";
import type { AiStatus } from "@/lib/ai/routes";
import { Failed, Frame, Loading, btn } from "./frame";
import { usePreferences } from "./use-preferences";
import type { SettingsProps } from "./types";

export const AI_SENT_STATEMENT = "Google Gemini via your AI Studio key. What you ask, a summary of your saved data and your money profile notes are sent, and that may include account names, numbers, balances, transaction descriptions and amounts. On the free tier, Google may use this data.";
const time = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const FEATURE = { ask: "Ask", insights: "Home insights", statement: "Statement reading", sort: "Sort helper", outgoings: "Outgoings finder" } as const;

export function AiSettingsScreen(p: SettingsProps) {
  const prefs = usePreferences(p.userId, p.data?.fetchedAt, p.reload);
  const [status, setStatus] = useState<AiStatus>();
  const [statusError, setStatusError] = useState("");
  const [note, setNote] = useState("");
  const [bad, setBad] = useState("");
  const [draft, setDraft] = useState("");
  const [dirty, setDirty] = useState(false);
  const profile = prefs.prefs?.data.moneyProfile as { notes?: string; updatedAt?: string; aiWritten?: boolean; previousNotes?: string } | undefined;
  const stored = typeof profile?.notes === "string" ? profile.notes : "";
  useEffect(() => { if (!dirty) setDraft(stored); }, [stored, dirty]);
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
  const locked = prefs.prefs.data.moneyProfileLocked === true;
  async function saveProfile() {
    setNote(""); setBad("");
    const res = await prefs.save({ moneyProfile: { notes: draft.trim(), updatedAt: new Date().toISOString() } }, { serverErrors: true });
    if (res.ok) { setDirty(false); setNote("Profile saved."); } else setBad(res.message);
  }
  async function deleteProfile(stop: boolean) {
    setNote(""); setBad("");
    const res = await prefs.save(stop ? { moneyProfile: undefined, moneyProfileLocked: true } : { moneyProfile: undefined });
    if (res.ok) { setDirty(false); setDraft(""); setNote(stop ? "Profile deleted. AI will not update it." : "Profile deleted. AI may write a new one later."); } else setBad(res.message);
  }
  async function undoAi() {
    setNote(""); setBad("");
    const back = profile?.previousNotes ?? "";
    const res = await prefs.save(back ? { moneyProfile: { notes: back, updatedAt: new Date().toISOString() } } : { moneyProfile: undefined });
    if (res.ok) { setDirty(false); setNote("AI update undone."); } else setBad(res.message);
  }
  async function lock(value: boolean) {
    setNote(""); setBad("");
    const res = await prefs.save({ moneyProfileLocked: value });
    if (!res.ok) setBad(res.message);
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
      <Card role="region" aria-label="What the AI knows about you"><CardTitle>What the AI knows about you</CardTitle>
        <p className="mb-2 text-xs text-muted-foreground">Optional notes (for example how you are paid, regular commitments, goals). They are sent with your questions and insights so answers fit you. You can edit or delete them any time.</p>
        <label className="block text-xs text-muted-foreground" htmlFor="money-profile">Money profile
          <textarea id="money-profile" value={draft} maxLength={2000} rows={5} onChange={(e) => { setDraft(e.target.value); setDirty(true); }} className="mt-1 w-full rounded-xl border border-border bg-background p-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator" /></label>
        <p className="mt-1 text-xs text-muted-foreground">{draft.length} / 2000{profile?.aiWritten === true && stored && profile.updatedAt ? ` · AI updated ${new Date(profile.updatedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : ""}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" disabled={prefs.saving || !dirty} onClick={() => void saveProfile()} className={btn}>Save</button>
          <button type="button" disabled={prefs.saving || (!stored && !draft)} onClick={() => void deleteProfile(false)} className={btn}>Delete</button>
          <button type="button" disabled={prefs.saving || (!stored && !draft)} onClick={() => void deleteProfile(true)} className={btn}>Delete and stop AI updates</button>
          {profile?.aiWritten === true && typeof profile.previousNotes === "string" && <button type="button" disabled={prefs.saving} onClick={() => void undoAi()} className={btn}>Undo AI update</button>}
        </div>
        <p className="mt-1 text-xs text-muted-foreground">The AI only updates notes that are empty or that it wrote itself, never your own words. Plain Delete lets it write a new profile later.</p>
        <label className="mt-2 flex min-h-[44px] cursor-pointer items-center gap-2 text-sm"><input type="checkbox" checked={locked} disabled={prefs.saving} onChange={(e) => void lock(e.target.checked)} className="h-5 w-5" />Don&rsquo;t let AI update this</label>
      </Card>
      <Card role="region" aria-label="What is sent"><CardTitle>What is sent, and where</CardTitle><p className="text-sm">{AI_SENT_STATEMENT}</p>
        <p className="mt-2 text-xs text-muted-foreground">AI only suggests. It cannot change, move or pay anything, and answers are not saved.</p></Card>
      <Card role="region" aria-label="Daily allowance"><CardTitle>Daily allowance</CardTitle>
        {status ? <p className="text-sm">{status.used} of {status.limit} used today · {status.remaining} left</p> : statusError ? <p role="alert" className="text-sm text-danger">{statusError} <button type="button" onClick={refreshStatus} className={btn}>Try again</button></p> : <p className="text-sm text-muted-foreground">Loading…</p>}
      </Card>
      <Card role="region" aria-label="Recent AI requests"><CardTitle>Recent AI requests</CardTitle>
        {status && status.recent.length > 0
          ? <ul className="m-0 flex list-none flex-col p-0 text-sm">{status.recent.map((r, i) => <li key={r.at + i} className="flex justify-between gap-2 py-1"><span>{FEATURE[r.feature]}</span><span className="text-muted-foreground">{time(r.at)} · {r.ok ? "ok" : "failed"}</span></li>)}</ul>
          : <p className="text-sm text-muted-foreground">No AI requests since the app last restarted.</p>}
        <p className="mt-2 text-xs text-muted-foreground">Only the time, feature and result are listed, never your questions or answers.</p>
      </Card>
      <button type="button" onClick={() => p.onNavigate("#insights")} className={btn}>Money insights &amp; debt planner</button>
    </Frame>
  );
}
