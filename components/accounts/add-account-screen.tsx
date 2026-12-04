"use client";
import { useMemo, useRef, useState } from "react";
import { ChevronRight, FileText } from "lucide-react";
import { Card, CardTitle } from "@/components/ui/card";
import { buildAccountsCreate, postAccountCommand } from "@/lib/client/account-update";
import { ADD_TYPES, buildCatalogue, defaultNameFor, defaultTypeFor, isDebtType, isLive, kindForType, search, type Institution } from "@/lib/accounts/catalogue";
import { relativeTime } from "@/lib/home/money";
import { institutionLogo } from "@/lib/ui/institution-logos";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";

const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator";
const field = `min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-sm disabled:opacity-60 ${focus}`;
const lbl = "mb-1 block text-xs text-muted-foreground";
const row = `flex min-h-[44px] w-full items-center gap-3 rounded-xl px-2 py-2 text-left cursor-pointer hover:bg-muted ${focus}`;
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
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const attemptKey = useRef<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const results = useMemo(() => search(catalogue, query), [catalogue, query]);
  const debt = isDebtType(type);
  const touch = <T,>(f: (v: T) => void) => (v: T) => { attemptKey.current = null; f(v); };

  const monzoConn = data?.monzo?.connections.find((c) => c.phase === "connected");
  const monzoLabel = monzoConn ? "Live · connected ✓" : "Live";
  const pick = (i: Institution) => {
    if (isLive(i)) { onNavigate("#monzodirect"); return; }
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
    const provider = catalogue.find((c) => c.name.toLowerCase() === typed.toLowerCase())?.name ?? typed;
    setFormError(""); setBusy(true);
    const key = attemptKey.current ?? crypto.randomUUID();
    attemptKey.current = key;
    const res = await postAccountCommand(userId, buildAccountsCreate({ name: n, provider, displayType: type, kind, balance: b }), key);
    if (res.ok) { attemptKey.current = null; onCreated(res.ids[0] ?? null); return; } // stay busy until the details screen opens
    setBusy(false);
    if (res.status === 400 || res.status === 401 || res.status === 409) attemptKey.current = null; // keep the key for network errors and 5xx
    setFormError(res.message);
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
                <span className={"block text-xs " + (isLive(i) ? "font-semibold text-primary" : "text-muted-foreground")}>{isLive(i) ? monzoLabel : "Statement or manual"}</span></span>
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
          {formError && <p role="alert" className="text-sm text-danger">{formError}</p>}
          <button type="submit" disabled={busy} className={`min-h-[44px] rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground cursor-pointer disabled:opacity-60 ${focus}`}>{busy ? "Saving…" : "Save account"}</button>
        </form>
      </Card>
      <p className="text-xs text-muted-foreground xl:col-span-2">Live feeds for other banks are not available yet: an Open Banking provider still needs choosing and approving.{" "}
        <button type="button" onClick={() => onNavigate("#addaccount")} className={`inline-flex min-h-[44px] items-center rounded-xl font-semibold text-primary underline cursor-pointer ${focus}`}>Browse all institutions</button></p>
    </div>
  );
}
