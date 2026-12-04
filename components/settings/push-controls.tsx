"use client";
import { useCallback, useEffect, useState } from "react";
import { Card, CardTitle } from "@/components/ui/card";
import { disableOnThisDevice, enableOnThisDevice, currentSubscription, getPushStatus, isIos, isStandalone, pushSupported, removeDevice, sendTest, type PushStatus } from "@/lib/client/push";
import type { PrefsData } from "@/lib/client/preferences";
import { btn, primaryBtn } from "./frame";

const TYPES = [
  ["transactions", "New transactions", "When Monzo reports a new payment"],
  ["bills", "Bills due tomorrow", "Needs “Upcoming payment reminders” on"],
  ["payday", "Payday tomorrow", "Needs “Upcoming payment reminders” on"],
  ["budgets", "Budget over its limit", "When spending passes a budget's limit"],
  ["bankConsent", "Bank access renewal", "7 days and 1 day before a bank connection in Endute needs renewing"],
] as const;
type Key = (typeof TYPES)[number][0];
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "not yet");

export function PushControls({ userId, data, busy, set }: { userId: string; data: PrefsData; busy: boolean; set: (patch: PrefsData) => Promise<void> }) {
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [here, setHere] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [note, setNote] = useState("");
  const [bad, setBad] = useState("");
  const refresh = useCallback(async () => {
    try { setStatus(await getPushStatus(userId)); } catch { setStatus({ configured: false }); }
    setHere((await currentSubscription().catch(() => null))?.endpoint ?? null);
  }, [userId]);
  useEffect(() => { void refresh(); }, [refresh]);
  if (!status) return <p className="text-sm text-muted-foreground">Checking notification support…</p>;
  if (!status.configured) return <Card><CardTitle>Push notifications</CardTitle><p className="text-sm text-muted-foreground">Push notifications are not set up on this server, so nothing is sent to your devices. Your choices above are still saved.</p></Card>;
  const types = { transactions: true, bills: true, payday: true, budgets: true, bankConsent: true, ...(data.pushTypes as Partial<Record<Key, boolean>> | undefined) };
  const needsHomeScreen = isIos() && !isStandalone();
  const supported = pushSupported() && !needsHomeScreen;
  const subscribedHere = here !== null;
  async function run(work: () => Promise<void>, done: string) {
    setWorking(true); setNote(""); setBad("");
    try { await work(); setNote(done); } catch (e) { setBad(e instanceof Error ? e.message : "That didn't work. Try again."); }
    await refresh(); setWorking(false);
  }
  const enable = () => run(async () => {
    const res = await enableOnThisDevice(userId, status.publicKey ?? "");
    if (!res.ok) throw new Error(res.message);
    if (data.notifications !== true) await set({ notifications: true });
  }, "Notifications are on for this device.");
  const off = () => run(() => disableOnThisDevice(userId), "Notifications are off for this device.");
  return (
    <>
      <Card>
        <CardTitle>This device</CardTitle>
        {needsHomeScreen && <p className="text-sm text-muted-foreground">On iPhone and iPad, notifications only work once Veloquid is on your Home Screen. Tap Share, choose Add to Home Screen, then open Veloquid from there and come back to this screen.</p>}
        {!pushSupported() && !needsHomeScreen && <p className="text-sm text-muted-foreground">This browser can't receive push notifications.</p>}
        {supported && (
          <div className="flex flex-wrap gap-2">
            {subscribedHere ? (
              <>
                <button type="button" className={primaryBtn} disabled={working} onClick={() => void run(async () => { await sendTest(userId, here ?? ""); }, "Test sent. It should arrive in a moment.")}>Send a test notification</button>
                <button type="button" className={btn} disabled={working} onClick={() => void off()}>Turn off on this device</button>
              </>
            ) : (
              <button type="button" className={primaryBtn} disabled={working || busy} onClick={() => void enable()}>Enable notifications on this device</button>
            )}
          </div>
        )}
        {note && <p role="status" className="text-sm text-muted-foreground">{note}</p>}
        {bad && <p role="alert" className="text-sm text-danger">{bad}</p>}
      </Card>
      <Card>
        <CardTitle>What to send</CardTitle>
        {TYPES.map(([key, label, hint]) => (
          <label key={key} className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 py-1">
            <span className="text-sm"><span className="font-medium">{label}</span><span className="block text-xs text-muted-foreground">{hint}</span></span>
            <input type="checkbox" role="switch" checked={types[key]} disabled={busy} onChange={(e) => void set({ pushTypes: { ...types, [key]: e.target.checked } })} className="h-5 w-5 shrink-0" />
          </label>
        ))}
        <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 py-1">
          <span className="text-sm"><span className="font-medium">Hide amounts and names</span><span className="block text-xs text-muted-foreground">Transaction alerts just say “New transaction”</span></span>
          <input type="checkbox" role="switch" checked={data.pushHideAmounts === true} disabled={busy} onChange={(e) => void set({ pushHideAmounts: e.target.checked })} className="h-5 w-5 shrink-0" />
        </label>
      </Card>
      <Card>
        <CardTitle>Devices ({status.devices?.length ?? 0})</CardTitle>
        {(status.devices ?? []).length === 0 ? <p className="text-sm text-muted-foreground">No devices are registered.</p> : (
          <ul className="m-0 flex list-none flex-col p-0">
            {(status.devices ?? []).map((d, i) => (
              <li key={d.id} className="flex min-h-[44px] items-center justify-between gap-3">
                <span className="text-sm"><span className="font-medium">Device {i + 1}</span><span className="block text-xs text-muted-foreground">Added {when(d.createdAt)} · last delivered {when(d.lastSuccessAt)}</span></span>
                <button type="button" className={btn} disabled={working} onClick={() => void run(() => removeDevice(userId, d.id), "Device removed.")}>Remove</button>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <p className="text-xs text-muted-foreground">Alerts travel through your device maker's push service (Apple, Google or Mozilla). The message is encrypted to your device with Web Push, so the push service can't read it, though it can see that a message was sent and when. Signing out of all devices or changing your password removes every device here. Choosing “Hide amounts and names” keeps even the amount off your lock screen.</p>
    </>
  );
}
