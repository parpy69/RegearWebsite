"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

interface FieldError {
  path: (string | number)[];
  message: string;
}

/**
 * IGN-only signup. Client-side we mirror the server's checks (matching
 * passwords + non-empty IGN) so the user gets fast feedback, but the server
 * repeats every check — never trust the client.
 *
 * After a successful signup we push the user to /verify. New accounts land
 * as PENDING and can't touch regear routes until an admin approves them.
 */
export function RegisterForm() {
  const router = useRouter();
  const [form, setForm] = useState({
    albionName: "",
    password: "",
    confirmPassword: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  function update<K extends keyof typeof form>(key: K, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
    // Clear the field-specific error the moment the user starts fixing it,
    // otherwise stale "passwords do not match" text lingers.
    setFieldErrors((m) => {
      if (!m[key]) return m;
      const rest = { ...m };
      delete rest[key];
      return rest;
    });
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});

    if (form.password !== form.confirmPassword) {
      setFieldErrors({ confirmPassword: "Passwords do not match" });
      return;
    }

    const res = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(form),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      const msg: string = body?.error?.message ?? "Registration failed";
      const issues: FieldError[] | undefined = body?.error?.issues;
      if (issues) {
        const map: Record<string, string> = {};
        for (const issue of issues) {
          const key = String(issue.path[0] ?? "");
          if (key && !map[key]) map[key] = issue.message;
        }
        setFieldErrors(map);
      }
      if (body?.error?.field) {
        setFieldErrors((m) => ({ ...m, [body.error.field]: msg }));
      }
      setError(msg);
      return;
    }
    startTransition(() => {
      router.push("/verify");
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div className="space-y-1.5 border-b border-border/50 pb-4">
        <h2 className="font-display text-2xl font-semibold tracking-wide text-foreground">
          Create account
        </h2>
        <p className="text-sm text-muted-foreground">
          Use your exact Albion in-game name. An officer will verify your guild
          membership before you can submit regears.
        </p>
      </div>

      <Field
        id="albionName"
        label="In-game name"
        hint="Exact IGN, case doesn't matter for login"
        autoComplete="username"
        value={form.albionName}
        onChange={(v) => update("albionName", v)}
        error={fieldErrors.albionName}
      />
      <Field
        id="password"
        label="Password"
        type="password"
        autoComplete="new-password"
        hint="min. 8 characters"
        value={form.password}
        onChange={(v) => update("password", v)}
        error={fieldErrors.password}
      />
      <Field
        id="confirmPassword"
        label="Confirm password"
        type="password"
        autoComplete="new-password"
        value={form.confirmPassword}
        onChange={(v) => update("confirmPassword", v)}
        error={fieldErrors.confirmPassword}
      />

      {error && Object.keys(fieldErrors).length === 0 ? (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      ) : null}

      <Button type="submit" className="w-full" loading={pending}>
        Create account
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href="/login" className="text-primary underline underline-offset-4">
          Sign in
        </Link>
      </p>
    </form>
  );
}

function Field({
  id,
  label,
  hint,
  type = "text",
  value,
  onChange,
  autoComplete,
  error,
}: {
  id: string;
  label: string;
  hint?: string;
  type?: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete?: string;
  error?: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} hint={hint}>
        {label}
      </Label>
      <Input
        id={id}
        name={id}
        type={type}
        required
        autoComplete={autoComplete}
        autoCapitalize={type === "password" ? undefined : "off"}
        autoCorrect={type === "password" ? undefined : "off"}
        spellCheck={type === "password" ? undefined : false}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        className={error ? "border-destructive/60 focus-visible:ring-destructive/50" : undefined}
      />
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
