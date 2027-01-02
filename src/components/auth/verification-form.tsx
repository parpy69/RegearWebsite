"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScreenshotField } from "@/components/auth/screenshot-field";
import { SCREENSHOT_REQUIRED } from "@/lib/screenshot-file";
import {
  blobUploadsEnabled,
  uploadMediaViaBlob,
} from "@/lib/client-upload";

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

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    if (!file) {
      setError(SCREENSHOT_REQUIRED);
      return;
    }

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

      <ScreenshotField
        file={file}
        error={error}
        onChange={(next, problem) => {
          setFile(next);
          setError(problem);
        }}
      />

      <Button
        type="submit"
        disabled={submitting}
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
