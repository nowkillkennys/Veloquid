"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, FileText } from "lucide-react";
import { Card, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { buildAccountsCreate, postAccountCommand } from "@/lib/client/account-update";
import { ADD_TYPES, buildCatalogue, defaultNameFor, defaultTypeFor, groupCatalogue, institutionNameProblem, isDebtType, isLive, KIND_LABELS, KIND_ORDER, kindForType, search, type Institution, type InstitutionKind } from "@/lib/accounts/catalogue";
import { updatePrefs, type Attempt } from "@/lib/client/preferences";
import { relativeTime } from "@/lib/home/money";
import { institutionLogo } from "@/lib/ui/institution-logos";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";
import { field, focus, lbl } from "@/components/settings/frame";
import { readEnduteStatus } from "@/lib/client/endute";
import { isLiveViaEndute, type EnduteStatus } from "@/lib/endute/model";

const row = `flex min-h-[44px] w-full items-center gap-3 rounded-xl px-2 py-2 text-left cursor-pointer hover:bg-muted ${focus}`;
const MONEY = /^\d{1,9}(\.\d{1,2})?$/;
const SIGNED = /^-?\d{1,9}(\.\d{1,2})?$/, UNSIGNED = /^\d{1,9}(\.\d{1,2})?$/;

let manualPreset: "monzo" | null = null;
/** "Add Monzo manually": opens Add account with Monzo as the institution and Current account as the type. */
export function presetMonzoManual() { manualPreset = "monzo"; }

export function AddAccountScreen({ userId, data, state, error, reload, onNavigate, onCreated }: { userId: string; data?: WorkspaceData; state: "loading" | "ready" | "error"; error?: string; reload: () => void; onNavigate: (hash: string) => void; onCreated: (id: string | null) => void }) {
  const catalogue = useMemo(() => buildCatalogue(data?.institutions ?? []), [data?.institutions]);
  const [query, setQuery] = useState("");
  const monzoPreset = useRef(manualPreset === "monzo");
  manualPreset = null;
  const [name, setName] = useState(monzoPreset.current ? "Monzo current account" : "");
  const [type, setType] = useState("Current account");
  const [balance, setBalance] = useState("0");
  const [bank, setBank] = useState(monzoPreset.current ? "Monzo" : "");
  const [limit, setLimit] = useState("");
  const [payment, setPayment] = useState("");
  const [due, setDue] = useState("");
  const [included, setIncluded] = useState(true);
  const [browse, setBrowse] = useState(false);
  const [kindFilter, setKindFilter] = useState<InstitutionKind | "all">("all");
  const [instForm, setInstForm] = useState<{ key: string | null } | null>(null);
  const [instName, setInstName] = useState("");
  const [instKind, setInstKind] = useState<InstitutionKind>("bank");
  const [instError, setInstError] = useState("");
  const [instBusy, setInstBusy] = useState(false);
  const [instNote, setInstNote] = useState("");
  const [removingInst, setRemovingInst] = useState<Institution | null>(null);
  const instAttempt = useRef<Attempt["current"]>(null);
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const attemptKey = useRef<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const results = useMemo(() => search(catalogue, query), [catalogue, query]);
  const groups = useMemo(() => groupCatalogue(catalogue, query, kindFilter), [catalogue, query, kindFilter]);
  const debt = isDebtType(type);
  const kindNow = kindForType(type);
  const canLimit = kindNow === "current" || kindNow === "credit_card" || kindNow === "catalogue" || kindNow === "loan";
  const touch = <T,>(f: (v: T) => void) => (v: T) => { attemptKey.current = null; f(v); };

  // "Live via Endute" only for institutions actually present in /v1/connections (never from marketing coverage).
  const [endute, setEndute] = useState<EnduteStatus | null>(null);
  useEffect(() => { let live = true; void readEnduteStatus(userId, true).then((s) => { if (live) setEndute(s); }).catch(() => {}); return () => { live = false; }; }, [userId]);
  const viaEndute = (i: Institution) => !isLive(i) && isLiveViaEndute(endute, i.name);
  const monzoConn = data?.monzo?.connections.find((c) => c.phase === "connected");
  const monzoLabel = monzoConn ? "Live · connected ✓" : "Live";
  const pick = (i: Institution) => {
    if (isLive(i)) { onNavigate("#monzodirect"); return; }
    if (viaEndute(i)) { onNavigate("#endute"); return; }
    attemptKey.current = null;
    setBank(i.name); setQuery(""); setType(defaultTypeFor(i));
    if (!name.trim()) setName(defaultNameFor(i));
    formRef.current?.scrollIntoView({ block: "center" });
    nameRef.current?.focus();
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const n = name.trim(), b = balance.trim(), typed = bank.trim();
    if (!n || n.length > 80) return setFormError("Enter an account name of 1–80 characters");
    if (typed.length > 80) return setFormError("Bank or provider must be at most 80 characters");
    const kind = kindForType(type);
    if (!kind) return setFormError("Choose an account type");
    const signedOk = kind === "current" || debt;
    if (!(signedOk ? SIGNED : UNSIGNED).test(b)) return setFormError(signedOk ? "Enter the balance in pounds, like 120.50" : "Enter the balance in pounds, like 120.50 (this account type can't be negative)");
    for (const [v, l] of [[canLimit ? limit : "", kind === "current" ? "overdraft" : "credit limit"], [debt ? payment : "", "minimum payment"]] as const)
      if (v.trim() && !MONEY.test(v.trim())) return setFormError(`Enter the ${l} in pounds, like 500.00`);
    const provider = catalogue.find((c) => c.name.toLowerCase() === typed.toLowerCase())?.name ?? typed;
    setFormError(""); setBusy(true);
    const key = attemptKey.current ?? crypto.randomUUID();
    attemptKey.current = key;
    const res = await postAccountCommand(userId, buildAccountsCreate({ name: n, provider, displayType: type, kind, balance: b, included, ...(canLimit ? { limit } : {}), ...(debt ? { payment, due } : {}) }), key);
    if (res.ok) { attemptKey.current = null; onCreated(res.ids[0] ?? null); return; } // stay busy until the details screen opens
    setBusy(false);
    if (res.status === 400 || res.status === 401 || res.status === 409) attemptKey.current = null; // keep the key for network errors and 5xx
    setFormError(res.message);
  }

  function openInst(i: Institution | null) { setInstForm({ key: i?.key ?? null }); setInstName(i?.name ?? ""); setInstKind(i?.kind ?? "bank"); setInstError(""); instAttempt.current = null; }
  async function saveInst(e: React.FormEvent) {
    e.preventDefault();
    if (instBusy || !instForm) return;
    const problem = institutionNameProblem(catalogue, instName, instForm.key ?? undefined);
    if (problem) return setInstError(problem);
    setInstError(""); setInstBusy(true);
    const id = instForm.key ?? crypto.randomUUID(), row = { id, name: instName.trim(), kind: instKind };
    const attempt: Attempt = { current: instAttempt.current };
    const res = await updatePrefs(userId, (cur) => { const list = Array.isArray(cur.institutions) ? (cur.institutions as { id: string; name: string; kind: string }[]) : []; return { institutions: list.some((x) => x.id === id) ? list.map((x) => (x.id === id ? row : x)) : [...list, row] }; }, attempt, { serverErrors: true });
    instAttempt.current = attempt.current;
    setInstBusy(false);
    if (!res.ok) return setInstError(res.message);
    setInstForm(null); setInstNote(`Saved ${row.name}. It now appears in the institution list.`); reload();
  }
  async function removeInst() {
    if (instBusy || !removingInst) return;
    const i = removingInst;
    setInstBusy(true); setInstError("");
    const res = await updatePrefs(userId, (cur) => ({ institutions: (Array.isArray(cur.institutions) ? (cur.institutions as { id: string }[]) : []).filter((x) => x.id !== i.key) }), undefined, { serverErrors: true });
    setInstBusy(false);
    setRemovingInst(null);
    if (!res.ok) return setInstError(res.message);
    if (instForm?.key === i.key) setInstForm(null);
    setInstNote(`Removed ${i.name} from the list. Saved accounts were kept.`); reload();
  }

  if (state === "error") return (
    <div className="p-6 text-center"><p role="alert" className="mb-3 text-sm">{error}</p>
      <button onClick={reload} className={`min-h-[44px] rounded-xl border border-border px-4 py-2 text-sm cursor-pointer ${focus}`}>Try again</button></div>
  );

  const logo = (i: Institution) => institutionLogo(i.key) ?? institutionLogo(i.name) ?? "/assets/account-balance.svg";
  const sync = monzoConn?.sync;
  const link = `flex min-h-[44px] w-full items-center gap-3 rounded-2xl border border-border bg-card px-3 py-2 text-left cursor-pointer hover:bg-muted ${focus}`;
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3 p-4 xl:grid xl:grid-cols-2 xl:items-start">
      <div className="xl:col-span-2">
        <button type="button" onClick={() => onNavigate("#accounts")} className={`inline-flex min-h-[44px] items-center rounded-xl px-1 text-sm font-semibold text-primary cursor-pointer ${focus}`}>‹ Accounts</button>
        <h1 className="text-lg font-semibold">Add an account</h1>
        <p className="text-xs text-muted-foreground">This is not a request for your bank login. Veloquid never asks for bank passwords.</p>
      </div>
      <Card aria-label="Find your bank">
        <CardTitle>Find your bank</CardTitle>
        <label htmlFor="aa-search" className={lbl}>Find your bank</label>
        <input id="aa-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. Monzo, Barclays, Aqua" autoComplete="off" className={field} />
        <ul className="mt-2" aria-label="Matching institutions">
          {results.map((i) => (
            <li key={i.key}><button type="button" onClick={() => pick(i)} className={row}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={logo(i)} alt="" width={32} height={32} className="h-8 w-8 shrink-0 rounded-lg object-contain" />
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{i.name}</span>
                <span className={"block text-xs " + (isLive(i) || viaEndute(i) ? "font-semibold text-primary" : "text-muted-foreground")}>{isLive(i) ? monzoLabel : viaEndute(i) ? "Live via Endute" : "Statement or manual"}</span></span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            </button></li>
          ))}
        </ul>
        {results.length === 0 && <p className="mt-2 text-sm text-muted-foreground">No match. You can still add it manually with any name.</p>}
        {!query.trim() && <p className="mt-1 text-xs text-muted-foreground">Showing a few. Type to search all.</p>}
      </Card>
      <div className="flex flex-col gap-3">
        {monzoConn ? (
          <button type="button" onClick={() => onNavigate("#monzodirect")} className={link}>
            <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">Monzo</span>
              <span className="block text-xs text-muted-foreground">Connected ✓ · {sync ? `synced ${sync.lastSuccessAt ? relativeTime(sync.lastSuccessAt, new Date()) : "not yet"}${sync.enabled ? " · auto-sync on" : ""}` : "import not finished"}</span></span>
            <span className="text-sm font-semibold text-primary">Manage ›</span></button>
        ) : data?.monzo?.ready === false ? (
          <div className="rounded-2xl border border-border bg-card px-3 py-2"><p className="text-sm font-semibold">Monzo</p><p className="text-xs text-muted-foreground">Private Monzo setup is not configured on this server.</p></div>
        ) : (
          <button type="button" onClick={() => onNavigate("#monzodirect")} className={link}>
            <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">Connect Monzo</span>
              <span className="block text-xs text-muted-foreground">Read-only. You approve it in the Monzo app.</span></span>
            <span className="text-sm font-semibold text-primary">Connect ›</span></button>
        )}
        <button type="button" onClick={() => onNavigate("#statementplaceholder")} className={link}>
          <FileText className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">Import a statement (PDF)</span>
            <span className="block text-xs text-muted-foreground">Read locally, then you review everything before it is saved.</span></span>
          <span className="text-sm font-semibold text-primary">Choose file ›</span></button>
      </div>
      <Card aria-label="Add manually" className="xl:col-span-2">
        <CardTitle>Add manually</CardTitle>
        <form ref={formRef} onSubmit={save} noValidate className="flex flex-col gap-3">
          <div><label htmlFor="aa-name" className={lbl}>Account name</label>
            <input id="aa-name" ref={nameRef} value={name} maxLength={80} required aria-required placeholder="e.g. Aqua credit card" onChange={(e) => touch(setName)(e.target.value)} className={field} /></div>
          <div><label htmlFor="aa-type" className={lbl}>Type</label>
            <select id="aa-type" value={type} onChange={(e) => touch(setType)(e.target.value)} className={field}>{ADD_TYPES.map((t) => <option key={t.display} value={t.display}>{t.display}</option>)}</select></div>
          <div><label htmlFor="aa-balance" className={lbl}>{debt ? "Amount owed (£)" : "Balance (£)"}</label>
            <input id="aa-balance" type="text" inputMode="decimal" required aria-required aria-describedby="aa-balance-hint" value={balance} onChange={(e) => touch(setBalance)(e.target.value)} className={field} />
            <p id="aa-balance-hint" className="mt-1 text-xs text-muted-foreground">{debt ? "For cards and loans, enter the amount owed (negative if in credit)." : "Enter the balance in pounds."}</p></div>
          <div><label htmlFor="aa-bank" className={lbl}>Bank or provider (optional)</label>
            <input id="aa-bank" list="aa-bank-list" value={bank} maxLength={80} placeholder="Search, e.g. Barclays" onChange={(e) => touch(setBank)(e.target.value)} className={field} />
            <datalist id="aa-bank-list">{catalogue.map((c) => <option key={c.key} value={c.name} />)}</datalist></div>
          {canLimit && <div><label htmlFor="aa-limit" className={lbl}>{kindNow === "current" ? "Overdraft (£), optional" : "Credit limit (£), optional"}</label>
            <input id="aa-limit" type="text" inputMode="decimal" value={limit} onChange={(e) => touch(setLimit)(e.target.value)} className={field} /></div>}
          {debt && <div className="grid grid-cols-2 gap-2">
            <div><label htmlFor="aa-payment" className={lbl}>Minimum payment (£), optional</label>
              <input id="aa-payment" type="text" inputMode="decimal" value={payment} onChange={(e) => touch(setPayment)(e.target.value)} className={field} /></div>
            <div><label htmlFor="aa-due" className={lbl}>Payment due, optional</label>
              <input id="aa-due" type="date" value={due} onChange={(e) => touch(setDue)(e.target.value)} className={field} /></div></div>}
          <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm"><input type="checkbox" checked={included} onChange={(e) => touch(setIncluded)(e.target.checked)} className="h-5 w-5" />Include in totals</label>
          {formError && <p role="alert" className="text-sm text-danger">{formError}</p>}
          <button type="submit" disabled={busy} className={`min-h-[44px] rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground cursor-pointer disabled:opacity-60 ${focus}`}>{busy ? "Saving…" : "Save account"}</button>
        </form>
      </Card>
      <Card aria-label="All institutions" className="xl:col-span-2">
        <div className="flex items-center justify-between gap-2">
          <CardTitle>All institutions</CardTitle>
          <button type="button" aria-expanded={browse} aria-controls="aa-all" onClick={() => setBrowse(!browse)} className={`min-h-[44px] rounded-xl px-2 text-sm font-semibold text-primary cursor-pointer ${focus}`}>{browse ? "Hide list" : "Browse all institutions"}</button>
        </div>
        <p className="text-xs text-muted-foreground">Live feeds for other banks are not available yet: an Open Banking provider still needs choosing and approving. Choosing an institution fills in the form above.</p>
        {browse && (
          <div id="aa-all" className="mt-2 flex flex-col gap-2">
            <div className="grid gap-2 sm:grid-cols-2">
              <div><label htmlFor="aa-filter-q" className={lbl}>Search institutions</label>
                <input id="aa-filter-q" type="search" value={query} onChange={(e) => setQuery(e.target.value)} className={field} /></div>
              <div><label htmlFor="aa-filter-kind" className={lbl}>Institution type</label>
                <select id="aa-filter-kind" value={kindFilter} onChange={(e) => setKindFilter(e.target.value as InstitutionKind | "all")} className={field}><option value="all">All institutions</option>{KIND_ORDER.map((k) => <option key={k} value={k}>{KIND_LABELS[k]}</option>)}</select></div>
            </div>
            {groups.length === 0 && <p className="text-sm text-muted-foreground">No matching institutions. Add one below.</p>}
            {groups.map((g) => (
              <section key={g.kind} aria-label={g.label}>
                <h3 className="text-xs font-semibold text-muted-foreground">{g.label}</h3>
                <ul>{g.items.map((i) => (
                  <li key={i.key} className="flex items-center">
                    <button type="button" onClick={() => pick(i)} className={row}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={logo(i)} alt="" width={32} height={32} className="h-8 w-8 shrink-0 rounded-lg object-contain" />
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">{i.name}{i.custom ? " (custom)" : ""}</span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                    </button>
                    {i.custom && <>
                      <button type="button" aria-label={`Edit ${i.name}`} onClick={() => openInst(i)} className={`min-h-[44px] rounded-xl px-2 text-xs font-semibold text-primary cursor-pointer ${focus}`}>Edit</button>
                      <button type="button" aria-label={`Remove ${i.name}`} disabled={instBusy} onClick={() => setRemovingInst(i)} className={`min-h-[44px] rounded-xl px-2 text-xs font-semibold text-danger cursor-pointer disabled:opacity-60 ${focus}`}>Remove</button>
                    </>}
                  </li>))}</ul>
              </section>
            ))}
            {instNote && <p role="status" className="text-sm text-muted-foreground">{instNote}</p>}
            {!instForm ? (
              <button type="button" onClick={() => openInst(null)} className={`min-h-[44px] self-start rounded-xl border border-border px-4 text-sm font-medium cursor-pointer hover:bg-muted ${focus}`}>Institution missing? Add your own</button>
            ) : (
              <form onSubmit={saveInst} noValidate aria-label="Custom institution" className="flex flex-col gap-2 rounded-2xl border border-border p-3">
                <div><label htmlFor="aa-inst-name" className={lbl}>Institution name</label>
                  <input id="aa-inst-name" value={instName} maxLength={60} onChange={(e) => { instAttempt.current = null; setInstName(e.target.value); }} className={field} /></div>
                <div><label htmlFor="aa-inst-kind" className={lbl}>Institution type</label>
                  <select id="aa-inst-kind" value={instKind} onChange={(e) => { instAttempt.current = null; setInstKind(e.target.value as InstitutionKind); }} className={field}>{KIND_ORDER.map((k) => <option key={k} value={k}>{k === "card" ? "Card provider" : k === "savings" ? "Savings provider" : k === "other" ? "Other institution" : KIND_LABELS[k].replace(/s$/, "")}</option>)}</select></div>
                <p className="text-xs text-muted-foreground">Adds a custom entry to your institution list with a generic icon. It does not add a real provider, verify support or create an account.</p>
                {instError && <p role="alert" className="text-sm text-danger">{instError}</p>}
                <div className="flex gap-2">
                  <button type="button" onClick={() => setInstForm(null)} className={`min-h-[44px] flex-1 rounded-xl border border-border text-sm cursor-pointer ${focus}`}>Cancel</button>
                  <button type="submit" disabled={instBusy} className={`min-h-[44px] flex-1 rounded-xl bg-primary text-sm font-semibold text-primary-foreground cursor-pointer disabled:opacity-60 ${focus}`}>{instBusy ? "Saving…" : instForm.key ? "Save institution" : "Add institution"}</button>
                </div>
              </form>
            )}
            {!instForm && instError && <p role="alert" className="text-sm text-danger">{instError}</p>}
          </div>
        )}
      </Card>
      <Dialog open={removingInst !== null} onOpenChange={(o) => { if (!o && !instBusy) setRemovingInst(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Remove {removingInst?.name}?</DialogTitle><DialogDescription>Remove this directory entry? Saved accounts will be kept.</DialogDescription></DialogHeader>
          <DialogFooter>
            <button type="button" onClick={() => setRemovingInst(null)} disabled={instBusy} className={`min-h-[44px] flex-1 rounded-xl border border-border text-sm cursor-pointer disabled:opacity-60 ${focus}`}>Cancel</button>
            <button type="button" onClick={removeInst} disabled={instBusy} className={`min-h-[44px] flex-1 rounded-xl bg-danger text-sm font-semibold text-white cursor-pointer disabled:opacity-60 ${focus}`}>{instBusy ? "Removing…" : "Remove entry"}</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
