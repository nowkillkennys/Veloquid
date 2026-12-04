"use client";
import { useState } from "react";
import { EVERYTHING_ELSE } from "@/lib/ui/nav-model";
import { themeCookie, type ThemePreference } from "@/lib/ui/theme";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { ICONS } from "./icons";

function applyTheme(pref: ThemePreference) {
  document.cookie = themeCookie(pref);
  const root = document.documentElement;
  root.classList.remove("dark", "light");
  if (pref !== "system") root.classList.add(pref);
  root.dataset.themePreference = pref;
}

export function EverythingElse({ open, onOpenChange, onNavigate, userId }: { open: boolean; onOpenChange: (v: boolean) => void; onNavigate: (hash: string) => void; userId: string }) {
  const [theme, setTheme] = useState<ThemePreference>(() =>
    typeof document === "undefined" ? "system" : ((document.documentElement.dataset.themePreference as ThemePreference) || "system"));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function signOut() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await fetch("/api/auth/logout", { method: "POST", body: "{}", cache: "no-store", headers: { "Content-Type": "application/json", "X-Veloquid-Owner": userId } });
      location.replace("/login");
    } catch { setError("Sign out failed. Check your connection and try again."); setBusy(false); }
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="xl:inset-y-0 xl:right-auto xl:left-60 xl:bottom-auto xl:h-full xl:w-80 xl:rounded-none xl:border-r">
        <SheetHeader><SheetTitle>Everything else</SheetTitle><SheetDescription>Veloquid · demo</SheetDescription></SheetHeader>
        <div className="flex flex-col">
          {EVERYTHING_ELSE.map((link) => {
            const Icon = ICONS[link.icon ?? "menu"];
            const out = link.icon === "signout";
            return (
              <button key={link.label} disabled={out && busy} onClick={() => { if (out) void signOut(); else { onOpenChange(false); onNavigate(link.hash); } }}
                className={cn("flex items-center gap-3 rounded-xl px-2 py-3 text-left text-sm hover:bg-muted cursor-pointer", out && "text-danger")}>
                <Icon className="h-5 w-5 text-muted-foreground" aria-hidden />{link.label}
              </button>
            );
          })}
        </div>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
          <legend className="mb-1 p-0 text-xs uppercase tracking-wide text-muted-foreground">Appearance</legend>
          <div className="flex gap-1 rounded-xl bg-muted p-1">
            {(["system", "dark", "light"] as const).map((p) => (
              <button key={p} aria-pressed={theme === p} onClick={() => { setTheme(p); applyTheme(p); }}
                className={cn("flex-1 rounded-lg py-1.5 text-sm capitalize cursor-pointer", theme === p ? "bg-card font-semibold shadow" : "text-muted-foreground")}>{p}</button>
            ))}
          </div>
        </fieldset>
      </SheetContent>
    </Sheet>
  );
}
