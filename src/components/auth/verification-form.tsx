"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { UploadCloud, X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  blobUploadsEnabled,
  uploadMediaViaBlob,
} from "@/lib/client-upload";

const ACCEPT = ["image/png", "image/jpeg", "image/webp"] as const;
const MAX_BYTES = 10 * 1024 * 1024;

interface Props {
  albionName: string;
  wasRejected: boolean;
}

/**
 * Character-select screenshot upload form for guild verification.
 *
 * Kept intentionally minimal — one file input, preview, submit. IGN is
 * displayed read-only (already known from the session) so users can't
 * accidentally claim a different name than they registered with.
 */
export function VerificationForm({ albionName, wasRejected }: Props) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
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
      let res: Response;
      if (blobUploadsEnabled()) {
        const screenshotUrl = await uploadMediaViaBlob(file, "verifications");
        res = await fetch("/api/verification", {
          method: "POST",
          headers: { "content-type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ screenshotUrl }),
        });
      } else {
        const body = new FormData();
        body.append("screenshot", file);
        res = await fetch("/api/verification", { method: "POST", body });
      }
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as
          | { error?: { message?: string } }
          | null;
        setError(data?.error?.message ?? "Submission failed. Try again.");
        setSubmitting(false);
        return;
      }
      // The server component reads the DB on refresh — it'll flip into the
      // "submitted, waiting for review" branch.
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error. Try again.");
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5 text-left">
      {wasRejected ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          Your previous verification request was rejected. Upload a fresh
          character-select screenshot to try again.
        </div>
      ) : null}

      <div>
        <div className="text-[0.65rem] uppercase tracking-widest text-muted-foreground">
          In-game name
        </div>
        <div className="mt-1 rounded-md border border-border bg-surface/60 px-3 py-2 font-mono text-sm text-foreground">
          {albionName}
        </div>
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
              className="max-h-72 w-full object-contain bg-black/30"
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
              <span className="ml-2 text-[0.7rem]">
                {(file.size / 1024 / 1024).toFixed(2)} MB
              </span>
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

        {error ? (
          <p className="mt-2 text-xs text-destructive">{error}</p>
        ) : null}
      </div>

      <Button
        type="submit"
        disabled={!file || submitting}
        className="w-full"
      >
        {submitting ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Submitting…
          </>
        ) : (
          "Submit request"
        )}
      </Button>

      <p className="text-[0.7rem] text-muted-foreground">
        Screenshots are only visible to you and the admin team. They are used
        for manual verification only.
      </p>
    </form>
  );
}
