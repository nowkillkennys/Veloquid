"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { postTagRule, readTagRules, type RuleSnapshotResult } from "@/lib/client/tag-rules";
import { tagMap } from "@/lib/home/spending";
import { blankDraft, buildRuleRemove, buildRuleSave, buildStarter, draftFromRule, NEW_TAG, ruleTarget, starterTarget, validateRuleDraft, type AutoRule, type RuleDraft } from "@/lib/tags/model";
import { clearRuleDraft, peekRuleDraft } from "@/lib/tags/rule-draft";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";
import { Part, btn, field, focus, hint, lbl, primaryBtn as primary, tick } from "@/components/settings/frame";
import { BackLink, Failed, Loading, h1Cls, pageCls } from "@/components/tidy/section";
import { checkCls, dangerCls } from "@/components/tidy/link";

type Snapshot = Extract<RuleSnapshotResult, { ok: true }>["snapshot"];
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
  const back = <BackLink label="Tags" onClick={() => onNavigate("#tags")} />;
  if (state === "error") return <Failed message={error} retry={reload} />;
  if (!snap) return loadError ? <div className={pageCls}>{back}<Failed message={loadError} retry={() => void load(draft.merchant.trim())} /></div> : <Loading label="Loading your tagging rules" />;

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
    <div className={pageCls}>
      {back}
      <h1 className={`${h1Cls} mb-2`}>Automatic merchant tagging</h1>
      <p className={hint}>Rules tag matching new imports. Existing custom tags and manually assigned Uncategorised entries are preserved. Amounts, balances, notes and report exclusions stay unchanged. Rules never send data to AI.</p>
      <p role={failure ? "alert" : "status"} className={`mt-2 mb-6 min-h-5 text-sm ${failure ? "text-danger" : "text-muted-foreground"}`}>{failure || message || (busy ? "Working…" : "")}</p>

      <div className="flex flex-col gap-10">
        <Part id="rule-form" title={editing ? `Edit rule for ${editing.merchant}` : "New rule"}>
          <form onSubmit={save} noValidate className="flex max-w-lg flex-col gap-4">
            <div><label className={lbl} htmlFor="rl-merchant">Merchant description</label>
              <input id="rl-merchant" value={draft.merchant} maxLength={80} disabled={busy} onChange={(e) => set("merchant", e.target.value)} className={field} />
              <p role="status" className={`${hint} mt-1`}>{previewing ? "Checking matches…" : previewed === draft.merchant.trim() && previewed.length >= 2 ? `${entries(s.matched)} matching uncategorised for “${s.merchant}”.` : "Enter at least 2 characters to preview matches."}</p></div>
            <div><label className={lbl} htmlFor="rl-tag">Tag</label>
              <select id="rl-tag" value={draft.tag} disabled={busy} onChange={(e) => set("tag", e.target.value)} className={field}>
                <option value={NEW_TAG}>Create / use named tag</option>
                {choosable.map((t) => <option key={t.id} value={t.id}>{t.id === "uncategorised" ? "Uncategorised (rename only)" : t.name}</option>)}</select></div>
            {draft.tag === NEW_TAG && <div><label className={lbl} htmlFor="rl-tagname">Tag name</label>
              <input id="rl-tagname" value={draft.tagName} maxLength={40} disabled={busy} onChange={(e) => set("tagName", e.target.value)} className={field} /></div>}
            <div><label className={lbl} htmlFor="rl-display">Show as (optional)</label>
              <input id="rl-display" value={draft.displayName} maxLength={80} placeholder="e.g. Landlord" disabled={busy} onChange={(e) => set("displayName", e.target.value)} className={field} /></div>
            <div>
              <label className={checkCls}><input type="checkbox" checked={draft.excludeFromReports} disabled={busy} onChange={(e) => set("excludeFromReports", e.target.checked)} className={`${tick} mt-0.5`} />Not spending, a savings or investment transfer (exclude from reports)</label>
              <label className={checkCls}><input type="checkbox" checked={draft.applyExisting} disabled={busy} onChange={(e) => set("applyExisting", e.target.checked)} className={`${tick} mt-0.5`} />Also apply to existing matching entries</label>
            </div>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
              <button type="submit" disabled={busy} className={primary}>{editing ? "Update rule" : draft.applyExisting ? "Save rule and apply" : "Save rule"}</button>
              <button type="button" disabled={busy || previewing} onClick={() => void load(draft.merchant.trim())} className={btn}>Preview matches</button>
              {editing && <button type="button" disabled={busy} onClick={cancelEdit} className={btn}>Cancel edit</button>}
            </div>
          </form>
        </Part>

        <Part id="rule-saved" title={`Saved rules (${s.rules.length})`}>
          {s.rules.length === 0 ? <p className={hint}>No rules saved yet.</p> : (
            <ul className="m-0 flex list-none flex-col gap-1 p-0">{s.rules.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 py-1">
                <span className="min-w-0 flex-1"><span className="block text-base">{r.merchant}{r.displayName ? ` shown as “${r.displayName}”` : ""}</span>
                  <span className="block text-sm text-muted-foreground">Tags as {ruleTarget(r, tags)}{r.excludeFromReports ? ", not spending" : ""}{r.enabled ? "" : ", off"}</span></span>
                <span className="flex gap-5">
                  <button type="button" disabled={busy} aria-label={`Edit rule for ${r.merchant}`} onClick={() => edit(r)} className={btn}>Edit</button>
                  <button type="button" disabled={busy} aria-label={`Remove rule for ${r.merchant}`} onClick={() => { setFailure(""); setRemoving(r); }} className={btn}>Remove</button>
                </span></li>))}</ul>
          )}
        </Part>

        {starter.length > 0 && (
          <Part id="rule-starter" title={`Starter UK merchant rules (${starter.length})`} lede="Common supermarkets, transport, takeaways, utilities and shops. Your own rules always stay; merchants you already have rules for are skipped.">
            <details className="flex flex-col gap-2">
              <summary className={`min-h-[44px] cursor-pointer py-2.5 text-base text-muted-foreground hover:text-foreground ${focus}`}>Show the starter rules</summary>
              <ul className="my-2 max-h-56 list-none overflow-y-auto p-0 text-base">{starter.map((r) => <li key={r.merchant} className="flex justify-between gap-4 py-0.5"><span className="min-w-0 truncate">{r.merchant}</span><span className="text-muted-foreground">{starterTarget(r.tag, tags)}</span></li>)}</ul>
              <label className={checkCls}><input type="checkbox" checked={starterExisting} onChange={(e) => setStarterExisting(e.target.checked)} className={`${tick} mt-0.5`} />Also tag existing matching uncategorised entries</label>
              <button type="button" disabled={busy} onClick={() => void run(buildStarter(s, starterExisting), (r) => `Starter rules added (${r.addedRules ?? 0}). Matching new imports are tagged automatically.`)} className={primary}>Add {starter.length} starter rules</button>
            </details>
          </Part>
        )}
      </div>

      <Dialog open={removing !== null} onOpenChange={(o) => { if (!o && !busy) setRemoving(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Remove the rule for {removing?.merchant}?</DialogTitle><DialogDescription>Future imports will no longer be tagged by this rule. Tags already given to existing transactions are kept.</DialogDescription></DialogHeader>
          <DialogFooter>
            <button type="button" onClick={() => setRemoving(null)} disabled={busy} className={btn}>Cancel</button>
            <button type="button" disabled={busy} onClick={() => { const r = removing; if (!r) return; setRemoving(null); void run(buildRuleRemove(s, r.id), () => "Rule removed. Existing transaction tags were retained.", editing?.id === r.id); }} className={dangerCls}>Remove rule</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
