"use client";
import { useEdgeSwipeBack } from "./use-edge-swipe-back";
import { useEffect, useMemo, useState } from "react";
import { detailUrl, type DetailRoute } from "@/lib/ui/detail-url";
import { tabForHash, redirectFor, normaliseHash } from "@/lib/ui/nav-model";
import { AccountsScreen } from "@/components/accounts/accounts-screen";
import { AddAccountScreen } from "@/components/accounts/add-account-screen";
import { AccountDetailScreen } from "@/components/accounts/account-detail-screen";
import { TransactionDetailScreen } from "@/components/spending/transaction-detail-screen";
import { BudgetsScreen } from "@/components/spending/budgets-screen";
import { BudgetDetailScreen } from "@/components/spending/budget-detail-screen";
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
import { EnduteScreen } from "@/components/endute/endute-screen";
import { SettingsRouter } from "@/components/settings/settings-router";
import { isSettingsRoute } from "@/lib/settings/model";
import { HomeScreen } from "@/components/home/home-screen";
import { peekHighlights } from "@/lib/ui/peek-highlights";
import { useWorkspaceData } from "./use-workspace-data";
import { useMonzoScheduler } from "@/lib/monzo/use-scheduler";
import { useSessionGuard } from "./use-session-guard";
import { useHashRoute } from "./use-hash-route";
import { PillDock } from "./pill-dock";
import { DesktopRail } from "./desktop-rail";
import { EverythingElse } from "./everything-else";
import { AskPanel } from "./ask-panel";
import { SplitPane, scrollCls } from "./split-pane";
import { useMediaQuery } from "@/lib/ui/use-media-query";
import { PANE_QUERY } from "@/lib/ui/layout";

const accountRow = (id: string) => `[data-account-id="${CSS.escape(id)}"]`;
const transactionRow = (id: string) => `[data-tx-id="${CSS.escape(id)}"]`;

export function AppShell({ userId }: { userId: string }) {
  const { hash, navigate } = useHashRoute();
  const { data, state, error, reload, stale } = useWorkspaceData(userId);
  const highlights = useMemo(() => (data ? peekHighlights(data, new Date(data.fetchedAt).toLocaleDateString("en-CA")) : undefined), [data]);
  useMonzoScheduler(userId);
  useSessionGuard(userId);
  useEffect(() => installAprHook(), []);
  useEffect(() => installRatesProposalHook(), []);
  const [menu, setMenu] = useState(false);
  useEdgeSwipeBack();
  const [ask, setAsk] = useState(false);
  const [deskAsk, setDeskAsk] = useState(false); // desktop Ask panel: closed by default, opened from the rail
  const wide = useMediaQuery(PANE_QUERY); // list + detail side by side on Spending and Accounts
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
  const openDetail = (route: string, param: string, id: string) => {
    history.pushState(null, "", detailUrl(location.href, route as DetailRoute, id));
    dispatchEvent(new HashChangeEvent("hashchange"));
  };
  const onSpending = hash !== null && normaliseHash(hash) === "#transactions";
  const onBudgetDetail = hash !== null && normaliseHash(hash) === "#budgetdetail";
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
  const onEndute = hash !== null && normaliseHash(hash) === "#endute";
  const onBankConnections = hash !== null && normaliseHash(hash) === "#bankconnections";
  const onHome = hash !== null && normaliseHash(hash) === "#dashboard";
  const onAddAccount = hash !== null && normaliseHash(hash) === "#bankstart";
  const onSettings = hash !== null && isSettingsRoute(normaliseHash(hash).slice(1));
  const reactRoute = onSettings || onHome || onAccounts || onSpending || onAccountDetail || onTransactionDetail || onAddAccount || onBudgets || onBudgetDetail || onReports || onQuickTag || onTags || onTagRules || onMerchants || onPlanner || onSuggestions || onInsights || onStatements || onMonzo || onBankConnections || onEndute;
  // An unknown hash lands on Home.
  useEffect(() => {
    if (hash === null || reactRoute || redirectFor(hash)) return;
    history.replaceState(null, "", location.pathname + location.search + "#dashboard");
    dispatchEvent(new HashChangeEvent("hashchange"));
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
  // From the `pane` breakpoint, Accounts and Spending show the list with the selected record beside it.
  // The detail routes and their UUID query parameters are unchanged, so deep links, reload and Back behave as before.
  const query = new URLSearchParams(typeof location === "undefined" ? "" : location.search);
  const accountParam = query.get("account"), transactionParam = query.get("transaction");
  const accountsSplit = wide && (onAccounts || onAccountDetail);
  const spendingSplit = wide && (onSpending || onTransactionDetail);
  const openTransaction = (id: string) => openDetail("transactiondetail", "transaction", id);
  const accountsList = <AccountsScreen userId={userId} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} onOpenAccount={(id) => openDetail("accountdetail", "account", id)} selectedId={accountsSplit && onAccountDetail ? accountParam : null} />;
  const accountDetail = <AccountDetailScreen key={accountParam ?? ""} userId={userId} accountId={accountParam} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} onOpenTransaction={openTransaction} />;
  const spendingList = <SpendingScreen userId={userId} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} onOpenTransaction={openTransaction} selectedId={spendingSplit && onTransactionDetail ? transactionParam : null} />;
  const transactionDetail = <TransactionDetailScreen key={transactionParam ?? ""} userId={userId} transactionId={transactionParam} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} />;
  return (
    <div className="vq-shell flex h-dvh overflow-hidden bg-background font-sans text-foreground">
      <DesktopRail highlights={highlights} active={active} onNavigate={navigate} onMenu={() => setMenu(true)} askOpen={deskAsk} onAsk={() => setDeskAsk((v) => !v)} onAskSheet={() => setAsk(true)} />
      <div data-vq-page className="relative flex min-w-0 flex-1 flex-col bg-background duo:pt-[env(safe-area-inset-top)]">
        <div className="flex items-center justify-end gap-1 px-3 pt-[max(0.5rem,env(safe-area-inset-top))] duo:hidden">
          <button aria-label="Everything else" onClick={() => setMenu(true)} className="rounded-lg p-2 text-muted-foreground hover:text-foreground cursor-pointer">☰</button>
        </div>
        {onHome && <div className={scrollCls}><HomeScreen userId={userId} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} onOpenAccount={(id) => openDetail("accountdetail", "account", id)} onOpenTransaction={(id) => openDetail("transactiondetail", "transaction", id)} /></div>}
        {accountsSplit && <SplitPane list={accountsList} detail={onAccountDetail ? accountDetail : null} detailKey={onAccountDetail ? accountParam : null} detailLabel="Account details" empty="Choose an account to see its details." onClose={() => navigate("#accounts")} rowSelector={accountRow} />}
        {!accountsSplit && onAccounts && <div className={scrollCls}>{accountsList}</div>}
        {onAddAccount && <div className={scrollCls}><AddAccountScreen userId={userId} data={data} state={state} error={error} reload={reload} onNavigate={navigate} onCreated={(id) => { if (id) { setOpenNew(id); reload(); } else { reload(); navigate("#accounts"); } }} /></div>}
        {!accountsSplit && onAccountDetail && <div className={scrollCls}>{accountDetail}</div>}
        {spendingSplit && <SplitPane list={spendingList} detail={onTransactionDetail ? transactionDetail : null} detailKey={onTransactionDetail ? transactionParam : null} detailLabel="Transaction details" empty="Choose a transaction to see its details." onClose={() => navigate("#transactions")} rowSelector={transactionRow} />}
        {!spendingSplit && onSpending && <div className={scrollCls}>{spendingList}</div>}
        {onBudgets && <div className={scrollCls}><BudgetsScreen userId={userId} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} onOpenBudget={(id) => openDetail("budgetdetail", "budget", id)} /></div>}
        {onBudgetDetail && <div className={scrollCls}><BudgetDetailScreen userId={userId} budgetId={new URLSearchParams(location.search).get("budget")} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} onOpenTransaction={(id) => openDetail("transactiondetail", "transaction", id)} /></div>}
        {onReports && <div className={scrollCls}><ReportScreen userId={userId} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} /></div>}
        {onQuickTag && <div className={scrollCls}><QuickTagScreen userId={userId} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} /></div>}
        {onTags && <div className={scrollCls}><TagsScreen userId={userId} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} /></div>}
        {onTagRules && <div className={scrollCls}><RulesScreen userId={userId} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} /></div>}
        {onMerchants && <div className={scrollCls}><MerchantsScreen data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} /></div>}
        {onPlanner && <div className={scrollCls}><BillsScreen userId={userId} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} /></div>}
        {onSuggestions && <div className={scrollCls}><SuggestionsScreen userId={userId} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} /></div>}
        {onInsights && <div className={scrollCls}><InsightsScreen userId={userId} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} /></div>}
        {onStatements && <div className={scrollCls}><StatementsScreen userId={userId} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} /></div>}
        {onMonzo && <div className={scrollCls}><MonzoScreen userId={userId} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} /></div>}
        {onEndute && <div className={scrollCls}><EnduteScreen userId={userId} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} /></div>}
        {onBankConnections && <div className={scrollCls}><BankConnectionsScreen userId={userId} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} /></div>}
        {onSettings && hash !== null && <div className={scrollCls}><SettingsRouter hash={hash} userId={userId} data={data} state={state} error={error} stale={stale} reload={reload} onNavigate={navigate} /></div>}
        {!spendingSplit && onTransactionDetail && <div className={scrollCls}>{transactionDetail}</div>}
        <PillDock highlights={highlights} active={active} onNavigate={navigate} onAsk={() => setAsk(true)} />
      </div>
      <AskPanel open={ask} onOpenChange={setAsk} desktopOpen={deskAsk} onDesktopClose={() => setDeskAsk(false)} userId={userId} hash={hash} onNavigate={navigate} />
      <EverythingElse open={menu} onOpenChange={setMenu} onNavigate={navigate} userId={userId} />
    </div>
  );
}
