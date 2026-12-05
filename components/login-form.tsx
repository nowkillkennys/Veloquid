"use client";
import { useEffect, useState } from "react";
import { returnTarget } from "@/lib/auth/return-path";
import { fieldCls, labelCls, solidCls } from "@/components/tidy/link";
export function LoginForm({monzoReturn=false,back=""}:{monzoReturn?:boolean;back?:string}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [checking, setChecking] = useState(true);
  // A reload that began cross-site (Cloudflare Access sign-in) doesn't send the SameSite=Strict session cookie to the
  // server, but this same-origin request does. If the session is still valid, go straight back to where you were.
  useEffect(() => {
    let live = true;
    fetch("/api/auth/session", { credentials: "same-origin", cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => { if (!live) return; if (s?.user) location.replace(returnTarget(back, location.hash, monzoReturn)); else setChecking(false); })
      .catch(() => { if (live) setChecking(false); });
    return () => { live = false; };
  }, [back, monzoReturn]);
  if (checking) return <p role="status" className="mt-8 text-base text-muted-foreground">Checking your sign-in…</p>;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        setError("");
        const data = new FormData(e.currentTarget);
        try {
          const r = await fetch("/api/auth/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              username: data.get("username"),
              password: data.get("password"),
              remember: data.get("remember") === "on",
            }),
          });
          const result = await r.json();
          if (!r.ok) throw new Error(result.error || "Unable to sign in");
          location.replace(returnTarget(back, location.hash, monzoReturn));
        } catch (err) {
          setError(err instanceof Error ? err.message : "Unable to sign in");
          setBusy(false);
        }
      }}
    >
      <label htmlFor="username" className={`${labelCls} mt-8`}>Username</label>
      <input
        id="username"
        className={fieldCls}
        name="username"
        autoComplete="username"
        minLength={3}
        maxLength={64}
        required
        disabled={busy}
      />
      <label htmlFor="password" className={`${labelCls} mt-5`}>Password</label>
      <input
        id="password"
        className={fieldCls}
        name="password"
        type="password"
        autoComplete="current-password"
        maxLength={1024}
        required
        disabled={busy}
      />
      <label className="mt-5 flex min-h-[44px] cursor-pointer items-center gap-2.5 text-base">
        <input type="checkbox" name="remember" disabled={busy} className="h-5 w-5 shrink-0 accent-[var(--accent)]" />
        Keep me signed in on this device
      </label>
      {error && (
        <p role="alert" className="py-2.5 text-sm text-danger break-words">
          {error}
        </p>
      )}
      <button className={`${solidCls} mt-4 w-full`} disabled={busy}>
        {busy ? "Signing in…" : "Sign in"}
      </button>
      <p className="mt-5 mb-0 text-sm text-muted-foreground">
        Use your provisioned Veloquid demo login. Sign-in details are separate
        from the old app.
      </p>
    </form>
  );
}
