"use client";
import { useEffect, useState } from "react";
import { ago } from "@/lib/monzo/model";
import { incompleteText, renewalText, statusLabel, type EnduteStatus } from "@/lib/endute/model";
import { readEnduteStatus } from "@/lib/client/endute";
import { quietCls } from "@/components/tidy/link";

type EnduteAccount = NonNullable<EnduteStatus["accounts"]>[number];

/** The Endute account linked to this Veloquid account, if any (saved state only, never a provider call). */
export function useEnduteLink(userId: string, accountId: string): { status: EnduteStatus | null; account: EnduteAccount | undefined } {
  const [status, setStatus] = useState<EnduteStatus | null>(null);
  useEffect(() => { let live = true; void readEnduteStatus(userId, true).then((s) => { if (live) setStatus(s); }).catch(() => {}); return () => { live = false; }; }, [userId]);
  return { status, account: status?.ready ? status.accounts?.find((x) => x.linkedAccountId === accountId) : undefined };
}

/** Endute lines in an account's Bank feed section: shown only when that account is linked through Endute. */
export function EnduteAccountFeed({ status, account: a, onNavigate }: { status: EnduteStatus | null; account: EnduteAccount | undefined; onNavigate: (hash: string) => void }) {
  if (!a) return null;
  const warn = incompleteText(a.sync?.incomplete), renew = renewalText(a.consentRenewalDue);
  return (
    <div aria-label="Endute" role="group" className="mt-3">
      <p className="m-0 text-base">{a.institution} through Endute</p>
      <p className="m-0 text-sm text-muted-foreground">{statusLabel(a.status)}{status?.phase === "disconnected" ? ", disconnected" : ""}</p>
      <p className="m-0 text-sm text-muted-foreground">Endute last synced {ago(a.lastSyncedAt)}. Veloquid last read {ago(a.sync?.lastSuccessAt)}.</p>
      {a.sync?.balance?.asOf && <p className="m-0 text-sm text-muted-foreground">Balance as of {ago(a.sync.balance.asOf)}{a.sync.balance.rounded ? " (rounded to pence)" : ""}</p>}
      {renew && <p className="m-0 mt-1 text-base">{renew}</p>}
      {warn && <p role="alert" className="m-0 mt-1 text-sm text-danger">{warn}</p>}
      <button type="button" onClick={() => onNavigate("#bankconnections")} className={quietCls}>Manage Endute</button>
    </div>
  );
}
