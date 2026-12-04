"use client";
import { normaliseHash } from "@/lib/ui/nav-model";
import { isSettingsRoute } from "@/lib/settings/model";
import { AboutScreen, HelpScreen, SubscriptionsScreen, SupportScreen } from "./info-screens";
import { LoginScreen, MyAccountScreen, SecurityScreen } from "./account-screens";
import { CommunicationsScreen, DashboardOptionsScreen, NotificationsScreen } from "./preference-screens";
import { ProfileScreen, ProfileWizardScreen } from "./profile-screen";
import { AiSettingsScreen } from "./ai-screen";
import { SettingsHub } from "./settings-hub";
import type { SettingsProps } from "./types";

export function SettingsRouter({ hash, ...p }: SettingsProps & { hash: string }) {
  const route = normaliseHash(hash).slice(1);
  if (!isSettingsRoute(route)) return null;
  switch (route) {
    case "settings": return <SettingsHub onNavigate={p.onNavigate} />;
    case "accountsettings": case "authpreview": return <MyAccountScreen userId={p.userId} onNavigate={p.onNavigate} />;
    case "loginsettings": return <LoginScreen userId={p.userId} onNavigate={p.onNavigate} />;
    case "securitypreview": return <SecurityScreen userId={p.userId} onNavigate={p.onNavigate} />;
    case "subscriptions": return <SubscriptionsScreen {...p} />;
    case "notifications": return <NotificationsScreen {...p} />;
    case "communications": return <CommunicationsScreen {...p} />;
    case "dashboardoptions": return <DashboardOptionsScreen {...p} />;
    case "about": return <AboutScreen onNavigate={p.onNavigate} />;
    case "support": return <SupportScreen {...p} />;
    case "help": return <HelpScreen onNavigate={p.onNavigate} />;
    case "profile": return <ProfileScreen userId={p.userId} onNavigate={p.onNavigate} />;
    case "aisettings": return <AiSettingsScreen {...p} />;
    case "profilewizard": return <ProfileWizardScreen userId={p.userId} onNavigate={p.onNavigate} />;
  }
}
