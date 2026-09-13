"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { UploadCloud, X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const ACCEPT = ["image/png", "image/jpeg", "image/webp"] as const;
const MAX_BYTES = 10 * 1024 * 1024;

export function ForgotPasswordForm() {
  const [albionName, setAlbionName] = useState("");
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const previewUrl = useMemo(
    () => (file ? URL.createObjectURL(file) : null),
    [file],
  );
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function validate(f: File): string | null {
    if (!ACCEPT.includes(f.type as (typeof ACCEPT)[number])) {
      return "Unsupported format. Use PNG, JPG or WEBP.";
    }
    if (f.size <= 0) return "The selected file is empty.";
    if (f.size > MAX_BYTES) {
      return `File too large (${(f.size / 1024 / 1024).toFixed(1)} MB). Max 10 MB.`;
    }
    return null;
  }

  function onPick(next: File | null) {
    if (!next) {
      setFile(null);
      setError(null);
      return;
    }
    const err = validate(next);
    if (err) {
      setError(err);
      setFile(null);
      return;
    }
    setError(null);
    setFile(next);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file || submitting) return;

    setSubmitting(true);
    setError(null);
    try {
      const body = new FormData();
      body.append("albionName", albionName);
      body.append("screenshot", file);
      if (note.trim()) body.append("note", note.trim());

      const res = await fetch("/api/auth/password-reset", {
        method: "POST",
        body,
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as
          | { error?: { message?: string } }
          | null;
        setError(data?.error?.message ?? "Submission failed. Try again.");
        setSubmitting(false);
        return;
      }
      setDone(true);
    } catch {
      setError("Network error. Try again.");
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <div className="space-y-5">
        <div className="space-y-1.5 border-b border-border/50 pb-4">
          <h2 className="font-display text-2xl font-semibold tracking-wide text-foreground">
            Request sent
          </h2>
          <p className="text-sm text-muted-foreground">
            An officer will check your screenshot and DM you a one-time code.
            Then come back here and set a new password.
          </p>
        </div>
        <Link
          href="/reset"
          className="inline-flex h-10 w-full items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
        >
          I have a code
        </Link>
        <p className="text-center text-sm text-muted-foreground">
          <Link href="/login" className="text-primary underline underline-offset-4">
            Back to sign in
          </Link>
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div className="space-y-1.5 border-b border-border/50 pb-4">
        <h2 className="font-display text-2xl font-semibold tracking-wide text-foreground">
          Forgot password
        </h2>
        <p className="text-sm text-muted-foreground">
          Upload a character-select screenshot of this IGN. An officer will
          approve it and send you a one-time code.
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

      <div>
        <div className="mb-2 text-[0.65rem] uppercase tracking-widest text-muted-foreground">
          Character selection screenshot
        </div>
        {file && previewUrl ? (
          <div className="relative overflow-hidden rounded-md border border-border bg-surface/60">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewUrl}
              alt="Character selection preview"
              className="max-h-72 w-full bg-black/30 object-contain"
            />
            <button
              type="button"
              onClick={() => {
                onPick(null);
                if (inputRef.current) inputRef.current.value = "";
              }}
              className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-white transition hover:bg-black"
              aria-label="Remove screenshot"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="border-t border-border bg-surface/80 px-3 py-2 text-xs text-muted-foreground">
              <span className="truncate font-mono">{file.name}</span>
            </div>
          </div>
        ) : (
          <label
            className={cn(
              "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-dashed border-border bg-surface/40 px-4 py-8 text-center transition hover:border-primary/60 hover:bg-surface/60",
              error ? "border-destructive/60" : "",
            )}
          >
            <UploadCloud className="h-6 w-6 text-primary" />
            <div className="text-sm font-medium">Upload screenshot</div>
            <div className="text-xs text-muted-foreground">
              PNG, JPG or WEBP · up to 10 MB
            </div>
            <input
              ref={inputRef}
              type="file"
              accept={ACCEPT.join(",")}
              className="sr-only"
              onChange={(e) => onPick(e.target.files?.[0] ?? null)}
            />
          </label>
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="note" hint="optional">
          Note for officers
        </Label>
        <Textarea
          id="note"
          name="note"
          maxLength={300}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Discord name, when you last logged in, etc."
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

      <Button
        type="submit"
        className="w-full"
        disabled={!file || submitting || albionName.trim().length < 2}
      >
        {submitting ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Submitting…
          </>
        ) : (
          "Ask an officer"
        )}
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        Already have a code?{" "}
        <Link href="/reset" className="text-primary underline underline-offset-4">
          Set a new password
        </Link>
      </p>
    </form>
  );
}
