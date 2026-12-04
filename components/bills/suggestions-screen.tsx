"use client";
import { useMemo, useRef, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { Card } from "@/components/ui/card";
import { PredictionSheet } from "@/components/bills/prediction-sheet";
import { describeSuggestions, suggestionDraft, type PredictionInput } from "@/lib/bills/model";
import { saveMerchantRule } from "@/lib/client/tag-rules";
import { formatMinor } from "@/lib/home/money";
import { detectRecurring } from "@/lib/home/recurring";
import { tagMap } from "@/lib/home/spending";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";

const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator";
const btn = `inline-flex min-h-[44px] items-center justify-center rounded-xl border border-border px-4 text-sm font-medium cursor-pointer hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50 ${focus}`;
const today = () => new Date().toLocaleDateString("en-CA");
const day = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function SuggestionsScreen({ userId, data, state, error, stale = false, reload, onNavigate }: { userId: string; data?: WorkspaceData; stale?: boolean; state: "loading" | "ready" | "error"; error?: string; reload: () => void; onNavigate: (hash: string) => void }) {
  const [draft, setDraft] = useState<PredictionInput | null>(null);
  const [busyKey, setBusyKey] = useState("");
  const [note, setNote] = useState("");
  const ruleKey = useRef<{ current: { body: string; key: string } | null }>({ current: null }).current;
  const items = useMemo(() => {
    if (!data) return [];
    const tags = tagMap(data.customTags);
    return describeSuggestions(detectRecurring(data.transactions, data.events.map((e) => e.name)), data.transactions, tags);
  }, [data]);
  const back = <button type="button" onClick={() => onNavigate("#planner")} className={`inline-flex min-h-[44px] items-center gap-1 self-start rounded-xl px-1 text-sm font-semibold text-primary cursor-pointer ${focus}`}><ChevronLeft className="h-4 w-4" aria-hidden />Bills</button>;
  if (state === "error") return (
    <div className="p-6 text-center"><p role="alert" className="mb-3 text-sm">{error}</p>
      <button onClick={reload} className={`min-h-[44px] rounded-xl border border-border px-4 py-2 text-sm cursor-pointer ${focus}`}>Try again</button></div>
  );
  if (!data) return <div role="status" aria-label="Loading suggestions" aria-busy="true" className="space-y-3 p-4">{[0, 1, 2].map((i) => <div key={i} className="h-20 animate-pulse rounded-3xl bg-muted motion-reduce:animate-none" />)}</div>;
  const set = data.planner;
  const ids = data.accounts.map((a) => a.id);
  async function tagIncome(name: string, id: string) {
    if (busyKey) return;
    setBusyKey(id); setNote("");
    const res = await saveMerchantRule(userId, { merchant: name, tagId: "tag-0", displayName: name }, ruleKey);
    setBusyKey("");
    if (res.ok) { setNote(`Saved: ${name} is tagged Income from now on.`); reload(); } else setNote(res.message);
  }
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3 p-4">
      {back}
      <h1 className="text-lg font-semibold">Suggested repeating payments</h1>
      <p className="text-sm text-muted-foreground">Found in your saved transactions: payments from the same merchant repeating weekly, fortnightly or monthly at a similar amount. Review adds a prediction only after you confirm.</p>
      {note && <p role="status" className="text-sm text-muted-foreground">{note}</p>}
      {stale && <p role="status" className="text-xs text-muted-foreground">Couldn&rsquo;t refresh — showing your last update</p>}
      {items.length === 0 && <Card className="text-center"><p className="text-sm">No repeating payments found yet. More history makes detection better.</p></Card>}
      {items.map(({ item, category, canTagIncome }) => {
        const id = item.name + item.direction;
        return (
          <Card key={id}>
            <div className="flex items-baseline justify-between gap-2">
              <div className="min-w-0"><p className="truncate text-sm font-semibold">{item.name}</p>
                <p className="text-xs text-muted-foreground">{category} · {item.frequency} · seen {item.count} times · next about {day(item.next)}</p></div>
              <span className="tabular shrink-0 text-sm font-semibold">{formatMinor(item.direction === "out" ? -BigInt(item.amountMinor) : BigInt(item.amountMinor))}</span>
            </div>
            <div className="mt-1 flex flex-wrap gap-2">
              <button type="button" disabled={!set || data.accounts.length === 0} aria-label={`Review ${item.name} as a prediction`} onClick={() => setDraft(suggestionDraft(item, today(), ids))} className={btn}>Review</button>
              {canTagIncome && <button type="button" disabled={busyKey !== ""} aria-label={`Tag ${item.name} as Income`} onClick={() => void tagIncome(item.name, id)} className={btn}>{busyKey === id ? "Saving…" : "Tag as Income"}</button>}
            </div>
          </Card>
        );
      })}
      {set && <PredictionSheet userId={userId} set={set} accounts={data.accounts} open={draft !== null} onOpenChange={(o) => { if (!o) setDraft(null); }} draft={draft ?? undefined}
        onSaved={() => { setNote("Prediction saved. Account balances were kept."); reload(); }} onConflict={() => setNote("Your planner changed elsewhere — showing the latest. Check and try again.")} />}
    </div>
  );
}
