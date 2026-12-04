"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export function LoginForm({monzoReturn=false}:{monzoReturn?:boolean}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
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
          router.replace(monzoReturn?"/accounts#monzodirect":"/accounts");
          router.refresh();
        } catch (err) {
          setError(err instanceof Error ? err.message : "Unable to sign in");
          setBusy(false);
        }
      }}
    >
      <label htmlFor="username" className="mt-4 mb-1.5 block text-sm">Username</label>
      <input
        id="username"
        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground disabled:opacity-60"
        name="username"
        autoComplete="username"
        minLength={3}
        maxLength={64}
        required
        disabled={busy}
      />
      <label htmlFor="password" className="mt-4 mb-1.5 block text-sm">Password</label>
      <input
        id="password"
        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground disabled:opacity-60"
        name="password"
        type="password"
        autoComplete="current-password"
        maxLength={1024}
        required
        disabled={busy}
      />
      <label className="mt-4 flex items-center gap-2 text-sm">
        <input type="checkbox" name="remember" disabled={busy} />
        Keep me signed in on this device
      </label>
      {error && (
        <p role="alert" className="py-2.5 text-sm text-danger break-words">
          {error}
        </p>
      )}
      <button className="mt-4 w-full cursor-pointer rounded-lg bg-primary px-4 py-2.5 font-medium text-primary-foreground disabled:opacity-60" disabled={busy}>
        {busy ? "Signing in…" : "Sign in"}
      </button>
      <p className="my-4 text-sm text-muted-foreground">
        Use your provisioned Veloquid demo login. Sign-in details are separate
        from the old app.
      </p>
    </form>
  );
}
