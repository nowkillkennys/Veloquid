"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { Card, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { postTagRule, readTagRules, type RuleSnapshotResult } from "@/lib/client/tag-rules";
import { tagMap } from "@/lib/home/spending";
import { blankDraft, buildRuleRemove, buildRuleSave, buildStarter, draftFromRule, NEW_TAG, ruleTarget, starterTarget, validateRuleDraft, type AutoRule, type RuleDraft } from "@/lib/tags/model";
import { clearRuleDraft, peekRuleDraft } from "@/lib/tags/rule-draft";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";

type Snapshot = Extract<RuleSnapshotResult, { ok: true }>["snapshot"];
const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator";
const btn = `inline-flex min-h-[44px] items-center justify-center rounded-xl border border-border px-4 text-sm font-medium cursor-pointer hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50 ${focus}`;
const primary = `inline-flex min-h-[44px] items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${focus}`;
const field = `mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-sm disabled:opacity-60 ${focus}`;
const entries = (n: number) => `${n} ${n === 1 ? "entry" : "entries"}`;

export function RulesScreen({ userId, data, state, error, reload, onNavigate }: { userId: string; data?: WorkspaceData; stale?: boolean; state: "loading" | "ready" | "error"; error?: string; reload: () => void; onNavigate: (hash: string) => void }) {
  const [draft, setDraft] = useState<RuleDraft>(() => peekRuleDraft() ?? blankDraft());
  useEffect(() => { clearRuleDraft(); }, []);
  const [editing, setEditing] = useState<AutoRule | null>(null);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [loadError, setLoadError] = useState("");
  const [previewing, setPreviewing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState("");
  const [removing, setRemoving] = useState<AutoRule | null>(null);
  const [starterExisting, setStarterExisting] = useState(false);
  const keys = useRef<{ body: string; key: string } | null>(null);
  const seq = useRef(0);
  const tags = useMemo(() => tagMap(snap?.tags ?? data?.customTags ?? []), [snap, data]);

  // Fresh versions, rules and the match preview for the merchant being edited.
  const load = useCallback(async (merchant: string, background = false) => {
    const mine = ++seq.current;
    setPreviewing(true);
    const res = await readTagRules(userId, merchant, background);
    if (mine !== seq.current) return; // a newer read is on its way
    setPreviewing(false);
    if (res.ok) { setSnap(res.snapshot); setLoadError(""); } else setLoadError(res.message);
  }, [userId]);
  useEffect(() => {
    const merchant = draft.merchant.trim();
    if (merchant.length < 2 && snap) return;
    const t = setTimeout(() => { void load(merchant.length >= 2 ? merchant : ""); }, snap ? 450 : 0);
    return () => clearTimeout(t);
  }, [draft.merchant, load]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = <K extends keyof RuleDraft>(k: K, v: RuleDraft[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const back = <button type="button" onClick={() => onNavigate("#tags")} className={`inline-flex min-h-[44px] items-center gap-1 self-start rounded-xl px-1 text-sm font-semibold text-primary cursor-pointer ${focus}`}><ChevronLeft className="h-4 w-4" aria-hidden />Tags</button>;
  if (state === "error") return (
    <div className="p-6 text-center"><p role="alert" className="mb-3 text-sm">{error}</p>
      <button onClick={reload} className={`min-h-[44px] rounded-xl border border-border px-4 py-2 text-sm cursor-pointer ${focus}`}>Try again</button></div>
  );
  if (!snap) return loadError ? (
    <div className="mx-auto flex max-w-3xl flex-col gap-3 p-4">{back}<div className="p-6 text-center"><p role="alert" className="mb-3 text-sm">{loadError}</p>
      <button onClick={() => void load(draft.merchant.trim())} className={`min-h-[44px] rounded-xl border border-border px-4 py-2 text-sm cursor-pointer ${focus}`}>Try again</button></div></div>
  ) : <div role="status" aria-label="Loading your tagging rules" aria-busy="true" className="space-y-3 p-4">{[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-3xl bg-muted motion-reduce:animate-none" />)}</div>;

  const s = snap;
  const previewed = s.merchant.trim();
  const choosable = [...tags.values()];
  // Run a rules command; one idempotency key per attempt. Any outcome reloads the latest versions and rules.
  async function run(body: object, success: (r: { taggedCount?: number; addedRules?: number }) => string, reset = false) {
    if (busy) return;
    setBusy(true); setMessage(""); setFailure("");
    const res = await postTagRule(userId, body, keys);
    setBusy(false);
    if (res.ok) { setMessage(success(res.result)); if (reset) { setEditing(null); setDraft(blankDraft()); } reload(); await load(reset ? "" : draft.merchant.trim(), true); return; }
    setFailure(res.message);
    if (res.status === 409 || res.status === 404) { reload(); await load(draft.merchant.trim(), true); }
  }
  function save(e: React.FormEvent) {
    e.preventDefault();
    const problem = validateRuleDraft(draft, previewed);
    if (problem) { setFailure(problem); return; }
    void run(buildRuleSave(s, draft, editing), (r) => `Rule saved. ${draft.applyExisting ? `${entries(r.taggedCount ?? 0)} tagged now. ` : ""}Matching new imports are tagged automatically.`, true);
  }
  const edit = (rule: AutoRule) => { setEditing(rule); setDraft(draftFromRule(rule)); setMessage(""); setFailure(""); void load(rule.merchant); };
  const cancelEdit = () => { setEditing(null); setDraft(blankDraft()); setFailure(""); };
  const starter = s.starter;
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3 p-4">
      {back}
      <h1 className="text-lg font-semibold">Automatic merchant tagging</h1>
      <p className="text-sm text-muted-foreground">Rules tag matching new imports. Existing custom tags and manually assigned Uncategorised entries are preserved. Amounts, balances, notes and report exclusions stay unchanged. Rules never send data to AI.</p>
      <p role={failure ? "alert" : "status"} className={`min-h-5 text-sm ${failure ? "text-danger" : ""}`}>{failure || message || (busy ? "Working…" : "")}</p>

      {starter.length > 0 && (
        <Card aria-label="Starter rules"><CardTitle>Starter UK merchant rules ({starter.length})</CardTitle>
          <details>
            <summary className={`min-h-[44px] cursor-pointer py-3 text-sm font-medium ${focus}`}>Show the starter rules</summary>
            <p className="text-sm text-muted-foreground">Common supermarkets, transport, takeaways, utilities and shops. Your own rules always stay; merchants you already have rules for are skipped.</p>
            <ul className="my-2 max-h-56 list-none overflow-y-auto p-0 text-sm">{starter.map((r) => <li key={r.merchant} className="py-0.5">{r.merchant} → {starterTarget(r.tag, tags)}</li>)}</ul>
            <label className="flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" checked={starterExisting} onChange={(e) => setStarterExisting(e.target.checked)} className="h-5 w-5" />Also tag existing matching uncategorised entries</label>
            <button type="button" disabled={busy} onClick={() => void run(buildStarter(s, starterExisting), (r) => `Starter rules added (${r.addedRules ?? 0}). Matching new imports are tagged automatically.`)} className={primary}>Add {starter.length} starter rules</button>
          </details>
        </Card>
      )}

      <Card aria-label={editing ? "Edit rule" : "New rule"}><CardTitle>{editing ? `Edit rule — ${editing.merchant}` : "New rule"}</CardTitle>
        <form onSubmit={save} noValidate className="flex flex-col gap-3">
          <label className="text-xs text-muted-foreground" htmlFor="rl-merchant">Merchant description
            <input id="rl-merchant" value={draft.merchant} maxLength={80} disabled={busy} onChange={(e) => set("merchant", e.target.value)} className={field} /></label>
          <p role="status" className="text-sm">{previewing ? "Checking matches…" : previewed === draft.merchant.trim() && previewed.length >= 2 ? `${entries(s.matched)} matching uncategorised for “${s.merchant}”.` : "Enter at least 2 characters to preview matches."}</p>
          <label className="text-xs text-muted-foreground" htmlFor="rl-tag">Tag
            <select id="rl-tag" value={draft.tag} disabled={busy} onChange={(e) => set("tag", e.target.value)} className={field}>
              <option value={NEW_TAG}>Create / use named tag</option>
              {choosable.map((t) => <option key={t.id} value={t.id}>{t.id === "uncategorised" ? "Uncategorised (rename only)" : t.name}</option>)}</select></label>
          {draft.tag === NEW_TAG && <label className="text-xs text-muted-foreground" htmlFor="rl-tagname">Tag name
            <input id="rl-tagname" value={draft.tagName} maxLength={40} disabled={busy} onChange={(e) => set("tagName", e.target.value)} className={field} /></label>}
          <label className="text-xs text-muted-foreground" htmlFor="rl-display">Show as (optional)
            <input id="rl-display" value={draft.displayName} maxLength={80} placeholder="e.g. Landlord" disabled={busy} onChange={(e) => set("displayName", e.target.value)} className={field} /></label>
          <label className="flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" checked={draft.excludeFromReports} disabled={busy} onChange={(e) => set("excludeFromReports", e.target.checked)} className="h-5 w-5 shrink-0" />Not spending — savings or investment transfer (exclude from reports)</label>
          <label className="flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" checked={draft.applyExisting} disabled={busy} onChange={(e) => set("applyExisting", e.target.checked)} className="h-5 w-5 shrink-0" />Also apply to existing matching entries</label>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy || previewing} onClick={() => void load(draft.merchant.trim())} className={btn}>Preview matches</button>
            <button type="submit" disabled={busy} className={primary}>{editing ? "Update rule" : draft.applyExisting ? "Save rule and apply" : "Save rule"}</button>
            {editing && <button type="button" disabled={busy} onClick={cancelEdit} className={btn}>Cancel edit</button>}
          </div>
        </form>
      </Card>

      <Card aria-label="Saved rules"><CardTitle>Saved rules ({s.rules.length})</CardTitle>
        {s.rules.length === 0 ? <p className="text-sm text-muted-foreground">No rules saved yet.</p> : (
          <ul className="m-0 flex list-none flex-col p-0">{s.rules.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-2 last:border-0">
              <span className="min-w-0 flex-1 text-sm">{r.merchant}{r.displayName ? ` shown as “${r.displayName}”` : ""}{r.excludeFromReports ? " · not spending" : ""}{r.enabled ? "" : " · off"} → {ruleTarget(r, tags)}</span>
              <span className="flex gap-2">
                <button type="button" disabled={busy} aria-label={`Edit rule for ${r.merchant}`} onClick={() => edit(r)} className={btn}>Edit</button>
                <button type="button" disabled={busy} aria-label={`Remove rule for ${r.merchant}`} onClick={() => { setFailure(""); setRemoving(r); }} className={btn}>Remove</button>
              </span></li>))}</ul>
        )}
      </Card>

      <Dialog open={removing !== null} onOpenChange={(o) => { if (!o && !busy) setRemoving(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Remove the rule for {removing?.merchant}?</DialogTitle><DialogDescription>Future imports will no longer be tagged by this rule. Tags already given to existing transactions are kept.</DialogDescription></DialogHeader>
          <DialogFooter>
            <button type="button" onClick={() => setRemoving(null)} disabled={busy} className={btn}>Cancel</button>
            <button type="button" disabled={busy} onClick={() => { const r = removing; if (!r) return; setRemoving(null); void run(buildRuleRemove(s, r.id), () => "Rule removed. Existing transaction tags were retained.", editing?.id === r.id); }} className={`${btn} border-transparent bg-danger text-danger-foreground hover:bg-danger`}>Remove rule</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
