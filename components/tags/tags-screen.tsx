"use client";
import { useMemo, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TagSheet } from "@/components/tags/tag-sheet";
import { useTagSet } from "@/components/tags/use-tag-set";
import { postTags } from "@/lib/client/tags-command";
import { BUILTIN_TAGS, uncategorisedCount } from "@/lib/home/spending";
import { buildDetailed, buildTagDelete, deleteWarning, MAX_TAGS, tagUsage, usageText, type Tag, type TagsBody } from "@/lib/tags/model";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";
import { Part, SwitchRow, btn, focus, hint, primaryBtn } from "@/components/settings/frame";
import { BackLink, Failed, Loading, h1Cls, pageCls } from "@/components/tidy/section";
import { dangerCls, moreCls } from "@/components/tidy/link";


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

  const back = <BackLink label="Spending" onClick={() => onNavigate("#transactions")} />;
  if (state === "error") return <Failed message={error} retry={reload} />;
  if (!data || (!set && !setError)) return <Loading label="Loading your tags" />;
  if (!set) return <div className={pageCls}>{back}<Failed message={setError} retry={refresh} /></div>;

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
    <div className={pageCls}>
      {back}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className={h1Cls}>Tags &amp; rules</h1>
        <button type="button" disabled={full} onClick={() => { setNote(""); setEditing("new"); }} className={`${primaryBtn} gap-1.5`}><Plus className="h-4 w-4" aria-hidden />Add custom tag</button>
      </div>
      <div className="flex flex-col gap-10">
        <div className="flex flex-col gap-2">
          <p className={hint}>Up to {MAX_TAGS} custom tags, with colours, icons and optional parents, are saved to your workspace. Transaction assignments are saved and budget spending uses saved outgoing transactions.</p>
          {note && <p role="status" className={hint}>{note}</p>}
          {(stale || setError) && <p role="status" className={hint}>Couldn&rsquo;t refresh, showing your last update</p>}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-0">
            <button type="button" onClick={() => onNavigate("#tagrules")} className={btn}>Automatic tagging rules ({set.rules.length})</button>
            {toSort > 0 && <button type="button" onClick={() => onNavigate("#quicktag")} className={moreCls}>Sort {toSort} uncategorised</button>}
            <button type="button" onClick={() => onNavigate("#merchants")} className={btn}>Merchants</button>
          </div>
          <SwitchRow label="Show more detailed tags" hint="Access a third level of tags in tag selector" checked={set.detailed} busy={busy} onChange={(v) => void toggleDetailed(v)} />
        </div>
        <Part id="tags-custom" title={`Custom tags (${set.tags.length} of ${MAX_TAGS})`}>
          {set.tags.length === 0 ? <p className={hint}>No custom tags yet.</p> : (
            <ul className="m-0 flex list-none flex-col p-0">{set.tags.map((t) => {
              const u = usage(t.id);
              return (
                <li key={t.id}><button type="button" aria-label={`Edit tag ${t.name}`} onClick={() => { setNote(""); setEditing(t); }} className={`group flex min-h-[44px] w-full items-center gap-3 rounded-lg py-1.5 text-left cursor-pointer ${focus}`}>
                  <Dot tag={t} />
                  <span className="min-w-0 flex-1"><span className="block truncate text-base group-hover:underline underline-offset-4">{t.name}</span>
                    <span className="block truncate text-sm text-muted-foreground">{t.parent ? `Under ${t.parent}` : "Custom tag"}{u ? `, ${usageText(u)}` : ""}</span></span>
                </button></li>
              );
            })}</ul>
          )}
        </Part>
        <Part id="tags-builtin" title="Built-in tags" lede={<>Built-in tags can&rsquo;t be renamed or deleted.</>}>
          <ul className="m-0 flex list-none flex-col p-0">{BUILTIN_TAGS.map((t) => {
            const u = usage(t.id);
            return <li key={t.id} className="flex min-h-[44px] items-center gap-3 py-1"><Dot tag={t} /><span className="min-w-0 flex-1 truncate text-base">{t.name}</span>{u && <span className="text-sm text-muted-foreground">{usageText(u)}</span>}</li>;
          })}</ul>
        </Part>
      </div>

      <TagSheet userId={userId} set={set} tag={editing && editing !== "new" ? editing : undefined} open={editing !== null} onOpenChange={(o) => { if (!o) setEditing(null); }}
        onSaved={() => { setNote("Custom tag saved. Transaction assignments and budget links are saved."); changed(); }} onConflict={conflict}
        onDelete={() => { const t = editing; if (t && t !== "new") { setEditing(null); setDialogError(""); setDeleting(t); } }} />
      <Dialog open={deleting !== null} onOpenChange={(o) => { if (!o && !busy) setDeleting(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete {deleting?.name}?</DialogTitle>
            <DialogDescription>{deletingUsage ? deleteWarning(deletingUsage) : deleteWarning({ entries: 0, rules: 0, budgets: 0, children: 0 })}</DialogDescription></DialogHeader>
          {deletingUsage && <p className="text-sm text-muted-foreground">{usageText(deletingUsage)}{deletingUsage.children ? `, ${deletingUsage.children} child ${deletingUsage.children === 1 ? "tag" : "tags"}` : ""}</p>}
          {dialogError && <p role="alert" className="text-sm text-danger">{dialogError}</p>}
          <DialogFooter>
            <button type="button" onClick={() => setDeleting(null)} disabled={busy} className={btn}>Cancel</button>
            <button type="button" onClick={remove} disabled={busy} className={dangerCls}>{busy ? "Deleting…" : "Delete tag"}</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
