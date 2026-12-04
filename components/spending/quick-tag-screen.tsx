"use client";
import { useMemo, useRef, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { Card } from "@/components/ui/card";
import { buildTransactionTags, postLedgerCommand } from "@/lib/client/ledger-command";
import { saveMerchantRule, stillUncategorised } from "@/lib/client/tag-rules";
import { formatMinor } from "@/lib/home/money";
import { tagMap } from "@/lib/home/spending";
import { choosableTags, looksLikeReference, quickTagGroups, type QuickTagGroup } from "@/lib/spending/quick-tag";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";

const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator";
const fieldCls = `mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-sm ${focus}`;
const MAX_GROUPS = 40;
const dateLabel = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const signed = (m: string) => (BigInt(m) > 0n ? `+${formatMinor(m)}` : formatMinor(m));

interface Submit { merchant: string; tagId: string; always: boolean; displayName: string }

function GroupCard({ group, tags, busy, onSubmit }: { group: QuickTagGroup; tags: { id: string; name: string }[]; busy: boolean; onSubmit: (g: QuickTagGroup, s: Submit) => void }) {
  const isRef = looksLikeReference(group.merchant);
  const [merchant, setMerchant] = useState(group.merchant);
  const [tagId, setTagId] = useState("");
  const [always, setAlways] = useState(true);
  const [displayName, setDisplayName] = useState("");
  const n = group.rows.length;
  const id = `qt-${group.key.replace(/[^a-z0-9]+/gi, "-")}`;
  const ready = tagId !== "" && merchant.trim().length >= 2;
  return (
    <Card>
      <form onSubmit={(e) => { e.preventDefault(); if (ready && !busy) onSubmit(group, { merchant: merchant.trim(), tagId, always: always || displayName.trim() !== "", displayName: displayName.trim() }); }}>
        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className="text-sm font-semibold">{group.merchant} <span className="font-normal text-muted-foreground">· {n} {n === 1 ? "entry" : "entries"} · <span className="tabular">{formatMinor(group.totalMinor)}</span></span></legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <label className="text-xs text-muted-foreground" htmlFor={id + "-m"}>Merchant text to match
              <input id={id + "-m"} value={merchant} maxLength={80} minLength={2} required onChange={(e) => setMerchant(e.target.value)} className={fieldCls} /></label>
            <label className="text-xs text-muted-foreground" htmlFor={id + "-t"}>Tag
              <select id={id + "-t"} value={tagId} required onChange={(e) => setTagId(e.target.value)} className={fieldCls}><option value="">Choose a tag</option>{tags.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
          </div>
          {isRef ? (
            <div className="mt-2 text-sm">
              <p className="text-muted-foreground">Looks like a bank transfer reference ({group.rows.map((r) => `${r.date} ${signed(r.amountMinor)}`).join(", ")}).</p>
              <label className="mt-2 block text-xs text-muted-foreground" htmlFor={id + "-d"}>Who is this? (optional, e.g. Landlord) — saves a rule that renames and tags this reference from now on
                <input id={id + "-d"} value={displayName} maxLength={80} onChange={(e) => setDisplayName(e.target.value)} className={fieldCls} /></label>
            </div>
          ) : (
            <label className="mt-2 flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" checked={always} onChange={(e) => setAlways(e.target.checked)} className="h-5 w-5" />Always tag this merchant</label>
          )}
          <details className="mt-1 text-xs text-muted-foreground"><summary className={`min-h-[44px] cursor-pointer py-3 ${focus}`}>Show the {n} {n === 1 ? "entry" : "entries"}</summary>
            <ul className="m-0 list-none p-0">{group.rows.slice(0, 20).map((r) => <li key={r.id} className="flex justify-between gap-2 py-0.5"><span className="truncate">{dateLabel(r.date)} · {r.name}</span><span className="tabular shrink-0">{signed(r.amountMinor)}</span></li>)}{n > 20 && <li>and {n - 20} more</li>}</ul></details>
          <button type="submit" disabled={busy || !ready} className={`mt-1 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${focus}`}>Tag {n}</button>
        </fieldset>
      </form>
    </Card>
  );
}

export function QuickTagScreen({ data, state, error, stale = false, userId, reload, onNavigate }: { userId: string; data?: WorkspaceData; stale?: boolean; state: "loading" | "ready" | "error"; error?: string; reload: () => void; onNavigate: (hash: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState("");
  const ruleKey = useRef<{ body: string; key: string } | null>(null);
  const tagKey = useRef<{ sig: string; key: string } | null>(null);
  const groups = useMemo(() => (data ? quickTagGroups(data.transactions) : []), [data]);
  const tags = useMemo(() => (data ? choosableTags(tagMap(data.customTags)) : []), [data]);

  if (state === "error") return (
    <div className="p-6 text-center"><p role="alert" className="mb-3 text-sm">{error}</p>
      <button onClick={reload} className={`min-h-[44px] rounded-xl border border-border px-4 py-2 text-sm cursor-pointer ${focus}`}>Try again</button></div>
  );
  if (!data) return <div role="status" aria-label="Loading uncategorised entries" aria-busy="true" className="space-y-3 p-4">{[0, 1, 2].map((i) => <div key={i} className="h-32 animate-pulse rounded-3xl bg-muted motion-reduce:animate-none" />)}</div>;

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

  const shown = groups.slice(0, MAX_GROUPS);
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3 p-4">
      <button type="button" onClick={() => onNavigate("#transactions")} className={`inline-flex min-h-[44px] items-center gap-1 self-start rounded-xl px-1 text-sm font-semibold text-primary cursor-pointer ${focus}`}><ChevronLeft className="h-4 w-4" aria-hidden />Spending</button>
      <h1 className="text-lg font-semibold">Sort uncategorised</h1>
      <p className="text-sm text-muted-foreground">Pick a tag for each merchant. With &ldquo;Always&rdquo;, a merchant rule is saved so future imports are tagged automatically. Manual choices, transfers and pot movements are not changed.</p>
      {stale && <p role="status" className="text-xs text-muted-foreground">Couldn&rsquo;t refresh — showing your last update</p>}
      <p role={failure ? "alert" : "status"} className="min-h-5 text-sm">{failure || message || (busy ? "Working…" : "")}</p>
      {shown.length === 0 ? (
        <Card className="text-center"><h2 className="text-base font-semibold">All sorted</h2><p className="text-sm text-muted-foreground">No eligible uncategorised entries.</p></Card>
      ) : shown.map((g) => <GroupCard key={g.key} group={g} tags={tags} busy={busy} onSubmit={submit} />)}
      {groups.length > MAX_GROUPS && <p className="text-xs text-muted-foreground">Showing the {MAX_GROUPS} biggest groups of {groups.length}. Sort these and the rest will follow.</p>}
      <button type="button" onClick={() => onNavigate("#tagrules")} className={`inline-flex min-h-[44px] items-center self-start rounded-xl px-1 text-sm font-semibold text-primary cursor-pointer ${focus}`}>Automatic tagging rules</button>
    </div>
  );
}
