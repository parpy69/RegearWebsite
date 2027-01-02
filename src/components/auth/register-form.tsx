"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { ScreenshotField } from "@/components/auth/screenshot-field";
import { SCREENSHOT_REQUIRED, shrinkScreenshot } from "@/lib/screenshot-file";

interface FieldError {
  path: (string | number)[];
  message: string;
}

/**
 * IGN-only signup. Client-side we mirror the server's checks (matching
 * passwords + non-empty IGN) so the user gets fast feedback, but the server
 * repeats every check — never trust the client.
 *
 * The character-select screenshot is part of signup: no screenshot, no account.
 * After a successful signup we push the user to /verify, where they wait as
 * PENDING until an admin approves the request.
 */
export function RegisterForm() {
  const router = useRouter();
  const [form, setForm] = useState({
    albionName: "",
    password: "",
    confirmPassword: "",
  });
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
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
    if (submitting || pending) return;
    setError(null);
    setFieldErrors({});

    if (form.password !== form.confirmPassword) {
      setFieldErrors({ confirmPassword: "Passwords do not match" });
      return;
    }
    if (!file) {
      setFieldErrors({ screenshot: SCREENSHOT_REQUIRED });
      return;
    }

    setSubmitting(true);
    let res: Response;
    try {
      const body = new FormData();
      for (const [key, value] of Object.entries(form)) body.append(key, value);
      body.append("screenshot", await shrinkScreenshot(file));
      res = await fetch("/api/auth/register", { method: "POST", body });
    } catch {
      setError("Couldn't send your request. Check your connection and try again.");
      return;
    } finally {
      setSubmitting(false);
    }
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
          Use your exact Albion in-game name and upload a screenshot of your
          character selection screen. An admin will check it before you can
          submit regears.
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

      <ScreenshotField
        file={file}
        error={fieldErrors.screenshot ?? null}
        onChange={(next, problem) => {
          setFile(next);
          setFieldErrors((m) => {
            const rest = { ...m };
            delete rest.screenshot;
            return problem ? { ...rest, screenshot: problem } : rest;
          });
        }}
      />

      {error && Object.keys(fieldErrors).length === 0 ? (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      ) : null}

      <Button type="submit" className="w-full" loading={submitting || pending}>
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
