"use client";
import { Bell, CircleHelp, Info, KeyRound, LayoutDashboard, Lightbulb, ListChecks, Mail, MessageSquare, Repeat, ShieldCheck, User, UserRound, type LucideIcon } from "lucide-react";
import { HUB_LINKS, SETTINGS_NOTE } from "@/lib/settings/model";
import { LinkGroup } from "@/components/tidy/link-list";
import { Frame, hint } from "./frame";

const ICON: Record<string, LucideIcon> = {
  "#accountsettings": UserRound, "#loginsettings": KeyRound, "#securitypreview": ShieldCheck, "#profile": User, "#profilewizard": ListChecks,
  "#notifications": Bell, "#communications": Mail, "#aisettings": Lightbulb, "#dashboardoptions": LayoutDashboard, "#subscriptions": Repeat,
  "#help": CircleHelp, "#support": MessageSquare, "#about": Info,
};

export function SettingsHub({ onNavigate }: { onNavigate: (hash: string) => void }) {
  const groups = [...new Set(HUB_LINKS.map((l) => l.group))];
  return (
    <Frame title="Settings & security" back="#dashboard" backLabel="Home" onNavigate={onNavigate}>
      <nav aria-label="Settings" className="flex flex-col gap-8">
        {groups.map((g, i) => (
          <LinkGroup key={g} id={`settings-group-${i}`} title={g}
            links={HUB_LINKS.filter((l) => l.group === g).map((l) => ({ key: l.hash, label: l.label, hint: l.hint, icon: ICON[l.hash], onClick: () => onNavigate(l.hash) }))} />
        ))}
      </nav>
      <p className={hint}>{SETTINGS_NOTE}</p>
    </Frame>
  );
}
