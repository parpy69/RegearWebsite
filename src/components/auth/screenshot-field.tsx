"use client";

import { useEffect, useMemo } from "react";
import { UploadCloud, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { SCREENSHOT_ACCEPT, screenshotProblem } from "@/lib/screenshot-file";

/** Character-select screenshot: drop-box, preview and its error message. */
export function ScreenshotField({
  file,
  error,
  onChange,
}: {
  file: File | null;
  error: string | null;
  onChange: (file: File | null, error: string | null) => void;
}) {
  const previewUrl = useMemo(
    () => (file ? URL.createObjectURL(file) : null),
    [file],
  );
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function onPick(next: File | null) {
    if (!next) return;
    const problem = screenshotProblem(next);
    onChange(problem ? null : next, problem);
  }

  return (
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
            onClick={() => onChange(null, null)}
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
            "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-dashed border-border bg-surface/40 px-4 py-8 text-center transition focus-within:border-primary hover:border-primary/60 hover:bg-surface/60",
            error && "border-destructive/60",
          )}
        >
          <UploadCloud className="h-6 w-6 text-primary" />
          <div className="text-sm font-medium">Upload screenshot</div>
          <div className="text-xs text-muted-foreground">
            PNG, JPG or WEBP · up to 10 MB
          </div>
          <input
            type="file"
            accept={SCREENSHOT_ACCEPT.join(",")}
            aria-label="Character selection screenshot"
            aria-invalid={error ? true : undefined}
            className="sr-only"
            onChange={(e) => onPick(e.target.files?.[0] ?? null)}
          />
        </label>
      )}

      {error ? (
        <p
          role="alert"
          className="mt-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
