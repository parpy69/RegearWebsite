"use client";

import { useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") || "/regear";

  const [albionName, setAlbionName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const resetOk = params.get("reset") === "1";

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ albionName, password }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body?.error?.message ?? "Sign-in failed");
      return;
    }
    // The server tells us whether we're ACTIVE or still pending — route
    // accordingly so we don't bounce through /regear → /verify on every
    // login.
    const body = await res.json().catch(() => ({}));
    const isActive = body?.user?.status === "ACTIVE";
    const target = isActive ? next : "/verify";
    startTransition(() => {
      router.push(target);
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div className="space-y-1.5 border-b border-border/50 pb-4">
        <h2 className="font-display text-2xl font-semibold tracking-wide text-foreground">
          Welcome back
        </h2>
        <p className="text-sm text-muted-foreground">
          Sign in with your Albion in-game name.
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="albionName">In-game name</Label>
        <Input
          id="albionName"
          name="albionName"
          type="text"
          autoComplete="username"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          required
          value={albionName}
          onChange={(e) => setAlbionName(e.target.value)}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <p className="pt-0.5 text-right text-xs">
          <Link
            href="/forgot"
            className="text-muted-foreground underline-offset-4 hover:text-primary hover:underline"
          >
            Forgot? Ask an Officer
          </Link>
        </p>
      </div>

      {resetOk && !error ? (
        <p className="rounded-md border border-primary/40 bg-primary/10 px-3 py-2 text-sm text-foreground">
          Password updated. Sign in with your new password.
        </p>
      ) : null}

      {error ? (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      ) : null}

      <Button type="submit" className="w-full" loading={pending}>
        Sign in
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        No account?{" "}
        <Link href="/register" className="text-primary underline underline-offset-4">
          Register
        </Link>
      </p>
    </form>
  );
}
