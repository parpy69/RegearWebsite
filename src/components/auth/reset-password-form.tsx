"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { MIN_PASSWORD_LENGTH } from "@/lib/password";

export function ResetPasswordForm() {
  const router = useRouter();
  const [form, setForm] = useState({
    albionName: "",
    code: "",
    password: "",
    confirmPassword: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);

  function update<K extends keyof typeof form>(key: K, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (form.password !== form.confirmPassword) {
      setError("Passwords do not match");
      return;
    }
    if (form.password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/auth/password-reset/redeem", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          albionName: form.albionName,
          code: form.code,
          password: form.password,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as
          | { error?: { message?: string } }
          | null;
        setError(body?.error?.message ?? "Reset failed");
        setBusy(false);
        return;
      }
      startTransition(() => {
        router.push("/login?reset=1");
        router.refresh();
      });
    } catch {
      setError("Network error");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div className="space-y-1.5 border-b border-border/50 pb-4">
        <h2 className="font-display text-2xl font-semibold tracking-wide text-foreground">
          Set a new password
        </h2>
        <p className="text-sm text-muted-foreground">
          Use the one-time code an officer sent you. It expires after 24 hours.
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
          value={form.albionName}
          onChange={(e) => update("albionName", e.target.value)}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="code">Reset code</Label>
        <Input
          id="code"
          name="code"
          type="text"
          autoComplete="one-time-code"
          autoCapitalize="characters"
          spellCheck={false}
          required
          value={form.code}
          onChange={(e) => update("code", e.target.value)}
          className="font-mono tracking-widest"
          placeholder="XXXX-XXXX"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="password">New password</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={MIN_PASSWORD_LENGTH}
          value={form.password}
          onChange={(e) => update("password", e.target.value)}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="confirmPassword">Confirm password</Label>
        <Input
          id="confirmPassword"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          required
          value={form.confirmPassword}
          onChange={(e) => update("confirmPassword", e.target.value)}
        />
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      ) : null}

      <Button type="submit" className="w-full" loading={pending || busy}>
        Update password
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        Need a code?{" "}
        <Link href="/forgot" className="text-primary underline underline-offset-4">
          Ask an officer
        </Link>
      </p>
    </form>
  );
}
