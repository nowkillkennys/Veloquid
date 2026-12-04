"use client";
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { formatMinor } from "@/lib/home/money";
import { HELP_TOPICS, PREFS_SAVED, subscriptionSeries } from "@/lib/settings/model";
import { Failed, Frame, Loading, btn, field, focus, lbl, primaryBtn } from "./frame";
import { usePreferences } from "./use-preferences";
import type { SettingsProps } from "./types";

const day = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function AboutScreen({ onNavigate }: { onNavigate: (hash: string) => void }) {
  return (
    <Frame title="About" back="#settings" backLabel="Settings" onNavigate={onNavigate}>
      <Card className="flex flex-col items-start gap-2">
        <img src="/assets/veloquid.svg" alt="Veloquid logo" className="h-14 w-14" />
        <h2 className="text-base font-semibold">Veloquid</h2>
        <p className="text-sm">Your accounts, transactions, spending and plans in one saved workspace.</p>
        <p className="text-sm text-muted-foreground">Bank feeds await provider setup. Statement processing is local. Optional Gemini suggestions are available from Money insights.</p>
      </Card>
    </Frame>
  );
}

export function HelpScreen({ onNavigate }: { onNavigate: (hash: string) => void }) {
  const [topic, setTopic] = useState(HELP_TOPICS[0].key);
  const t = HELP_TOPICS.find((x) => x.key === topic) ?? HELP_TOPICS[0];
  return (
    <Frame title="Quick tips" back="#settings" backLabel="Settings" onNavigate={onNavigate}>
      <div role="group" aria-label="Help topics" className="flex flex-wrap gap-1 rounded-xl bg-muted p-1">
        {HELP_TOPICS.map((x) => (
          <button key={x.key} type="button" aria-pressed={topic === x.key} onClick={() => setTopic(x.key)}
            className={`min-h-[44px] flex-1 rounded-lg px-3 text-sm cursor-pointer ${focus} ${topic === x.key ? "bg-card font-semibold shadow" : "text-muted-foreground"}`}>{x.name}</button>
        ))}
      </div>
      <Card>
        <h2 className="mb-1 text-base font-semibold">{t.title}</h2>
        <p className="text-sm">{t.text}</p>
        <button type="button" onClick={() => onNavigate("#" + t.key)} className={`${primaryBtn} mt-3`}>Got it</button>
      </Card>
    </Frame>
  );
}

function SupportForm({ initial, saving, save, note, bad }: { initial: string; saving: boolean; save: (feedback: string) => void; note: string; bad: string }) {
  const [text, setText] = useState(initial);
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (!saving) save(text); }} className="flex flex-col gap-3">
      <Card>
        <label htmlFor="support-draft" className={lbl}>Local feedback draft</label>
        <textarea id="support-draft" value={text} maxLength={2000} rows={6} onChange={(e) => setText(e.target.value)} className={`${field} py-2`} />
        <p className="mt-1 text-xs text-muted-foreground">Saved privately in this workspace. No support recipient or delivery service is configured.</p>
      </Card>
      {note && <p role="status" className="text-sm text-muted-foreground">{note}</p>}
      {bad && <p role="alert" className="text-sm text-danger">{bad}</p>}
      <button type="submit" disabled={saving} className={primaryBtn}>{saving ? "Saving…" : "Save draft"}</button>
    </form>
  );
}
export function SupportScreen(p: SettingsProps) {
  const s = usePreferences(p.userId, p.data?.fetchedAt, p.reload);
  const [note, setNote] = useState("");
  const [bad, setBad] = useState("");
  if (!s.prefs) return s.error ? <Failed message={s.error} retry={s.refresh} /> : <Loading label="Loading your feedback draft" />;
  async function save(feedback: string) {
    setNote(""); setBad("");
    const res = await s.save({ feedback }, { serverErrors: true });
    if (res.ok) setNote(PREFS_SAVED); else setBad(res.message);
  }
  return (
    <Frame title="Feedback & support" back="#settings" backLabel="Settings" onNavigate={p.onNavigate}>
      <SupportForm initial={typeof s.prefs.data.feedback === "string" ? s.prefs.data.feedback : ""} saving={s.saving} save={(t) => void save(t)} note={note} bad={bad} />
    </Frame>
  );
}

export function SubscriptionsScreen({ data, state, error, reload, onNavigate }: SettingsProps) {
  if (state === "error") return <Failed message={error} retry={reload} />;
  if (!data) return <Loading label="Loading your recurring bills" />;
  const rows = subscriptionSeries(data.events);
  return (
    <Frame title="Subscriptions & recurring bills" back="#settings" backLabel="Settings" onNavigate={onNavigate}>
      <p className="text-sm text-muted-foreground">These are your saved planner series. Paid markers do not make payments. Series contain a finite set of scheduled occurrences.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => onNavigate("#planner")} className={primaryBtn}>Add recurring payment</button>
        <button type="button" onClick={() => onNavigate("#planner")} className={btn}>Open planner</button>
      </div>
      <Card aria-label="Recurring series">
        {rows.length === 0 ? <p className="text-sm text-muted-foreground">No recurring payments saved.</p> : (
          <ul className="m-0 flex list-none flex-col p-0">{rows.map((r) => (
            <li key={r.id}><button type="button" onClick={() => onNavigate("#planner")} className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-1 py-1 text-left cursor-pointer hover:bg-muted ${focus}`}>
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{r.name}</span>
                <span className="block text-xs text-muted-foreground">{r.frequency} · {r.allPaid ? "All occurrences marked paid" : "Next: " + day(r.next)}</span></span>
              <strong className="text-sm">{formatMinor(r.amountMinor)}</strong><ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden /></button></li>
          ))}</ul>
        )}
      </Card>
    </Frame>
  );
}
