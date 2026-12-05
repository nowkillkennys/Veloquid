"use client";
import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Card, CardTitle } from "@/components/ui/card";
import { focus } from "@/components/settings/frame";
import { ago } from "@/lib/monzo/model";
import { incompleteText, renewalText, statusLabel, type EnduteStatus } from "@/lib/endute/model";
import { readEnduteStatus } from "@/lib/client/endute";
/** Shown on an account's detail only when that account is linked through Endute. */
export function EnduteAccountCard({ userId, accountId, onNavigate }: { userId: string; accountId: string; onNavigate: (hash: string) => void }) {
  const [status, setStatus] = useState<EnduteStatus | null>(null);
  useEffect(() => { let live = true; void readEnduteStatus(userId, true).then((s) => { if (live) setStatus(s); }).catch(() => {}); return () => { live = false; }; }, [userId]);
  const a = status?.ready ? status.accounts?.find((x) => x.linkedAccountId === accountId) : undefined;
  if (!a) return null;
  const warn = incompleteText(a.sync?.incomplete);
  return (
    <Card aria-label="Endute"><CardTitle>Endute</CardTitle>
      <p className="text-sm font-medium">{a.institution} · {statusLabel(a.status)}{status?.phase === "disconnected" ? " · disconnected" : ""}</p>
      <p className="text-xs text-muted-foreground">Endute last synced {ago(a.lastSyncedAt)} · Veloquid last read {ago(a.sync?.lastSuccessAt)}{a.sync?.balance?.asOf ? ` · balance as of ${ago(a.sync.balance.asOf)}${a.sync.balance.rounded ? " (rounded to pence)" : ""}` : ""}</p>
      {renewalText(a.consentRenewalDue) && <p className="text-sm">{renewalText(a.consentRenewalDue)}</p>}
      {warn && <p role="alert" className="text-xs text-danger">{warn}</p>}
      <button type="button" onClick={() => onNavigate("#bankconnections")} className={`mt-1 flex min-h-[44px] items-center gap-1 rounded-xl text-sm font-semibold text-primary cursor-pointer ${focus}`}>Manage Endute<ChevronRight className="h-4 w-4" aria-hidden /></button>
    </Card>
  );
}
