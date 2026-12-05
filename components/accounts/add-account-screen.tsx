"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { FileText } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { buildAccountsCreate, postAccountCommand } from "@/lib/client/account-update";
import { ADD_TYPES, buildCatalogue, defaultNameFor, defaultTypeFor, groupCatalogue, institutionNameProblem, isDebtType, isLive, KIND_LABELS, KIND_ORDER, kindForType, search, type Institution, type InstitutionKind } from "@/lib/accounts/catalogue";
import { updatePrefs, type Attempt } from "@/lib/client/preferences";
import { relativeTime } from "@/lib/home/money";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";
import { checkCls, dangerCls, fieldCls as field, labelCls as lbl, moreCls, quietCls, solidCls, TidyLink } from "@/components/tidy/link";
import { BackLink, Failed, h1Cls, h2Cls, ledeCls, pageCls } from "@/components/tidy/section";
import { BankTile } from "@/components/tidy/wallet-card";
import { cn } from "@/lib/utils";
import { readEnduteStatus } from "@/lib/client/endute";
import { isLiveViaEndute, type EnduteStatus } from "@/lib/endute/model";

const row = "grid min-h-[44px] w-full grid-cols-[40px_minmax(0,1fr)] items-center gap-3.5 rounded py-2 text-left cursor-pointer hover:text-accent";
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
  const monzoLabel = monzoConn ? "Live, connected" : data?.monzo?.ready === false ? "Direct connection not set up on this server" : "Connect directly, read-only";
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

  if (state === "error") return <Failed message={error} retry={reload} />;

  const sync = monzoConn?.sync;
  const via = (i: Institution) => (isLive(i) ? monzoLabel : viaEndute(i) ? "Live through Endute" : "Statement or manual");
  const instRow = (i: Institution) => (
    <button type="button" onClick={() => pick(i)} className={row}>
      <BankTile provider={i.name} name={i.key} />
      <span className="min-w-0"><span className="block truncate text-[17px] leading-tight">{i.name}{i.custom ? " (custom)" : ""}</span>
        <span className={cn("block truncate text-sm", (isLive(i) && data?.monzo?.ready !== false) || viaEndute(i) ? "text-accent" : "text-muted-foreground")}>{via(i)}</span></span>
    </button>
  );
  return (
    <div className={pageCls}>
      <BackLink label="Accounts" onClick={() => onNavigate("#accounts")} />
      <h1 className={h1Cls}>Add account</h1>
      <p className={cn(ledeCls, "mt-1")}>Veloquid never asks for your bank login or password.</p>

      <section aria-labelledby="aa-find" className="mt-8 min-w-0">
        <h2 id="aa-find" className={h2Cls}>Find your bank</h2>
        <label htmlFor="aa-search" className="sr-only">Find your bank</label>
        <input id="aa-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search, e.g. Monzo, Barclays, Aqua" autoComplete="off" className={field} />
        <ul className="m-0 mt-2 list-none p-0" aria-label="Matching institutions">
          {results.map((i) => <li key={i.key}>{instRow(i)}</li>)}
        </ul>
        {results.length === 0 && <p className="m-0 mt-2 text-base text-muted-foreground">No match. You can still add it manually with any name.</p>}
        {!query.trim() && <p className="m-0 mt-1 text-sm text-muted-foreground">Showing a few. Type to search them all.</p>}
      </section>

      <section aria-labelledby="aa-other" className="mt-12 min-w-0">
        <h2 id="aa-other" className={h2Cls}>Other ways in</h2>
        <ul className="m-0 list-none p-0">
          <li>
            {data?.monzo?.ready === false && !monzoConn ? (
              <div className="grid grid-cols-[40px_minmax(0,1fr)] items-center gap-3.5 py-2">
                <BankTile provider="Monzo" name="Monzo" />
                <span className="min-w-0"><span className="block text-[17px] leading-tight">Monzo</span><span className="block text-sm text-muted-foreground">Private Monzo setup is not configured on this server.</span></span>
              </div>
            ) : (
              <button type="button" onClick={() => onNavigate("#monzodirect")} className={row}>
                <BankTile provider="Monzo" name="Monzo" />
                <span className="min-w-0"><span className="block text-[17px] leading-tight">{monzoConn ? "Monzo" : "Connect Monzo"}</span>
                  <span className="block truncate text-sm text-muted-foreground">{monzoConn ? (sync ? `Connected, synced ${sync.lastSuccessAt ? relativeTime(sync.lastSuccessAt, new Date()) : "not yet"}${sync.enabled ? ", auto-sync on" : ""}` : "Connected, import not finished") : "Read-only. You approve it in the Monzo app."}</span></span>
              </button>
            )}
          </li>
          <li>
            <button type="button" onClick={() => onNavigate("#statementplaceholder")} className={row}>
              <span aria-hidden className="grid h-10 w-10 place-items-center rounded-xl bg-muted text-muted-foreground"><FileText className="h-5 w-5" /></span>
              <span className="min-w-0"><span className="block text-[17px] leading-tight">Import a statement (PDF)</span>
                <span className="block text-sm text-muted-foreground">Read locally, then you review everything before it is saved.</span></span>
            </button>
          </li>
        </ul>
      </section>

      <section aria-labelledby="aa-manual" className="mt-12 min-w-0">
        <h2 id="aa-manual" className={h2Cls}>Add manually</h2>
        <form ref={formRef} onSubmit={save} noValidate className="flex max-w-[560px] flex-col gap-4">
          <div><label htmlFor="aa-name" className={lbl}>Account name</label>
            <input id="aa-name" ref={nameRef} value={name} maxLength={80} required aria-required placeholder="e.g. Aqua credit card" onChange={(e) => touch(setName)(e.target.value)} className={field} /></div>
          <div><label htmlFor="aa-type" className={lbl}>Type</label>
            <select id="aa-type" value={type} onChange={(e) => touch(setType)(e.target.value)} className={field}>{ADD_TYPES.map((t) => <option key={t.display} value={t.display}>{t.display}</option>)}</select></div>
          <div><label htmlFor="aa-balance" className={lbl}>{debt ? "Amount owed (£)" : "Balance (£)"}</label>
            <input id="aa-balance" type="text" inputMode="decimal" required aria-required aria-describedby="aa-balance-hint" value={balance} onChange={(e) => touch(setBalance)(e.target.value)} className={field} />
            <p id="aa-balance-hint" className="m-0 mt-1 text-sm text-muted-foreground">{debt ? "For cards and loans, enter the amount owed (negative if in credit)." : "Enter the balance in pounds."}</p></div>
          <div><label htmlFor="aa-bank" className={lbl}>Bank or provider (optional)</label>
            <input id="aa-bank" list="aa-bank-list" value={bank} maxLength={80} placeholder="Search, e.g. Barclays" onChange={(e) => touch(setBank)(e.target.value)} className={field} />
            <datalist id="aa-bank-list">{catalogue.map((c) => <option key={c.key} value={c.name} />)}</datalist></div>
          {canLimit && <div><label htmlFor="aa-limit" className={lbl}>{kindNow === "current" ? "Overdraft (£), optional" : "Credit limit (£), optional"}</label>
            <input id="aa-limit" type="text" inputMode="decimal" value={limit} onChange={(e) => touch(setLimit)(e.target.value)} className={field} /></div>}
          {debt && <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4">
            <div><label htmlFor="aa-payment" className={lbl}>Minimum payment (£), optional</label>
              <input id="aa-payment" type="text" inputMode="decimal" value={payment} onChange={(e) => touch(setPayment)(e.target.value)} className={field} /></div>
            <div><label htmlFor="aa-due" className={lbl}>Payment due, optional</label>
              <input id="aa-due" type="date" value={due} onChange={(e) => touch(setDue)(e.target.value)} className={field} /></div></div>}
          <label className={checkCls}><input type="checkbox" checked={included} onChange={(e) => touch(setIncluded)(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--accent)]" /><span>Include in totals</span></label>
          {formError && <p role="alert" className="m-0 text-sm text-danger">{formError}</p>}
          <div><button type="submit" disabled={busy} className={solidCls}>{busy ? "Saving…" : "Save account"}</button></div>
        </form>
      </section>

      <section aria-labelledby="aa-all-h" className="mt-12 min-w-0">
        <h2 id="aa-all-h" className={h2Cls}>All institutions</h2>
        <p className="m-0 max-w-[60ch] text-base text-muted-foreground">{endute?.configured && endute.ready ? "Live feeds come from Monzo direct, and from Endute for banks you have linked there. Other banks can be added from a statement or by hand." : "Live feeds for banks other than Monzo need Endute, which is not set up on this server yet. Add them from a statement or by hand."} Choosing one fills in the form above.</p>
        <button type="button" aria-expanded={browse} aria-controls="aa-all" onClick={() => setBrowse(!browse)} className={moreCls}>{browse ? "Hide list" : "Browse all institutions"}</button>
        {browse && (
          <div id="aa-all" className="mt-2 flex flex-col gap-4">
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <div className="min-w-0"><label htmlFor="aa-filter-q" className={lbl}>Search institutions</label>
                <input id="aa-filter-q" type="search" value={query} onChange={(e) => setQuery(e.target.value)} className={field} /></div>
              <div className="min-w-0"><label htmlFor="aa-filter-kind" className={lbl}>Institution type</label>
                <select id="aa-filter-kind" value={kindFilter} onChange={(e) => setKindFilter(e.target.value as InstitutionKind | "all")} className={field}><option value="all">All institutions</option>{KIND_ORDER.map((k) => <option key={k} value={k}>{KIND_LABELS[k]}</option>)}</select></div>
            </div>
            {groups.length === 0 && <p className="m-0 text-base text-muted-foreground">No matching institutions. Add one below.</p>}
            {groups.map((g) => (
              <section key={g.kind} aria-label={g.label}>
                <h3 className="m-0 mb-0.5 text-sm font-normal text-muted-foreground">{g.label}</h3>
                <ul className="m-0 list-none p-0">{g.items.map((i) => (
                  <li key={i.key} className="flex items-center gap-4">
                    <div className="min-w-0 flex-1">{instRow(i)}</div>
                    {i.custom && <>
                      <button type="button" aria-label={`Edit ${i.name}`} onClick={() => openInst(i)} className={quietCls}>Edit</button>
                      <button type="button" aria-label={`Remove ${i.name}`} disabled={instBusy} onClick={() => setRemovingInst(i)} className={cn(quietCls, "text-danger hover:text-danger")}>Remove</button>
                    </>}
                  </li>))}</ul>
              </section>
            ))}
            {instNote && <p role="status" className="m-0 text-base text-muted-foreground">{instNote}</p>}
            {!instForm ? (
              <TidyLink tone="muted" className="self-start text-base" onClick={() => openInst(null)}>Institution missing? Add your own</TidyLink>
            ) : (
              <form onSubmit={saveInst} noValidate aria-label="Custom institution" className="flex max-w-[560px] flex-col gap-4">
                <h3 className="m-0 text-[17px] font-semibold">{instForm.key ? "Edit institution" : "Add an institution"}</h3>
                <div><label htmlFor="aa-inst-name" className={lbl}>Institution name</label>
                  <input id="aa-inst-name" value={instName} maxLength={60} onChange={(e) => { instAttempt.current = null; setInstName(e.target.value); }} className={field} /></div>
                <div><label htmlFor="aa-inst-kind" className={lbl}>Institution type</label>
                  <select id="aa-inst-kind" value={instKind} onChange={(e) => { instAttempt.current = null; setInstKind(e.target.value as InstitutionKind); }} className={field}>{KIND_ORDER.map((k) => <option key={k} value={k}>{k === "card" ? "Card provider" : k === "savings" ? "Savings provider" : k === "other" ? "Other institution" : KIND_LABELS[k].replace(/s$/, "")}</option>)}</select></div>
                <p className="m-0 text-sm text-muted-foreground">Adds a custom entry to your institution list. It does not add a real provider, verify support or create an account.</p>
                {instError && <p role="alert" className="m-0 text-sm text-danger">{instError}</p>}
                <div className="flex items-center justify-end gap-6">
                  <button type="button" onClick={() => setInstForm(null)} className={cn(quietCls, "text-base")}>Cancel</button>
                  <button type="submit" disabled={instBusy} className={solidCls}>{instBusy ? "Saving…" : instForm.key ? "Save institution" : "Add institution"}</button>
                </div>
              </form>
            )}
            {!instForm && instError && <p role="alert" className="m-0 text-sm text-danger">{instError}</p>}
          </div>
        )}
      </section>
      <Dialog open={removingInst !== null} onOpenChange={(o) => { if (!o && !instBusy) setRemovingInst(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Remove {removingInst?.name}?</DialogTitle><DialogDescription>Remove this directory entry? Saved accounts will be kept.</DialogDescription></DialogHeader>
          <DialogFooter>
            <TidyLink tone="muted" className="text-base" onClick={() => setRemovingInst(null)} disabled={instBusy}>Cancel</TidyLink>
            <button type="button" onClick={removeInst} disabled={instBusy} className={dangerCls}>{instBusy ? "Removing…" : "Remove entry"}</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
