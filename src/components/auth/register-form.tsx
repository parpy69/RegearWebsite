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

export function RegisterForm() {
  const router = useRouter();
  const [form, setForm] = useState({
    name: "",
    albionName: "",
    email: "",
    password: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  function update<K extends keyof typeof form>(key: K, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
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
      router.push("/regear");
      router.refresh();
    });
  }

  return (
    <form
      onSubmit={onSubmit}
      className="surface-panel space-y-5 p-6 animate-fade-in"
    >
      <div>
        <h2 className="font-display text-xl font-semibold">Create account</h2>
        <p className="text-sm text-muted-foreground">
          Register with your Albion in-game name so submissions are linked to your character.
        </p>
      </div>

      <Field
        id="name"
        label="Real / display name"
        autoComplete="name"
        value={form.name}
        onChange={(v) => update("name", v)}
        error={fieldErrors.name}
      />
      <Field
        id="albionName"
        label="Albion username"
        hint="Exact in-game name"
        autoComplete="off"
        value={form.albionName}
        onChange={(v) => update("albionName", v)}
        error={fieldErrors.albionName}
      />
      <Field
        id="email"
        label="Email"
        type="email"
        autoComplete="email"
        value={form.email}
        onChange={(v) => update("email", v)}
        error={fieldErrors.email}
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
