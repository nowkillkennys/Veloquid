"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { PanelRightClose, PanelRightOpen } from "lucide-react";
import { tabForHash, redirectFor, normaliseHash } from "@/lib/ui/nav-model";
import { AccountsScreen } from "@/components/accounts/accounts-screen";
import { AddAccountScreen } from "@/components/accounts/add-account-screen";
import { AccountDetailScreen } from "@/components/accounts/account-detail-screen";
import { TransactionDetailScreen } from "@/components/spending/transaction-detail-screen";
import { BudgetsScreen } from "@/components/spending/budgets-screen";
import { ReportScreen } from "@/components/spending/report-screen";
import { QuickTagScreen } from "@/components/spending/quick-tag-screen";
import { TagsScreen } from "@/components/tags/tags-screen";
import { RulesScreen } from "@/components/tags/rules-screen";
import { MerchantsScreen } from "@/components/tags/merchants-screen";
import { SpendingScreen } from "@/components/spending/spending-screen";
import { BillsScreen } from "@/components/bills/bills-screen";
import { SuggestionsScreen } from "@/components/bills/suggestions-screen";
import { InsightsScreen } from "@/components/bills/insights-screen";
import { installAprHook } from "@/lib/insights/apr-suggestion";
import { installRatesProposalHook } from "@/lib/ai/rates-proposal";
import { StatementsScreen } from "@/components/statements/statements-screen";
import { MonzoScreen } from "@/components/monzo/monzo-screen";
import { BankConnectionsScreen } from "@/components/monzo/bank-connections-screen";
import { SettingsRouter } from "@/components/settings/settings-router";
import { isSettingsRoute } from "@/lib/settings/model";
import { HomeScreen } from "@/components/home/home-screen";
import { peekHighlights } from "@/lib/ui/peek-highlights";
import { cn } from "@/lib/utils";
import { useWorkspaceData } from "./use-workspace-data";
import { useHashRoute } from "./use-hash-route";
import { PillDock } from "./pill-dock";
import { DesktopRail } from "./desktop-rail";
import { EverythingElse } from "./everything-else";
import { AskPanel } from "./ask-panel";

export function AppShell({ userId, children }: { userId: string; children: React.ReactNode }) {
  const { hash, navigate } = useHashRoute();
  const { data, state, error, reload, stale } = useWorkspaceData(userId);
  const highlights = useMemo(() => (data ? peekHighlights(data, new Date(data.fetchedAt).toLocaleDateString("en-CA")) : undefined), [data]);
  useEffect(() => installAprHook(), []);
  useEffect(() => installRatesProposalHook(), []);
  const [menu, setMenu] = useState(false);
  const [ask, setAsk] = useState(false);
  const [deskAsk, setDeskAsk] = useState(true);
  useEffect(() => {
    const r = hash !== null ? redirectFor(hash) : null;
    if (!r) return;
    history.replaceState(null, "", location.pathname + location.search + r.hash);
    dispatchEvent(new HashChangeEvent("hashchange"));
    if (r.openMenu) setMenu(true);
  }, [hash]);
  const active = hash === null ? "home" : tabForHash(hash);
  const onAccounts = hash !== null && normaliseHash(hash) === "#accounts";
  const onAccountDetail = hash !== null && normaliseHash(hash) === "#accountdetail";
  const onTransactionDetail = hash !== null && normaliseHash(hash) === "#transactiondetail";
  const openDetail = async (route: string, param: string, id: string) => {
    // Legacy-rendered detail routes resolve the id from the legacy renderer's own copies, which don't yet
    // include records just created in a React screen; refresh them first so the selection isn't dropped.
    if (route === "budgetdetail") {
      const legacy = window as unknown as { veloquidLedgerRefresh?: () => Promise<unknown> };
      try { await legacy.veloquidLedgerRefresh?.(); } catch { /* legacy bridge shows its own error */ }
    }
    const u = new URL(location.href);
    u.searchParams.set(param, id);
    u.hash = route;
    history.pushState(null, "", u);
    dispatchEvent(new HashChangeEvent("hashchange"));
  };
  const [classic, setClassic] = useState(false);
  useEffect(() => {
    const read = () => { try { setClassic(sessionStorage.getItem("veloquid:classic-transactions") === "1"); } catch { setClassic(false); } };
    read();
    addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, []);
  useEffect(() => {
    if (hash === null || normaliseHash(hash) === "#transactions") return;
    try { sessionStorage.removeItem("veloquid:classic-transactions"); } catch { /* UI flag only */ }
    setClassic(false);
  }, [hash]);
  const onTransactions = hash !== null && normaliseHash(hash) === "#transactions";
  const onSpending = onTransactions && !classic;
  const showClassicBanner = onTransactions && classic;
  const backToSpending = () => {
    try { sessionStorage.removeItem("veloquid:classic-transactions"); } catch { /* UI flag only */ }
    setClassic(false);
    dispatchEvent(new HashChangeEvent("hashchange"));
    dispatchEvent(new Event("veloquid:data-changed")); // Classic view may have changed saved data
  };
  const onBudgets = hash !== null && normaliseHash(hash) === "#budgets";
  const onReports = hash !== null && normaliseHash(hash) === "#reports";
  const onQuickTag = hash !== null && normaliseHash(hash) === "#quicktag";
  const onTags = hash !== null && normaliseHash(hash) === "#tags";
  const onTagRules = hash !== null && normaliseHash(hash) === "#tagrules";
  const onMerchants = hash !== null && normaliseHash(hash) === "#merchants";
  const onPlanner = hash !== null && normaliseHash(hash) === "#planner";
  const onSuggestions = hash !== null && normaliseHash(hash) === "#suggestions";
  const onInsights = hash !== null && normaliseHash(hash) === "#insights";
  const onStatements = hash !== null && normaliseHash(hash) === "#statementplaceholder";
  const onMonzo = hash !== null && normaliseHash(hash) === "#monzodirect";
  const onBankConnections = hash !== null && normaliseHash(hash) === "#bankconnections";
  const onHome = hash !== null && normaliseHash(hash) === "#dashboard";
  const onAddAccount = hash !== null && normaliseHash(hash) === "#bankstart";
  const onSettings = hash !== null && isSettingsRoute(normaliseHash(hash).slice(1));
  const reactRoute = onSettings || onHome || onAccounts || onSpending || onAccountDetail || onTransactionDetail || onAddAccount || onBudgets || onReports || onQuickTag || onTags || onTagRules || onMerchants || onPlanner || onSuggestions || onInsights || onStatements || onMonzo || onBankConnections;
  // Legacy screens save through their own bridge, so refresh in the background when returning to a React screen.
  const wasReact = useRef<boolean | null>(null);
  useEffect(() => {
    if (hash === null) return;
    if (wasReact.current === false && reactRoute) dispatchEvent(new Event("veloquid:data-changed"));
    // React screens save through the API directly, so the legacy renderer's copies (accounts, ledger, budgets,
    // planner) go stale; refresh them when moving onto a legacy-rendered screen.
    if (wasReact.current === true && !reactRoute) {
      const legacy = window as unknown as { veloquidLedgerRefresh?: () => Promise<unknown> };
      void legacy.veloquidLedgerRefresh?.().catch(() => { /* legacy bridge shows its own error */ });
    }
    wasReact.current = reactRoute;
  }, [hash, reactRoute]);
  // After creating an account, open its details once the refreshed data contains it.
  const [openNew, setOpenNew] = useState<string | null>(null);
  useEffect(() => {
    if (!openNew) return;
    if (!onAddAccount) { setOpenNew(null); return; } // user navigated away: don't hijack
    if (data?.accounts.some((a) => a.id === openNew)) { setOpenNew(null); openDetail("accountdetail", "account", openNew); return; }
    const t = setTimeout(() => { setOpenNew(null); navigate("#accounts"); }, 10_000);
    return () => clearTimeout(t);
  }, [openNew, data, onAddAccount]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="vq-shell flex h-dvh overflow-hidden bg-background font-sans text-foreground">
      <DesktopRail highlights={highlights} active={active} onNavigate={navigate} onMenu={() => setMenu(true)} />
      <div className="relative flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-end gap-1 px-3 pt-2 xl:pt-3">
          <button aria-label="Everything else" onClick={() => setMenu(true)} className="rounded-lg p-2 text-muted-foreground hover:text-foreground xl:hidden cursor-pointer">☰</button>
          <button aria-label={deskAsk ? "Hide Ask panel" : "Show Ask panel"} onClick={() => setDeskAsk(!deskAsk)} className="hidden xl:inline-flex rounded-lg p-2 text-muted-foreground hover:text-foreground cursor-pointer">
            {deskAsk ? <PanelRightClose className="h-5 w-5" /> : <PanelRightOpen className="h-5 w-5" />}
          </button>
        </div>
        {onHome && <div className="min-h-0 flex-1 overflow-y-auto pb-[88px] xl:pb-0"><HomeScreen userId={userId} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} /></div>}
        {onAccounts && <div className="min-h-0 flex-1 overflow-y-auto pb-[88px] xl:pb-0"><AccountsScreen userId={userId} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} onOpenAccount={(id) => openDetail("accountdetail", "account", id)} /></div>}
        {onAddAccount && <div className="min-h-0 flex-1 overflow-y-auto pb-[88px] xl:pb-0"><AddAccountScreen userId={userId} data={data} state={state} error={error} reload={reload} onNavigate={navigate} onCreated={(id) => { if (id) { setOpenNew(id); reload(); } else { reload(); navigate("#accounts"); } }} /></div>}
        {onAccountDetail && <div className="min-h-0 flex-1 overflow-y-auto pb-[88px] xl:pb-0"><AccountDetailScreen userId={userId} accountId={new URLSearchParams(location.search).get("account")} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} onOpenTransaction={(id) => openDetail("transactiondetail", "transaction", id)} /></div>}
        {onSpending && <div className="min-h-0 flex-1 overflow-y-auto pb-[88px] xl:pb-0"><SpendingScreen data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} onOpenTransaction={(id) => openDetail("transactiondetail", "transaction", id)} /></div>}
        {onBudgets && <div className="min-h-0 flex-1 overflow-y-auto pb-[88px] xl:pb-0"><BudgetsScreen userId={userId} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} onOpenBudget={(id) => openDetail("budgetdetail", "budget", id)} /></div>}
        {onReports && <div className="min-h-0 flex-1 overflow-y-auto pb-[88px] xl:pb-0"><ReportScreen userId={userId} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} /></div>}
        {onQuickTag && <div className="min-h-0 flex-1 overflow-y-auto pb-[88px] xl:pb-0"><QuickTagScreen userId={userId} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} /></div>}
        {onTags && <div className="min-h-0 flex-1 overflow-y-auto pb-[88px] xl:pb-0"><TagsScreen userId={userId} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} /></div>}
        {onTagRules && <div className="min-h-0 flex-1 overflow-y-auto pb-[88px] xl:pb-0"><RulesScreen userId={userId} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} /></div>}
        {onMerchants && <div className="min-h-0 flex-1 overflow-y-auto pb-[88px] xl:pb-0"><MerchantsScreen data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} /></div>}
        {onPlanner && <div className="min-h-0 flex-1 overflow-y-auto pb-[88px] xl:pb-0"><BillsScreen userId={userId} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} /></div>}
        {onSuggestions && <div className="min-h-0 flex-1 overflow-y-auto pb-[88px] xl:pb-0"><SuggestionsScreen userId={userId} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} /></div>}
        {onInsights && <div className="min-h-0 flex-1 overflow-y-auto pb-[88px] xl:pb-0"><InsightsScreen userId={userId} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} /></div>}
        {onStatements && <div className="min-h-0 flex-1 overflow-y-auto pb-[88px] xl:pb-0"><StatementsScreen userId={userId} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} /></div>}
        {onMonzo && <div className="min-h-0 flex-1 overflow-y-auto pb-[88px] xl:pb-0"><MonzoScreen userId={userId} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} /></div>}
        {onBankConnections && <div className="min-h-0 flex-1 overflow-y-auto pb-[88px] xl:pb-0"><BankConnectionsScreen userId={userId} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} /></div>}
        {onSettings && hash !== null && <div className="min-h-0 flex-1 overflow-y-auto pb-[88px] xl:pb-0"><SettingsRouter hash={hash} userId={userId} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} /></div>}
        {onTransactionDetail && <div className="min-h-0 flex-1 overflow-y-auto pb-[88px] xl:pb-0"><TransactionDetailScreen userId={userId} transactionId={new URLSearchParams(location.search).get("transaction")} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} /></div>}
        {showClassicBanner && <div className="flex items-center justify-between gap-2 px-4 py-1 text-xs text-muted-foreground"><span>Classic view</span><button type="button" onClick={backToSpending} className="inline-flex min-h-[44px] items-center rounded-xl px-2 font-semibold text-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator">Back to new Spending</button></div>}
        <div className={cn("vq-content min-h-0 flex-1 overflow-hidden pb-[88px] xl:pb-0", reactRoute && "hidden")}>{children}</div>
        <PillDock highlights={highlights} active={active} onNavigate={navigate} onAsk={() => setAsk(true)} />
      </div>
      <AskPanel open={ask} onOpenChange={setAsk} desktopOpen={deskAsk} userId={userId} hash={hash} onNavigate={navigate} />
      <EverythingElse open={menu} onOpenChange={setMenu} onNavigate={navigate} userId={userId} />
    </div>
  );
}
