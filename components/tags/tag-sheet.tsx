"use client";
import { useEffect, useRef, useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { postTags } from "@/lib/client/tags-command";
import { buildTagUpsert, DEFAULT_COLOUR, PALETTE, parentOptions, TAG_ICONS, validateTag, type Tag, type TagSet } from "@/lib/tags/model";

const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator";
const field = `min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-sm disabled:opacity-60 ${focus}`;
const lbl = "mb-1 block text-xs text-muted-foreground";

function TagForm({ userId, set, tag, onClose, onSaved, onConflict, onDelete }: { userId: string; set: TagSet; tag?: Tag; onClose: () => void; onSaved: () => void; onConflict: () => void; onDelete: () => void }) {
  const init = useRef({ version: set.version, id: tag?.id ?? crypto.randomUUID() }).current;
  const [name, setName] = useState(tag?.name ?? "");
  const [colour, setColour] = useState(tag?.color ?? DEFAULT_COLOUR);
  const [icon, setIcon] = useState(tag?.icon ?? TAG_ICONS[0][1]);
  const [parent, setParent] = useState(tag?.parent ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const attempt = useRef<{ body: string; key: string } | null>(null);
  const changed = set.version !== init.version;
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (changed) { setError("Tags changed. Close and reopen this editor before saving."); return; }
    // Without detailed tags the parent field is hidden; keep whatever parent is saved.
    const input: Tag = { id: init.id, name, color: colour, icon, parent: set.detailed ? parent : tag?.parent ?? "" };
    const problem = validateTag(set, input);
    if (problem) return setError(problem);
    setError(""); setBusy(true);
    const body = buildTagUpsert(set, input), text = JSON.stringify(body);
    const key = attempt.current?.body === text ? attempt.current.key : crypto.randomUUID();
    attempt.current = { body: text, key };
    const res = await postTags(userId, body, key);
    setBusy(false);
    if (res.ok) { attempt.current = null; onSaved(); onClose(); return; }
    if (res.status === 400 || res.status === 401 || res.status === 409 || res.status === 413) attempt.current = null;
    if (res.status === 409) { onSaved(); onConflict(); onClose(); return; }
    setError(res.message);
  }
  return (
    <form onSubmit={save} className="flex flex-col gap-3" noValidate>
      <div><label htmlFor="tg-name" className={lbl}>Tag name</label>
        <input id="tg-name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} className={field} /></div>
      <div><label htmlFor="tg-colour" className={lbl}>Colour</label>
        <div className="flex flex-wrap items-center gap-2">
          <input id="tg-colour" type="color" value={colour} onChange={(e) => setColour(e.target.value)} className={`h-11 w-14 rounded-xl border border-border bg-background p-1 ${focus}`} />
          {PALETTE.map((c) => <button key={c} type="button" aria-label={`Choose colour ${c}`} aria-pressed={colour.toLowerCase() === c} onClick={() => setColour(c)} style={{ background: c }}
            className={`h-11 w-11 rounded-full border-2 cursor-pointer ${colour.toLowerCase() === c ? "border-foreground" : "border-border"} ${focus}`} />)}
        </div></div>
      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className={lbl}>Icon</legend>
        <div className="grid grid-cols-3 gap-1">
          {TAG_ICONS.map(([label, file]) => (
            <label key={file} className={`flex min-h-[44px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border p-1 text-xs ${icon === file ? "border-primary bg-muted" : "border-border"}`}>
              <input type="radio" name="tag-icon-choice" value={file} checked={icon === file} onChange={() => setIcon(file)} className="sr-only" />
              <img src={`/assets/${file}`} alt="" className="h-6 w-6" /><span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {set.detailed && (
        <div><label htmlFor="tg-parent" className={lbl}>Parent tag (optional)</label>
          <select id="tg-parent" value={parent} onChange={(e) => setParent(e.target.value)} className={field}>
            <option value="">No parent</option>{parentOptions(set, tag?.id ?? null).map((n) => <option key={n} value={n}>{n}</option>)}</select></div>
      )}
      {changed && <p role="alert" className="text-sm text-danger">Tags changed. Close and reopen this editor before saving.</p>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={onClose} className={`min-h-[44px] flex-1 rounded-xl border border-border text-sm cursor-pointer ${focus}`}>Cancel</button>
        <button type="submit" disabled={busy} className={`min-h-[44px] flex-1 rounded-xl bg-primary text-sm font-semibold text-primary-foreground cursor-pointer disabled:opacity-60 ${focus}`}>{busy ? "Saving…" : "Save tag"}</button>
      </div>
      {tag && <button type="button" onClick={onDelete} className={`min-h-[44px] rounded-xl text-sm font-medium text-danger cursor-pointer ${focus}`}>Delete custom tag</button>}
    </form>
  );
}

export function TagSheet({ tag, set, userId, open, onOpenChange, onSaved, onConflict, onDelete }: { tag?: Tag; set: TagSet; userId: string; open: boolean; onOpenChange: (o: boolean) => void; onSaved: () => void; onConflict: () => void; onDelete: () => void }) {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => { setDesktop(window.matchMedia("(min-width:800px)").matches); }, [open]);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side={desktop ? "right" : "bottom"}>
        <SheetHeader><SheetTitle>{tag ? `Edit tag — ${tag.name}` : "Add custom tag"}</SheetTitle><SheetDescription>Saved to your workspace</SheetDescription></SheetHeader>
        {open && <TagForm userId={userId} set={set} tag={tag} onClose={() => onOpenChange(false)} onSaved={onSaved} onConflict={onConflict} onDelete={onDelete} />}
      </SheetContent>
    </Sheet>
  );
}
