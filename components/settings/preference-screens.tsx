"use client";
import { useState } from "react";
import { BUILTIN_TAGS } from "@/lib/home/spending";
import { formatMinor } from "@/lib/home/money";
import { DELIVERY_HINT, DELIVERY_NOTE, NOTIFY_NOTE, NOTIFY_SWITCH_HINT, dueReminders, orderedSelection, PREFS_SAVED, toggleAll } from "@/lib/settings/model";
import type { PrefsData } from "@/lib/client/preferences";
import { Failed, Frame, Loading, Notes, Part, SwitchRow as Switch, btn, focus, hint, primaryBtn, tick } from "./frame";
import { usePreferences } from "./use-preferences";
import { PushControls } from "./push-controls";
import type { SettingsProps } from "./types";

const day = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const today = () => new Date().toLocaleDateString("en-CA");

function useSwitches(p: SettingsProps) {
  const prefs = usePreferences(p.userId, p.data?.fetchedAt, p.reload);
  const [note, setNote] = useState("");
  const [bad, setBad] = useState("");
  async function set(patch: PrefsData): Promise<void> {
    setNote(""); setBad("");
    const res = await prefs.save(patch);
    if (res.ok) setNote(PREFS_SAVED); else setBad(res.message);
  }
  return { ...prefs, note, bad, set };
}

export function NotificationsScreen(p: SettingsProps) {
  const s = useSwitches(p);
  if (!s.prefs) return s.error ? <Failed message={s.error} retry={s.refresh} /> : <Loading label="Loading your preferences" />;
  const d = s.prefs.data, on = d.notifications === true, bills = d.billReminders === true;
  const rows = on && bills && p.data ? dueReminders(p.data.events, today()) : [];
  return (
    <Frame title="Notifications" back="#settings" backLabel="Settings" onNavigate={p.onNavigate}>
      <div className="flex flex-col gap-1">
        <Switch label="Notifications" hint={NOTIFY_SWITCH_HINT} checked={on} busy={s.saving} onChange={(v) => void s.set({ notifications: v })} />
        <Switch label="Upcoming payment reminders" hint={NOTIFY_SWITCH_HINT} checked={bills} busy={s.saving} onChange={(v) => void s.set({ billReminders: v })} />
        <p className={`${hint} mt-2`}>{NOTIFY_NOTE}</p>
        <Notes note={s.note} bad={s.bad} />
      </div>
      <PushControls userId={p.userId} data={d} busy={s.saving} set={s.set} />
      {on && bills && (
        <Part id="in-app-reminders" title="In-app reminders">
          {rows.length === 0 ? <p className={hint}>No unpaid bills due within the next seven days.</p> : (
            <ul className="m-0 flex list-none flex-col p-0">{rows.map((r) => (
              <li key={r.id}><button type="button" onClick={() => p.onNavigate("#planner")} className={`group flex min-h-[44px] w-full items-start justify-between gap-3 rounded-lg py-2 text-left cursor-pointer ${focus}`}>
                <span className="min-w-0"><span className="block truncate text-base group-hover:underline underline-offset-4">{r.name}</span><span className="block text-sm text-muted-foreground">{day(r.date)}</span></span>
                <span className="text-base tabular-nums">{formatMinor(r.amountMinor)}</span></button></li>
            ))}</ul>
          )}
        </Part>
      )}
    </Frame>
  );
}

export function CommunicationsScreen(p: SettingsProps) {
  const s = useSwitches(p);
  if (!s.prefs) return s.error ? <Failed message={s.error} retry={s.refresh} /> : <Loading label="Loading your preferences" />;
  const d = s.prefs.data;
  return (
    <Frame title="Communication preferences" back="#settings" backLabel="Settings" onNavigate={p.onNavigate}>
      <div className="flex flex-col gap-1">
        <Switch label="Product updates" hint={DELIVERY_HINT} checked={d.productEmails === true} busy={s.saving} onChange={(v) => void s.set({ productEmails: v })} />
        <Switch label="Research invitations" hint={DELIVERY_HINT} checked={d.researchEmails === true} busy={s.saving} onChange={(v) => void s.set({ researchEmails: v })} />
        <p className={`${hint} mt-2`}>{DELIVERY_NOTE}</p>
        <Notes note={s.note} bad={s.bad} />
      </div>
    </Frame>
  );
}

function DashboardForm({ p, prefs, tags, saving, note, bad, set }: { p: SettingsProps; prefs: { data: PrefsData }; tags: { id: string; name: string }[]; saving: boolean; note: string; bad: string; set: (patch: PrefsData) => Promise<void> }) {
  const ids = tags.map((t) => t.id);
  const [credits, setCredits] = useState(prefs.data.includeCredits === true);
  const [selected, setSelected] = useState<string[]>(() => orderedSelection(ids, (prefs.data.dashboardTagIds as string[]) ?? []));
  async function apply(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    await set({ includeCredits: credits, dashboardTagIds: orderedSelection(ids, selected) });
  }
  return (
    <form onSubmit={apply} className="flex flex-col gap-10">
      <div>
        <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-base"><input type="checkbox" checked={credits} onChange={(e) => setCredits(e.target.checked)} className={tick} />Include Credit Transactions</label>
        <p className={hint}>When credits are included, the chart shows absolute money in and out, rather than a net-spend calculation.</p>
      </div>
      <section aria-labelledby="dash-cats" className="flex flex-col gap-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4"><h2 id="dash-cats" className="m-0 text-lg font-semibold">Spend categories</h2>
          <button type="button" onClick={() => setSelected(toggleAll(ids, selected))} className={btn}>Toggle all categories</button></div>
        <ul className="m-0 grid list-none grid-cols-1 gap-x-6 p-0 sm:grid-cols-2">{tags.map((t) => (
          <li key={t.id} className="min-w-0"><label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-base"><input type="checkbox" checked={selected.includes(t.id)} onChange={(e) => setSelected(e.target.checked ? [...selected, t.id] : selected.filter((x) => x !== t.id))} className={tick} /><span className="min-w-0 truncate">{t.name}</span></label></li>
        ))}</ul>
      </section>
      <div className="flex flex-col gap-3">
        <Notes note={note} bad={bad} />
        <div className="flex items-center justify-end gap-6">
          <button type="button" onClick={() => p.onNavigate("#dashboard")} className={btn}>Back to Home</button>
          <button type="submit" disabled={saving} className={primaryBtn}>{saving ? "Saving…" : "Apply"}</button>
        </div>
      </div>
    </form>
  );
}

export function DashboardOptionsScreen(p: SettingsProps) {
  const s = useSwitches(p);
  if (!s.prefs || !p.data) return s.error ? <Failed message={s.error} retry={s.refresh} /> : p.state === "error" ? <Failed message={p.error} retry={p.reload} /> : <Loading label="Loading dashboard options" />;
  const tags = [...BUILTIN_TAGS, ...p.data.customTags].map((t) => ({ id: t.id, name: t.name }));
  return (
    <Frame title="Dashboard options" back="#dashboard" backLabel="Home" onNavigate={p.onNavigate}>
      <DashboardForm key={s.prefs.version} p={p} prefs={s.prefs} tags={tags} saving={s.saving} note={s.note} bad={s.bad} set={s.set} />
    </Frame>
  );
}
