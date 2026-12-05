"use client";
import { useCallback, useEffect, useState } from "react";
import { loadAiStatus } from "@/lib/client/ai-api";
import type { AiStatus } from "@/lib/ai/routes";
import { Failed, Frame, Loading, Notes, Part, SwitchRow, btn, field, hint, lbl, tick } from "./frame";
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
      <div className="flex flex-col gap-1">
        <SwitchRow label="Automatic AI" hint="On by default. Off stops all automatic AI sending. Money insights' Explain still asks each time." checked={on} busy={prefs.saving} onChange={(v) => void change(v)} />
        {status && !status.configured && <p className={hint}>AI is not configured on this server, so nothing is sent whatever this switch says.</p>}
        <Notes note={note} bad={bad} />
      </div>
      <Part id="ai-sent" title="What is sent, and where">
        <p className="m-0 text-base">{AI_SENT_STATEMENT}</p>
        <p className={hint}>AI only suggests. It cannot change, move or pay anything, and answers are not saved.</p>
      </Part>
      <Part id="ai-profile" title="What the AI knows about you" lede="Optional notes (for example how you are paid, regular commitments, goals). They are sent with your questions and insights so answers fit you. You can edit or delete them any time.">
        <div><label className={lbl} htmlFor="money-profile">Money profile</label>
          <textarea id="money-profile" value={draft} maxLength={2000} rows={5} onChange={(e) => { setDraft(e.target.value); setDirty(true); }} className={`${field} py-2`} /></div>
        <p className={hint}>{draft.length} / 2000{profile?.aiWritten === true && stored && profile.updatedAt ? `, AI updated ${new Date(profile.updatedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : ""}</p>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
          <button type="button" disabled={prefs.saving || !dirty} onClick={() => void saveProfile()} className={btn}>Save</button>
          <button type="button" disabled={prefs.saving || (!stored && !draft)} onClick={() => void deleteProfile(false)} className={btn}>Delete</button>
          <button type="button" disabled={prefs.saving || (!stored && !draft)} onClick={() => void deleteProfile(true)} className={btn}>Delete and stop AI updates</button>
          {profile?.aiWritten === true && typeof profile.previousNotes === "string" && <button type="button" disabled={prefs.saving} onClick={() => void undoAi()} className={btn}>Undo AI update</button>}
        </div>
        <p className={hint}>The AI only updates notes that are empty or that it wrote itself, never your own words. Plain Delete lets it write a new profile later.</p>
        <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-base"><input type="checkbox" checked={locked} disabled={prefs.saving} onChange={(e) => void lock(e.target.checked)} className={tick} />Don&rsquo;t let AI update this</label>
      </Part>
      <Part id="ai-allowance" title="Daily allowance">
        {status ? <p className="m-0 text-base">{status.used} of {status.limit} used today, {status.remaining} left</p> : statusError ? <p role="alert" className="m-0 text-sm text-danger">{statusError} <button type="button" onClick={refreshStatus} className={btn}>Try again</button></p> : <p className={hint}>Loading…</p>}
      </Part>
      <Part id="ai-recent" title="Recent AI requests" lede="Only the time, feature and result are listed, never your questions or answers.">
        {status && status.recent.length > 0
          ? <ul className="m-0 flex list-none flex-col gap-1 p-0">{status.recent.map((r, i) => <li key={r.at + i} className="flex justify-between gap-3 text-base"><span>{FEATURE[r.feature]}</span><span className="text-sm text-muted-foreground">{time(r.at)}, {r.ok ? "ok" : "failed"}</span></li>)}</ul>
          : <p className={hint}>No AI requests since the app last restarted.</p>}
      </Part>
      <button type="button" onClick={() => p.onNavigate("#insights")} className={`${btn} self-start`}>Money insights &amp; debt planner</button>
    </Frame>
  );
}
