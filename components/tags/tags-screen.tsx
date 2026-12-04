"use client";
import { useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Card, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TagSheet } from "@/components/tags/tag-sheet";
import { useTagSet } from "@/components/tags/use-tag-set";
import { postTags } from "@/lib/client/tags-command";
import { BUILTIN_TAGS, uncategorisedCount } from "@/lib/home/spending";
import { buildDetailed, buildTagDelete, deleteWarning, MAX_TAGS, tagUsage, usageText, type Tag, type TagsBody } from "@/lib/tags/model";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";

const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator";
const btn = `inline-flex min-h-[44px] items-center justify-center rounded-xl border border-border px-4 text-sm font-medium cursor-pointer hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50 ${focus}`;

function Dot({ tag }: { tag: { color?: string; icon?: string } }) {
  return tag.icon
    ? <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full" style={{ background: tag.color }}><img src={`/assets/${tag.icon}`} alt="" className="h-5 w-5" /></span>
    : <i aria-hidden className="h-3 w-3 shrink-0 rounded-full" style={{ background: tag.color }} />;
}

export function TagsScreen({ userId, data, state, error, stale = false, reload, onNavigate }: { userId: string; data?: WorkspaceData; stale?: boolean; state: "loading" | "ready" | "error"; error?: string; reload: () => void; onNavigate: (hash: string) => void }) {
  const { set, error: setError, refresh } = useTagSet(userId, data?.fetchedAt);
  const [editing, setEditing] = useState<Tag | "new" | null>(null);
  const [deleting, setDeleting] = useState<Tag | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState("");
  const [note, setNote] = useState("");
  const attempt = useRef<{ body: string; key: string } | null>(null);
  const usage = useMemo(() => {
    const budgets = data?.budgets?.budgets.map((b) => b.tagIds) ?? [];
    return (id: string) => (set && data ? tagUsage(set, id, data.transactions, budgets) : null);
  }, [set, data]);
  const toSort = data ? uncategorisedCount(data.transactions) : 0;

  const back = <button type="button" onClick={() => onNavigate("#transactions")} className={`inline-flex min-h-[44px] items-center gap-1 self-start rounded-xl px-1 text-sm font-semibold text-primary cursor-pointer ${focus}`}><ChevronLeft className="h-4 w-4" aria-hidden />Spending</button>;
  if (state === "error") return (
    <div className="p-6 text-center"><p role="alert" className="mb-3 text-sm">{error}</p>
      <button onClick={reload} className={`min-h-[44px] rounded-xl border border-border px-4 py-2 text-sm cursor-pointer ${focus}`}>Try again</button></div>
  );
  if (!data || (!set && !setError)) return <div role="status" aria-label="Loading your tags" aria-busy="true" className="space-y-3 p-4">{[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-3xl bg-muted motion-reduce:animate-none" />)}</div>;
  if (!set) return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3 p-4">{back}<div className="p-6 text-center"><p role="alert" className="mb-3 text-sm">{setError}</p>
      <button onClick={refresh} className={`min-h-[44px] rounded-xl border border-border px-4 py-2 text-sm cursor-pointer ${focus}`}>Try again</button></div></div>
  );

  const changed = () => { reload(); refresh(); };
  const conflict = () => setNote("Tags changed elsewhere — showing the latest. Check and try again.");
  async function send(body: TagsBody): Promise<{ ok: boolean; conflict: boolean; message: string }> {
    const text = JSON.stringify(body);
    const key = attempt.current?.body === text ? attempt.current.key : crypto.randomUUID();
    attempt.current = { body: text, key }; // reused for an identical retry after a network/5xx failure
    const res = await postTags(userId, body, key);
    if (res.ok) { attempt.current = null; return { ok: true, conflict: false, message: "" }; }
    if (res.status === 400 || res.status === 401 || res.status === 409 || res.status === 413) attempt.current = null;
    return { ok: false, conflict: res.status === 409, message: res.message };
  }
  async function toggleDetailed(checked: boolean) {
    if (busy || !set) return;
    setBusy(true); setNote("");
    const res = await send(buildDetailed(set, checked));
    setBusy(false);
    if (res.ok) setNote(checked ? "Detailed tags on. Custom tags can now have a parent." : "Detailed tags off. Saved parents are kept.");
    else if (res.conflict) conflict(); else setNote(res.message);
    changed();
  }
  async function remove() {
    if (busy || !deleting || !set) return;
    setBusy(true); setDialogError("");
    const res = await send(buildTagDelete(set, deleting.id));
    setBusy(false);
    if (res.ok) { const n = deleting.name; setDeleting(null); setNote(`Deleted ${n}. Its entries moved to Uncategorised.`); changed(); return; }
    if (res.conflict) { setDeleting(null); changed(); conflict(); return; }
    setDialogError(res.message);
  }
  const full = set.tags.length >= MAX_TAGS;
  const deletingUsage = deleting ? usage(deleting.id) : null;
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3 p-4">
      {back}
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-lg font-semibold">Tags &amp; rules</h1>
        <button type="button" disabled={full} onClick={() => { setNote(""); setEditing("new"); }} className={`${btn} gap-1 bg-primary text-primary-foreground hover:bg-primary`}><Plus className="h-4 w-4" aria-hidden />Add custom tag</button>
      </div>
      <p className="text-sm text-muted-foreground">Up to {MAX_TAGS} custom tags, with colours, icons and optional parents, are saved to your workspace. Transaction assignments are saved and budget spending uses saved outgoing transactions.</p>
      {note && <p role="status" className="text-sm text-muted-foreground">{note}</p>}
      {(stale || setError) && <p role="status" className="text-xs text-muted-foreground">Couldn&rsquo;t refresh — showing your last update</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => onNavigate("#tagrules")} className={btn}>Automatic tagging rules ({set.rules.length})</button>
        {toSort > 0 && <button type="button" onClick={() => onNavigate("#quicktag")} className={btn}>Sort {toSort} uncategorised</button>}
        <button type="button" onClick={() => onNavigate("#merchants")} className={btn}>Merchants</button>
      </div>
      <Card>
        <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3">
          <span className="text-sm"><span className="font-medium">Show more detailed tags</span><span className="block text-xs text-muted-foreground">Access a third level of tags in tag selector</span></span>
          <input type="checkbox" role="switch" checked={set.detailed} disabled={busy} onChange={(e) => void toggleDetailed(e.target.checked)} className="h-5 w-5 shrink-0" />
        </label>
      </Card>
      <Card aria-label="Custom tags"><CardTitle>Custom tags ({set.tags.length} of {MAX_TAGS})</CardTitle>
        {set.tags.length === 0 ? <p className="text-sm text-muted-foreground">No custom tags yet.</p> : (
          <ul className="m-0 flex list-none flex-col p-0">{set.tags.map((t) => {
            const u = usage(t.id);
            return (
              <li key={t.id}><button type="button" aria-label={`Edit tag ${t.name}`} onClick={() => { setNote(""); setEditing(t); }} className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-1 py-1 text-left cursor-pointer hover:bg-muted ${focus}`}>
                <Dot tag={t} />
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{t.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{t.parent ? `Under ${t.parent}` : "Custom tag"}{u ? ` · ${usageText(u)}` : ""}</span></span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden /></button></li>
            );
          })}</ul>
        )}
      </Card>
      <Card aria-label="Built-in tags"><CardTitle>Built-in tags</CardTitle>
        <p className="mb-1 text-xs text-muted-foreground">Built-in tags can&rsquo;t be renamed or deleted.</p>
        <ul className="m-0 flex list-none flex-col p-0">{BUILTIN_TAGS.map((t) => {
          const u = usage(t.id);
          return <li key={t.id} className="flex min-h-[44px] items-center gap-3 px-1"><Dot tag={t} /><span className="min-w-0 flex-1 truncate text-sm">{t.name}</span>{u && <span className="text-xs text-muted-foreground">{usageText(u)}</span>}</li>;
        })}</ul>
      </Card>

      <TagSheet userId={userId} set={set} tag={editing && editing !== "new" ? editing : undefined} open={editing !== null} onOpenChange={(o) => { if (!o) setEditing(null); }}
        onSaved={() => { setNote("Custom tag saved. Transaction assignments and budget links are saved."); changed(); }} onConflict={conflict}
        onDelete={() => { const t = editing; if (t && t !== "new") { setEditing(null); setDialogError(""); setDeleting(t); } }} />
      <Dialog open={deleting !== null} onOpenChange={(o) => { if (!o && !busy) setDeleting(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete {deleting?.name}?</DialogTitle>
            <DialogDescription>{deletingUsage ? deleteWarning(deletingUsage) : deleteWarning({ entries: 0, rules: 0, budgets: 0, children: 0 })}</DialogDescription></DialogHeader>
          {deletingUsage && <p className="text-sm text-muted-foreground">{usageText(deletingUsage)}{deletingUsage.children ? ` · ${deletingUsage.children} child ${deletingUsage.children === 1 ? "tag" : "tags"}` : ""}</p>}
          {dialogError && <p role="alert" className="text-sm text-danger">{dialogError}</p>}
          <DialogFooter>
            <button type="button" onClick={() => setDeleting(null)} disabled={busy} className={btn}>Cancel</button>
            <button type="button" onClick={remove} disabled={busy} className={`${btn} border-transparent bg-danger text-danger-foreground hover:bg-danger`}>{busy ? "Deleting…" : "Delete tag"}</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
