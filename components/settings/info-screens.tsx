"use client";
import { useState } from "react";
import { formatMinor } from "@/lib/home/money";
import { HELP_TOPICS, PREFS_SAVED, subscriptionSeries } from "@/lib/settings/model";
import { Toggle } from "@/components/tidy/link";
import { Failed, Frame, Loading, Notes, Part, btn, field, focus, hint, lbl, primaryBtn } from "./frame";
import { usePreferences } from "./use-preferences";
import type { SettingsProps } from "./types";

const day = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function AboutScreen({ onNavigate }: { onNavigate: (hash: string) => void }) {
  return (
    <Frame title="About" back="#settings" backLabel="Settings" onNavigate={onNavigate}>
      <div className="flex flex-col items-start gap-2">
        <img src="/assets/veloquid.svg" alt="Veloquid logo" className="h-14 w-14" />
        <h2 className="m-0 text-lg font-semibold">Veloquid</h2>
        <p className="m-0 text-base">Your accounts, transactions, spending and plans in one saved workspace.</p>
        <p className={hint}>Bank feeds await provider setup. Statement processing is local. Optional Gemini suggestions are available from Money insights.</p>
      </div>
    </Frame>
  );
}

export function HelpScreen({ onNavigate }: { onNavigate: (hash: string) => void }) {
  const [topic, setTopic] = useState(HELP_TOPICS[0].key);
  const t = HELP_TOPICS.find((x) => x.key === topic) ?? HELP_TOPICS[0];
  return (
    <Frame title="Quick tips" back="#settings" backLabel="Settings" onNavigate={onNavigate}>
      <div className="flex flex-col gap-6">
        <div className="[&>div]:flex-wrap [&>div]:gap-x-5 [&>div]:gap-y-0"><Toggle label="Help topics" value={topic} options={HELP_TOPICS.map((x) => [x.key, x.name] as const)} onChange={setTopic} /></div>
        <div className="flex flex-col items-start gap-3">
          <h2 className="m-0 text-lg font-semibold">{t.title}</h2>
          <p className="m-0 text-base">{t.text}</p>
          <button type="button" onClick={() => onNavigate("#" + t.key)} className={primaryBtn}>Got it</button>
        </div>
      </div>
    </Frame>
  );
}

function SupportForm({ initial, saving, save, note, bad }: { initial: string; saving: boolean; save: (feedback: string) => void; note: string; bad: string }) {
  const [text, setText] = useState(initial);
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (!saving) save(text); }} className="flex flex-col gap-3">
      <div>
        <label htmlFor="support-draft" className={lbl}>Local feedback draft</label>
        <textarea id="support-draft" value={text} maxLength={2000} rows={6} onChange={(e) => setText(e.target.value)} className={`${field} py-2`} />
      </div>
      <p className={hint}>Saved privately in this workspace. No support recipient or delivery service is configured.</p>
      <Notes note={note} bad={bad} />
      <button type="submit" disabled={saving} className={`${primaryBtn} self-start`}>{saving ? "Saving…" : "Save draft"}</button>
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
      <div className="flex flex-col gap-3">
        <p className={hint}>These are your saved planner series. Paid markers do not make payments. Series contain a finite set of scheduled occurrences.</p>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
          <button type="button" onClick={() => onNavigate("#planner")} className={primaryBtn}>Add recurring payment</button>
          <button type="button" onClick={() => onNavigate("#planner")} className={btn}>Open planner</button>
        </div>
      </div>
      <Part id="subs-series" title="Recurring series">
        {rows.length === 0 ? <p className={hint}>No recurring payments saved.</p> : (
          <ul className="m-0 flex list-none flex-col p-0">{rows.map((r) => (
            <li key={r.id}><button type="button" onClick={() => onNavigate("#planner")} className={`group flex min-h-[44px] w-full items-start gap-3 rounded-lg py-2 text-left cursor-pointer ${focus}`}>
              <span className="min-w-0 flex-1"><span className="block truncate text-base group-hover:underline underline-offset-4">{r.name}</span>
                <span className="block text-sm text-muted-foreground">{r.frequency}, {r.allPaid ? "all occurrences marked paid" : "next " + day(r.next)}</span></span>
              <span className="text-base tabular-nums">{formatMinor(r.amountMinor)}</span></button></li>
          ))}</ul>
        )}
      </Part>
    </Frame>
  );
}
