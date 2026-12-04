"use client";
import { ChevronRight } from "lucide-react";
import { HUB_LINKS, SETTINGS_NOTE } from "@/lib/settings/model";
import { Card } from "@/components/ui/card";
import { Frame, focus } from "./frame";

export function SettingsHub({ onNavigate }: { onNavigate: (hash: string) => void }) {
  return (
    <Frame title="Settings & security" back="#dashboard" backLabel="Home" onNavigate={onNavigate}>
      <Card aria-label="Settings">
        <ul className="m-0 flex list-none flex-col p-0">{HUB_LINKS.map((l) => (
          <li key={l.hash}><button type="button" onClick={() => onNavigate(l.hash)} className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-1 py-1 text-left cursor-pointer hover:bg-muted ${focus}`}>
            <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{l.label}</span><span className="block text-xs text-muted-foreground">{l.hint}</span></span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden /></button></li>
        ))}</ul>
      </Card>
      <p className="text-xs text-muted-foreground">{SETTINGS_NOTE}</p>
    </Frame>
  );
}
