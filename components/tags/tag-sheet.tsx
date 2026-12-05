"use client";
import { useEffect, useRef, useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { postTags } from "@/lib/client/tags-command";
import { buildTagUpsert, DEFAULT_COLOUR, PALETTE, parentOptions, TAG_ICONS, validateTag, type Tag, type TagSet } from "@/lib/tags/model";
import { field, focus, lbl } from "@/components/settings/frame";
import { quietCls, solidCls } from "@/components/tidy/link";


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
    <form onSubmit={save} className="flex flex-col gap-5" noValidate>
      <div><label htmlFor="tg-name" className={lbl}>Tag name</label>
        <input id="tg-name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} className={field} /></div>
      <div><label htmlFor="tg-colour" className={lbl}>Colour</label>
        <div className="flex flex-wrap items-center gap-2">
          <input id="tg-colour" type="color" value={colour} onChange={(e) => setColour(e.target.value)} className={`h-11 w-14 cursor-pointer rounded-lg bg-transparent p-1 ${focus}`} />
          {PALETTE.map((c) => <button key={c} type="button" aria-label={`Choose colour ${c}`} aria-pressed={colour.toLowerCase() === c} onClick={() => setColour(c)} style={{ background: c }}
            className={`h-10 w-10 rounded-full cursor-pointer ${colour.toLowerCase() === c ? "ring-2 ring-foreground ring-offset-2 ring-offset-card" : ""} ${focus}`} />)}
        </div></div>
      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className={lbl}>Icon</legend>
        <div className="grid grid-cols-3 gap-1">
          {TAG_ICONS.map(([label, file]) => (
            <label key={file} className={`flex min-h-[44px] cursor-pointer flex-col items-center justify-center gap-1 rounded-lg p-1 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-indicator ${icon === file ? "text-foreground underline decoration-accent decoration-2 underline-offset-4" : "text-muted-foreground"}`}>
              <input type="radio" name="tag-icon-choice" value={file} checked={icon === file} onChange={() => setIcon(file)} className="sr-only" />
              <img src={`/assets/${file}`} alt="" className={`h-6 w-6 ${icon === file ? "" : "opacity-70"}`} /><span>{label}</span>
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
      <div className="mt-1 flex items-center justify-end gap-6">
        <button type="button" onClick={onClose} className={`${quietCls} text-base ${focus}`}>Cancel</button>
        <button type="submit" disabled={busy} className={`${solidCls} ${focus}`}>{busy ? "Saving…" : "Save tag"}</button>
      </div>
      {tag && <button type="button" onClick={onDelete} className={`inline-flex min-h-[44px] items-center self-start rounded text-base text-danger cursor-pointer underline-offset-4 hover:underline ${focus}`}>Delete custom tag</button>}
    </form>
  );
}

export function TagSheet({ tag, set, userId, open, onOpenChange, onSaved, onConflict, onDelete }: { tag?: Tag; set: TagSet; userId: string; open: boolean; onOpenChange: (o: boolean) => void; onSaved: () => void; onConflict: () => void; onDelete: () => void }) {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => { setDesktop(window.matchMedia("(min-width:800px)").matches); }, [open]);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side={desktop ? "right" : "bottom"}>
        <SheetHeader><SheetTitle>{tag ? `Edit ${tag.name}` : "Add custom tag"}</SheetTitle><SheetDescription>Saved to your workspace</SheetDescription></SheetHeader>
        {open && <TagForm userId={userId} set={set} tag={tag} onClose={() => onOpenChange(false)} onSaved={onSaved} onConflict={onConflict} onDelete={onDelete} />}
      </SheetContent>
    </Sheet>
  );
}
