"use client";
import { useState } from "react";
import { Card, CardTitle } from "@/components/ui/card";
import { BUILTIN_TAGS } from "@/lib/home/spending";
import { formatMinor } from "@/lib/home/money";
import { DELIVERY_HINT, DELIVERY_NOTE, NOTIFY_NOTE, NOTIFY_SWITCH_HINT, dueReminders, orderedSelection, PREFS_SAVED, toggleAll } from "@/lib/settings/model";
import type { PrefsData } from "@/lib/client/preferences";
import { Failed, Frame, Loading, btn, focus, primaryBtn } from "./frame";
import { usePreferences } from "./use-preferences";
import { PushControls } from "./push-controls";
import type { SettingsProps } from "./types";

const day = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const today = () => new Date().toLocaleDateString("en-CA");

function Switch({ label, hint, checked, busy, onChange }: { label: string; hint: string; checked: boolean; busy: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 py-1">
      <span className="text-sm"><span className="font-medium">{label}</span><span className="block text-xs text-muted-foreground">{hint}</span></span>
      <input type="checkbox" role="switch" checked={checked} disabled={busy} onChange={(e) => onChange(e.target.checked)} className="h-5 w-5 shrink-0" />
    </label>
  );
}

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
      <Card>
        <Switch label="Notifications" hint={NOTIFY_SWITCH_HINT} checked={on} busy={s.saving} onChange={(v) => void s.set({ notifications: v })} />
        <Switch label="Upcoming payment reminders" hint={NOTIFY_SWITCH_HINT} checked={bills} busy={s.saving} onChange={(v) => void s.set({ billReminders: v })} />
      </Card>
      <p className="text-xs text-muted-foreground">{NOTIFY_NOTE}</p>
      {s.note && <p role="status" className="text-sm text-muted-foreground">{s.note}</p>}
      {s.bad && <p role="alert" className="text-sm text-danger">{s.bad}</p>}
      <PushControls userId={p.userId} data={d} busy={s.saving} set={s.set} />
      {on && bills && (
        <Card aria-label="In-app reminders"><CardTitle>In-app reminders</CardTitle>
          {rows.length === 0 ? <p className="text-sm text-muted-foreground">No unpaid predictions due within the next seven days.</p> : (
            <ul className="m-0 flex list-none flex-col p-0">{rows.map((r) => (
              <li key={r.id}><button type="button" onClick={() => p.onNavigate("#planner")} className={`flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl px-1 text-left cursor-pointer hover:bg-muted ${focus}`}>
                <span className="min-w-0"><span className="block truncate text-sm font-medium">{r.name}</span><span className="block text-xs text-muted-foreground">{day(r.date)}</span></span>
                <strong className="text-sm">{formatMinor(r.amountMinor)}</strong></button></li>
            ))}</ul>
          )}
        </Card>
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
      <Card>
        <Switch label="Product updates" hint={DELIVERY_HINT} checked={d.productEmails === true} busy={s.saving} onChange={(v) => void s.set({ productEmails: v })} />
        <Switch label="Research invitations" hint={DELIVERY_HINT} checked={d.researchEmails === true} busy={s.saving} onChange={(v) => void s.set({ researchEmails: v })} />
      </Card>
      <p className="text-xs text-muted-foreground">{DELIVERY_NOTE}</p>
      {s.note && <p role="status" className="text-sm text-muted-foreground">{s.note}</p>}
      {s.bad && <p role="alert" className="text-sm text-danger">{s.bad}</p>}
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
    <form onSubmit={apply} className="flex flex-col gap-3">
      <Card>
        <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm"><input type="checkbox" checked={credits} onChange={(e) => setCredits(e.target.checked)} className="h-5 w-5" />Include Credit Transactions</label>
        <p className="text-xs text-muted-foreground">When credits are included, the chart shows absolute money in and out, rather than a net-spend calculation.</p>
      </Card>
      <Card aria-label="Spend categories">
        <div className="mb-1 flex items-center justify-between gap-2"><CardTitle className="mb-0">Spend categories</CardTitle>
          <button type="button" onClick={() => setSelected(toggleAll(ids, selected))} className={btn}>Toggle all categories</button></div>
        <ul className="m-0 flex list-none flex-col p-0">{tags.map((t) => (
          <li key={t.id}><label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm"><input type="checkbox" checked={selected.includes(t.id)} onChange={(e) => setSelected(e.target.checked ? [...selected, t.id] : selected.filter((x) => x !== t.id))} className="h-5 w-5" />{t.name}</label></li>
        ))}</ul>
      </Card>
      {note && <p role="status" className="text-sm text-muted-foreground">{note}</p>}
      {bad && <p role="alert" className="text-sm text-danger">{bad}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={() => p.onNavigate("#dashboard")} className={`${btn} flex-1`}>Back to Home</button>
        <button type="submit" disabled={saving} className={`${primaryBtn} flex-1`}>{saving ? "Saving…" : "Apply"}</button>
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
