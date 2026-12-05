"use client";
import { useMemo, useRef, useState } from "react";
import { PredictionSheet } from "@/components/bills/prediction-sheet";
import { describeSuggestions, foundOutgoingDraft, suggestionDraft, type PredictionInput } from "@/lib/bills/model";
import { aiProblem, loadFoundOutgoings, PROBLEM_TEXT } from "@/lib/client/ai-api";
import { useAiAllowed } from "@/components/ai/use-ai-allowed";
import type { FoundOutgoing } from "@/lib/ai/routes";
import { saveMerchantRule } from "@/lib/client/tag-rules";
import { formatMinor } from "@/lib/home/money";
import { detectRecurring } from "@/lib/home/recurring";
import { tagMap } from "@/lib/home/spending";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";
import { suggestionCadence } from "@/lib/bills/tidy";
import { cadenceText } from "@/lib/home/tidy";
import { Money } from "@/components/tidy/money";
import { MerchantTile } from "@/components/tidy/tx-row";
import { BackLink, Failed, h1Cls, Loading, pageCls } from "@/components/tidy/section";
import { moreCls, quietCls } from "@/components/tidy/link";
import { cn } from "@/lib/utils";

const today = () => new Date().toLocaleDateString("en-CA");
const day = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });

export function SuggestionsScreen({ userId, data, state, error, stale = false, reload, onNavigate }: { userId: string; data?: WorkspaceData; stale?: boolean; state: "loading" | "ready" | "error"; error?: string; reload: () => void; onNavigate: (hash: string) => void }) {
  const [draft, setDraft] = useState<PredictionInput | null>(null);
  const [busyKey, setBusyKey] = useState("");
  const [note, setNote] = useState("");
  const ai = useAiAllowed(userId);
  const [found, setFound] = useState<FoundOutgoing[] | null>(null);
  const [asking, setAsking] = useState(false);
  const [aiNote, setAiNote] = useState("");
  const ruleKey = useRef<{ current: { body: string; key: string } | null }>({ current: null }).current;
  const items = useMemo(() => {
    if (!data) return [];
    const tags = tagMap(data.customTags);
    return describeSuggestions(detectRecurring(data.transactions, data.events.map((e) => e.name)), data.transactions, tags);
  }, [data]);
  if (state === "error") return <Failed message={error} retry={reload} />;
  if (!data) return <Loading label="Loading suggestions" />;
  const set = data.planner;
  const ids = data.accounts.map((a) => a.id);
  async function tagIncome(name: string, id: string) {
    if (busyKey) return;
    setBusyKey(id); setNote("");
    const res = await saveMerchantRule(userId, { merchant: name, tagId: "tag-0", displayName: name }, ruleKey);
    setBusyKey("");
    if (res.ok) { setNote(`Saved: ${name} is tagged Income from now on.`); reload(); } else setNote(res.message);
  }
  async function findMore() {
    if (asking) return;
    setAsking(true); setAiNote("");
    try { const list = await loadFoundOutgoings(userId); setFound(list); setAiNote(list.length ? "" : "AI found nothing new."); }
    catch (e) { setAiNote(PROBLEM_TEXT[aiProblem(e)]); }
    setAsking(false);
  }
  const addCls = cn(moreCls, "min-h-[36px] text-sm");
  return (
    <div className={pageCls}>
      <BackLink label="Bills" onClick={() => onNavigate("#planner")} />
      <h1 className={h1Cls}>Suggested repeating payments</h1>
      <p className="m-0 mt-2 text-base text-muted-foreground">Found in your saved transactions: payments from the same merchant repeating weekly, fortnightly or monthly at a similar amount. Adding one opens it for you to check; nothing is saved until you confirm.</p>
      {note && <p role="status" className="m-0 mt-3 text-sm text-muted-foreground">{note}</p>}
      {stale && <p role="status" className="m-0 mt-3 text-sm text-muted-foreground">Couldn&rsquo;t refresh, showing your last update</p>}
      {items.length === 0 && <p className="m-0 mt-8 text-base text-muted-foreground">No repeating payments found yet. More history makes detection better.</p>}
      {items.length > 0 && <ul className="m-0 mt-6 list-none p-0">
        {items.map(({ item, category, canTagIncome }) => {
          const id = item.name + item.direction, amount = item.direction === "out" ? -BigInt(item.amountMinor) : BigInt(item.amountMinor);
          return (
            <li key={id} className="grid grid-cols-[40px_minmax(0,1fr)_auto] items-start gap-x-3.5 py-2.5">
              <MerchantTile name={item.name} />
              <span className="min-w-0">
                <span className="block truncate text-[17px] leading-tight">{item.name}</span>
                <span className="block text-sm text-muted-foreground">{suggestionCadence(item)}, typically {formatMinor(amount < 0n ? -amount : amount)}</span>
                <span className="block text-[13px] text-muted-foreground">{category}, seen {item.count} times, next about {day(item.next)}</span>
                <span className="flex flex-wrap gap-x-5">
                  <button type="button" disabled={!set || data.accounts.length === 0} aria-label={`Add ${item.name} to bills`} onClick={() => setDraft(suggestionDraft(item, today(), ids))} className={addCls}>Add to bills</button>
                  {canTagIncome && <button type="button" disabled={busyKey !== ""} aria-label={`Tag ${item.name} as Income`} onClick={() => void tagIncome(item.name, id)} className={cn(quietCls, "min-h-[36px]")}>{busyKey === id ? "Saving…" : "Tag as Income"}</button>}
                </span>
              </span>
              <span className={cn("whitespace-nowrap text-right text-[17px] leading-tight", amount > 0n && "text-money-in")}><Money minor={amount} sign /></span>
            </li>
          );
        })}
      </ul>}
      {ai === "ready" && (
        <div className="mt-8 flex flex-col items-start">
          <button type="button" disabled={asking} onClick={() => void findMore()} className={cn(quietCls, "text-base text-foreground")}><span aria-hidden className="text-ask mr-1.5">✦</span>{asking ? "Asking AI…" : "Find more with AI"}</button>
          <span className="text-sm text-muted-foreground">Sends your recent transaction descriptions and amounts to AI. It only suggests; you review each one.</span>
        </div>
      )}
      {ai === "off" && <p className="m-0 mt-8 text-sm text-muted-foreground">Automatic AI is off — <button type="button" onClick={() => onNavigate("#aisettings")} className="text-accent underline-offset-4 hover:underline cursor-pointer">turn on in Insights &amp; AI</button> to find more.</p>}
      {aiNote && <p role="status" className="m-0 mt-3 text-sm text-muted-foreground">{aiNote}</p>}
      {found && found.length > 0 && <ul className="m-0 mt-4 list-none p-0">
        {found.map((f) => (
          <li key={f.name + f.direction} role="group" aria-label={`AI found ${f.name}`} className="grid grid-cols-[40px_minmax(0,1fr)_auto] items-start gap-x-3.5 py-2.5">
            <MerchantTile name={f.name} />
            <span className="min-w-0">
              <span className="block truncate text-[17px] leading-tight"><span aria-hidden className="text-ask">✦</span> {f.name}</span>
              <span className="block text-sm text-muted-foreground">{cadenceText({ date: f.nextDate, frequency: f.frequency, interval: f.interval })}, next about {day(f.nextDate)}</span>
              <span className="block text-[13px] text-muted-foreground">{f.evidence}</span>
              <button type="button" disabled={!set || data.accounts.length === 0} aria-label={`Add ${f.name} to bills`} onClick={() => setDraft(foundOutgoingDraft(f, today(), ids))} className={addCls}>Add to bills</button>
            </span>
            <span className={cn("whitespace-nowrap text-right text-[17px] leading-tight", f.direction === "in" && "text-money-in")}>{f.direction === "out" ? "−" : "+"}£{f.amountPounds}</span>
          </li>
        ))}
      </ul>}
      {set && <PredictionSheet userId={userId} set={set} accounts={data.accounts} open={draft !== null} onOpenChange={(o) => { if (!o) setDraft(null); }} draft={draft ?? undefined}
        onSaved={() => { setNote("Prediction saved. Account balances were kept."); reload(); }} onConflict={() => setNote("Your planner changed elsewhere, showing the latest. Check and try again.")} />}
    </div>
  );
}
