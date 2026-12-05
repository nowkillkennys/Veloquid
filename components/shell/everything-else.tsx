"use client";
import { useState } from "react";
import { EVERYTHING_ELSE } from "@/lib/ui/nav-model";
import { themeCookie, type ThemePreference } from "@/lib/ui/theme";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { LinkGroup } from "@/components/tidy/link-list";
import { Toggle } from "@/components/tidy/link";
import { ICONS } from "./icons";
import { signOut as signOutRequest } from "@/lib/client/auth";

function applyTheme(pref: ThemePreference) {
  document.cookie = themeCookie(pref);
  const root = document.documentElement;
  root.classList.remove("dark", "light");
  if (pref !== "system") root.classList.add(pref);
  root.dataset.themePreference = pref;
}
const THEMES = [["system", "System"], ["dark", "Dark"], ["light", "Light"]] as const;

export function EverythingElse({ open, onOpenChange, onNavigate, userId }: { open: boolean; onOpenChange: (v: boolean) => void; onNavigate: (hash: string) => void; userId: string }) {
  const [theme, setTheme] = useState<ThemePreference>(() =>
    typeof document === "undefined" ? "system" : ((document.documentElement.dataset.themePreference as ThemePreference) || "system"));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function signOut() {
    if (busy) return;
    setBusy(true);
    setError("");
    const res = await signOutRequest(userId);
    if (!res.ok) { setError(res.message); setBusy(false); }
  }
  const links = EVERYTHING_ELSE.filter((l) => l.icon !== "signout");
  const groups = [...new Set(links.map((l) => l.group ?? ""))];
  const out = EVERYTHING_ELSE.find((l) => l.icon === "signout");
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="gap-6 duo:inset-y-0 duo:right-auto duo:left-[88px] duo:bottom-auto duo:h-full duo:max-h-none duo:w-80 duo:rounded-none duo:border-r xl:left-[200px]">
        <SheetHeader><SheetTitle>Everything else</SheetTitle><SheetDescription>Veloquid demo</SheetDescription></SheetHeader>
        {groups.map((g, i) => (
          <LinkGroup key={g || i} id={`more-group-${i}`} title={g || undefined} compact
            links={links.filter((l) => (l.group ?? "") === g).map((l) => ({ key: l.label, label: l.label, hint: l.hint, icon: ICONS[l.icon ?? "menu"], onClick: () => { onOpenChange(false); onNavigate(l.hash); } }))} />
        ))}
        <div>
          <h2 id="more-appearance" className="m-0 text-sm font-normal text-muted-foreground">Appearance</h2>
          <Toggle label="Appearance" value={theme} options={THEMES} onChange={(p) => { setTheme(p); applyTheme(p); }} />
        </div>
        {out && (
          <div>
            <LinkGroup id="more-signout" compact links={[{ key: "signout", label: busy ? "Signing out…" : out.label, icon: ICONS.signout, danger: true, disabled: busy, onClick: () => void signOut() }]} />
            {error && <p role="alert" className="m-0 text-sm text-danger">{error}</p>}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
