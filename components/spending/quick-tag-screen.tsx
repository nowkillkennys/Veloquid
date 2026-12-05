"use client";
import { useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { buildTransactionTags, postLedgerCommand } from "@/lib/client/ledger-command";
import { aiProblem, loadSortSuggestions, PROBLEM_TEXT } from "@/lib/client/ai-api";
import { useAiAllowed } from "@/components/ai/use-ai-allowed";
import type { SortSuggestion } from "@/lib/ai/routes";
import { saveMerchantRule, stillUncategorised } from "@/lib/client/tag-rules";
import { formatMinor } from "@/lib/home/money";
import { signedText } from "@/lib/spending/tidy";
import { tagMap } from "@/lib/home/spending";
import { choosableTags, looksLikeReference, normaliseMerchant, quickTagGroups, type QuickTagGroup } from "@/lib/spending/quick-tag";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";
import { BackLink, Failed, h1Cls, Loading, pageCls } from "@/components/tidy/section";
import { checkCls, fieldCls, labelCls, quietCls, solidCls, TidyLink } from "@/components/tidy/link";
const MAX_GROUPS = 40;
const dateLabel = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const signed = (m: string) => signedText(m);

interface Submit { merchant: string; tagId: string; always: boolean; displayName: string }

const CONFIDENCE = { low: "low confidence", medium: "medium confidence", high: "high confidence" } as const;

function MerchantGroup({ group, tags, busy, onSubmit, suggestion, onSkip }: { group: QuickTagGroup; tags: { id: string; name: string }[]; busy: boolean; onSubmit: (g: QuickTagGroup, s: Submit) => void; suggestion?: SortSuggestion; onSkip: () => void }) {
  const isRef = looksLikeReference(group.merchant);
  const [merchant, setMerchant] = useState(group.merchant);
  const [tagId, setTagId] = useState("");
  const [always, setAlways] = useState(true);
  const [displayName, setDisplayName] = useState("");
  const n = group.rows.length;
  const id = `qt-${group.key.replace(/[^a-z0-9]+/gi, "-")}`;
  const ready = tagId !== "" && merchant.trim().length >= 2;
  const suggestedName = suggestion ? tags.find((t) => t.id === suggestion.tagId)?.name : undefined;
  return (
    <form className="mb-12" onSubmit={(e) => { e.preventDefault(); if (ready && !busy) onSubmit(group, { merchant: merchant.trim(), tagId, always: always || displayName.trim() !== "", displayName: displayName.trim() }); }}>
      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className="m-0 p-0"><span className="block text-[20px] font-semibold leading-tight tracking-[-0.01em]">{group.merchant}</span>
          <span className="mt-0.5 block text-base text-muted-foreground">{n} {n === 1 ? "entry" : "entries"}, {formatMinor(group.totalMinor)}</span></legend>
        {suggestion && suggestedName && (
          <div role="group" aria-label={`AI suggestion for ${group.merchant}`} className="mt-4 text-base">
            <p className="m-0"><span className="text-ask"><span aria-hidden>✦</span> AI</span> suggests <span className="font-semibold">{suggestedName}</span> <span className="text-sm text-muted-foreground">({CONFIDENCE[suggestion.confidence]})</span></p>
            <p className="m-0 text-sm text-muted-foreground">{suggestion.reason}</p>
            <div className="flex flex-wrap gap-x-5">
              <TidyLink disabled={tagId === suggestion.tagId} onClick={() => setTagId(suggestion.tagId)}>{tagId === suggestion.tagId ? "Selected" : "Accept"}</TidyLink>
              <TidyLink tone="muted" className="text-base" onClick={onSkip}>Skip</TidyLink>
            </div>
            <p className="m-0 text-sm text-muted-foreground">Accept only picks the tag below. Nothing is tagged until you press Tag.</p>
          </div>
        )}
        <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-3 sm:grid-cols-2">
          <div className="min-w-0"><label className={labelCls} htmlFor={id + "-m"}>Merchant text to match</label>
            <input id={id + "-m"} value={merchant} maxLength={80} minLength={2} required onChange={(e) => setMerchant(e.target.value)} className={fieldCls} /></div>
          <div className="min-w-0"><label className={labelCls} htmlFor={id + "-t"}>Tag</label>
            <select id={id + "-t"} value={tagId} required onChange={(e) => setTagId(e.target.value)} className={fieldCls}><option value="">Choose a tag</option>{tags.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
        </div>
        {isRef ? (
          <div className="mt-3 text-base">
            <p className="m-0 text-muted-foreground">Looks like a bank transfer reference ({group.rows.map((r) => `${r.date} ${signed(r.amountMinor)}`).join(", ")}).</p>
            <label className={`${labelCls} mt-3`} htmlFor={id + "-d"}>Who is this? Optional, for example Landlord. Saves a rule that renames and tags this reference from now on.</label>
            <input id={id + "-d"} value={displayName} maxLength={80} onChange={(e) => setDisplayName(e.target.value)} className={fieldCls} />
          </div>
        ) : (
          <label className={`${checkCls} mt-2`}><input type="checkbox" checked={always} onChange={(e) => setAlways(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--accent)]" />Always tag this merchant</label>
        )}
        <details className="text-base text-muted-foreground"><summary className={cn(quietCls, "text-base")}>Show the {n} {n === 1 ? "entry" : "entries"}</summary>
          <ul className="m-0 mb-2 list-none p-0">{group.rows.slice(0, 20).map((r) => <li key={r.id} className="flex justify-between gap-3 py-1 text-sm"><span className="min-w-0 truncate">{dateLabel(r.date)}, {r.name}</span><span className="shrink-0">{signed(r.amountMinor)}</span></li>)}{n > 20 && <li className="py-1 text-sm">and {n - 20} more</li>}</ul></details>
        <button type="submit" disabled={busy || !ready} className={`${solidCls} mt-2`}>Tag {n}</button>
      </fieldset>
    </form>
  );
}

export function QuickTagScreen({ data, state, error, stale = false, userId, reload, onNavigate }: { userId: string; data?: WorkspaceData; stale?: boolean; state: "loading" | "ready" | "error"; error?: string; reload: () => void; onNavigate: (hash: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState("");
  const ai = useAiAllowed(userId);
  const [suggestions, setSuggestions] = useState<Map<string, SortSuggestion>>(new Map());
  const [asking, setAsking] = useState(false);
  const [aiNote, setAiNote] = useState("");
  const ruleKey = useRef<{ body: string; key: string } | null>(null);
  const tagKey = useRef<{ sig: string; key: string } | null>(null);
  const groups = useMemo(() => (data ? quickTagGroups(data.transactions) : []), [data]);
  const tags = useMemo(() => (data ? choosableTags(tagMap(data.customTags)) : []), [data]);

  if (state === "error") return <Failed message={error} retry={reload} />;
  if (!data) return <Loading label="Loading uncategorised entries" />;

  // Tags the listed entries (ledger version + per-attempt idempotency key; the key is reused only for an identical retry).
  async function tagIds(ids: string[], tagId: string, version: number) {
    const sig = `${tagId}:${ids.join(",")}:${version}`;
    const key = tagKey.current?.sig === sig ? tagKey.current.key : crypto.randomUUID();
    tagKey.current = { sig, key };
    const res = await postLedgerCommand(userId, buildTransactionTags(ids, tagId, version), key);
    if (res.ok || res.status === 400 || res.status === 401 || res.status === 409) tagKey.current = null;
    return res;
  }
  async function submit(group: QuickTagGroup, s: Submit) {
    if (busy) return;
    setBusy(true); setMessage(""); setFailure("");
    const ids = group.rows.map((r) => r.id);
    let failed = "";
    if (s.always) {
      const rule = await saveMerchantRule(userId, { merchant: s.merchant, tagId: s.tagId, displayName: s.displayName }, ruleKey);
      if (!rule.ok) failed = rule.message;
      else {
        // Rule matching is phrase-based; tag any grouped rows it did not cover (legacy behaviour).
        const left = await stillUncategorised(userId, ids);
        if (!left.ok) failed = `Rule saved, but ${left.message.toLowerCase()}. Reloaded; try again to finish tagging.`;
        else if (left.ids.length) {
          const res = await tagIds(left.ids, s.tagId, left.version);
          if (!res.ok) failed = `Rule saved, but the remaining entries weren't tagged: ${res.message}`;
        }
      }
    } else {
      const res = await tagIds(ids, s.tagId, data!.ledgerVersion);
      if (!res.ok) failed = res.message;
    }
    setBusy(false);
    if (failed) setFailure(failed); else setMessage(`Tagged ${group.merchant}${s.always ? " and saved a rule" : ""}.`);
    reload(); // success removes the group; a conflict or partial save needs the latest data either way
  }

  async function suggest() {
    if (asking) return;
    setAsking(true); setAiNote("");
    try {
      const list = await loadSortSuggestions(userId);
      setSuggestions(new Map(list.map((x) => [normaliseMerchant(x.merchant), x])));
      setAiNote(list.length ? `AI made ${list.length} suggestion${list.length === 1 ? "" : "s"}. Nothing has been tagged.` : "AI had no confident suggestions.");
    } catch (e) { setAiNote(PROBLEM_TEXT[aiProblem(e)]); }
    setAsking(false);
  }
  const skip = (key: string) => setSuggestions((m) => { const n = new Map(m); n.delete(key); return n; });
  const shown = groups.slice(0, MAX_GROUPS);
  return (
    <div className={pageCls}>
      <BackLink label="Spending" onClick={() => onNavigate("#transactions")} />
      <h1 className={h1Cls}>Sort uncategorised</h1>
      <p className="m-0 mt-2 max-w-[60ch] text-base text-muted-foreground">Pick a tag for each merchant. With &ldquo;Always&rdquo;, a merchant rule is saved so future imports are tagged automatically. Manual choices, transfers and pot movements are not changed.</p>
      {stale && <p role="status" className="m-0 mt-2 text-[13px] text-muted-foreground">Couldn&rsquo;t refresh, showing your last update.</p>}
      <p role={failure ? "alert" : "status"} className={`m-0 mt-2 min-h-6 text-base ${failure ? "text-danger" : ""}`}>{failure || message || (busy ? "Working…" : "")}</p>
      {shown.length > 0 && ai === "ready" && (
        <div className="mb-6 flex flex-wrap items-center gap-x-4">
          <button type="button" disabled={asking || busy} onClick={() => void suggest()} className={cn(quietCls, "text-base text-foreground")}><span aria-hidden className="mr-1 text-ask">✦</span>{asking ? "Asking AI…" : "Suggest tags"}</button>
          <span className="text-sm text-muted-foreground">Sends merchant names and amounts from these groups to AI. It only suggests.</span>
        </div>
      )}
      {shown.length > 0 && ai === "off" && <p className="m-0 mb-6 text-sm text-muted-foreground">Automatic AI is off — <button type="button" onClick={() => onNavigate("#aisettings")} className="rounded text-accent underline-offset-2 hover:underline cursor-pointer">turn on in Insights &amp; AI</button> to get tag suggestions.</p>}
      {aiNote && <p role="status" className="m-0 mb-6 text-base text-muted-foreground">{aiNote}</p>}
      <div className="mt-4">
        {shown.length === 0 ? (
          <div className="mb-10"><h2 className="m-0 text-[22px] font-semibold tracking-[-0.015em]">All sorted</h2><p className="m-0 mt-1 text-base text-muted-foreground">Nothing uncategorised is waiting for a tag.</p></div>
        ) : shown.map((g) => <MerchantGroup key={g.key} group={g} tags={tags} busy={busy} onSubmit={submit} suggestion={suggestions.get(g.key)} onSkip={() => skip(g.key)} />)}
      </div>
      {groups.length > MAX_GROUPS && <p className="m-0 mb-4 text-sm text-muted-foreground">Showing the {MAX_GROUPS} biggest groups of {groups.length}. Sort these and the rest will follow.</p>}
      <TidyLink onClick={() => onNavigate("#tagrules")}>Automatic tagging rules</TidyLink>
    </div>
  );
}
