"use client";
import { useCallback, useEffect, useState } from "react";
import { disableOnThisDevice, enableOnThisDevice, currentSubscription, getPushStatus, isIos, isStandalone, pushSupported, removeDevice, sendTest, type PushStatus } from "@/lib/client/push";
import type { PrefsData } from "@/lib/client/preferences";
import { Notes, Part, SwitchRow, btn, hint, primaryBtn } from "./frame";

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
  if (!status) return <p className={hint}>Checking notification support…</p>;
  if (!status.configured) return <Part id="push-off" title="Push notifications"><p className={hint}>Push notifications are not set up on this server, so nothing is sent to your devices. Your choices above are still saved.</p></Part>;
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
      <Part id="push-device" title="This device">
        {needsHomeScreen && <p className={hint}>On iPhone and iPad, notifications only work once Veloquid is on your Home Screen. Tap Share, choose Add to Home Screen, then open Veloquid from there and come back to this screen.</p>}
        {!pushSupported() && !needsHomeScreen && <p className={hint}>This browser can't receive push notifications.</p>}
        {supported && (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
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
        <Notes note={note} bad={bad} />
      </Part>
      <Part id="push-types" title="What to send">
        <div className="flex flex-col gap-1">
          {TYPES.map(([key, label, explain]) => (
            <SwitchRow key={key} label={label} hint={explain} checked={types[key]} busy={busy} onChange={(v) => void set({ pushTypes: { ...types, [key]: v } })} />
          ))}
          <SwitchRow label="Hide amounts and names" hint="Transaction alerts just say “New transaction”" checked={data.pushHideAmounts === true} busy={busy} onChange={(v) => void set({ pushHideAmounts: v })} />
        </div>
      </Part>
      <Part id="push-devices" title={`Devices (${status.devices?.length ?? 0})`}>
        {(status.devices ?? []).length === 0 ? <p className={hint}>No devices are registered.</p> : (
          <ul className="m-0 flex list-none flex-col p-0">
            {(status.devices ?? []).map((d, i) => (
              <li key={d.id} className="flex min-h-[44px] items-center justify-between gap-3 py-1">
                <span className="min-w-0"><span className="block text-base">Device {i + 1}</span><span className="block text-sm text-muted-foreground">Added {when(d.createdAt)}, last delivered {when(d.lastSuccessAt)}</span></span>
                <button type="button" className={btn} disabled={working} onClick={() => void run(() => removeDevice(userId, d.id), "Device removed.")}>Remove</button>
              </li>
            ))}
          </ul>
        )}
        <p className={hint}>Alerts travel through your device maker's push service (Apple, Google or Mozilla). The message is encrypted to your device with Web Push, so the push service can't read it, though it can see that a message was sent and when. Signing out of all devices or changing your password removes every device here. Choosing “Hide amounts and names” keeps even the amount off your lock screen.</p>
      </Part>
    </>
  );
}
