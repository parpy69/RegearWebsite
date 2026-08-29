"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Upload, X, Video as VideoIcon, Maximize2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/input";
import {
  MediaLightbox,
  useMediaLightbox,
} from "@/components/regear/media-lightbox";
import {
  MAX_OC_BREAK_CLIPS,
  VIDEO_MAX_BYTES,
  VIDEO_MAX_DURATION_SEC,
} from "@/lib/upload-limits";
import { cn } from "@/lib/utils";

const ACCEPTED = ["video/mp4", "video/webm", "image/gif"] as const;
const MAX_BYTES = VIDEO_MAX_BYTES;
const MAX_DURATION_SEC = VIDEO_MAX_DURATION_SEC;

function isGifFile(f: File): boolean {
  return f.type === "image/gif" || /\.gif$/i.test(f.name);
}

function isGifUrl(url: string): boolean {
  return /\.gif(\?|#|$)/i.test(url);
}

export interface ExistingOcBreak {
  id: string;
  url: string;
}

export interface OcBreakSelection {
  keepIds: string[];
  newFiles: File[];
}

interface OcBreakUploadProps {
  existing?: ExistingOcBreak[];
  selection: OcBreakSelection;
  onChange: (next: OcBreakSelection) => void;
  disabled?: boolean;
  max?: number;
}

interface Slot {
  key: string;
  kind: "existing" | "new";
  previewUrl: string;
  isGif: boolean;
  label: string;
  onRemove: () => void;
}

/**
 * Multi-slot OC-break clip uploader (up to 3).
 * Per file: MP4/WEBM/GIF · ≤50 MB · videos ≤10 s.
 */
export function OcBreakUpload({
  existing = [],
  selection,
  onChange,
  disabled,
  max = MAX_OC_BREAK_CLIPS,
}: OcBreakUploadProps) {
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [validating, setValidating] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const lightbox = useMediaLightbox();

  const newFileUrls = useMemo(
    () => selection.newFiles.map((f) => URL.createObjectURL(f)),
    [selection.newFiles],
  );
  useEffect(() => {
    return () => {
      for (const url of newFileUrls) URL.revokeObjectURL(url);
    };
  }, [newFileUrls]);

  const currentCount = selection.keepIds.length + selection.newFiles.length;
  const remaining = Math.max(0, max - currentCount);
  const canAddMore = remaining > 0 && !disabled;

  const validate = useCallback((f: File): string | null => {
    const okType =
      (ACCEPTED as readonly string[]).includes(f.type) ||
      (!f.type && /\.gif$/i.test(f.name));
    if (!okType) return "Only MP4, WEBM, or GIF are allowed.";
    if (f.size > MAX_BYTES)
      return `File too large (max ${MAX_BYTES / 1024 / 1024} MB).`;
    if (f.size <= 0) return "File is empty.";
    return null;
  }, []);

  const readDuration = useCallback(async (f: File): Promise<number> => {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(f);
      const video = document.createElement("video");
      video.preload = "metadata";
      video.src = url;
      const cleanup = () => URL.revokeObjectURL(url);
      video.onloadedmetadata = () => {
        const d = video.duration;
        cleanup();
        if (!Number.isFinite(d)) reject(new Error("unreadable"));
        else resolve(d);
      };
      video.onerror = () => {
        cleanup();
        reject(new Error("unreadable"));
      };
    });
  }, []);

  const addFiles = useCallback(
    async (files: File[]) => {
      setError(null);
      if (files.length === 0 || remaining <= 0) return;
      const capped = files.slice(0, remaining);
      const accepted: File[] = [];
      setValidating(true);
      try {
        for (const f of capped) {
          const err = validate(f);
          if (err) {
            setError(err);
            continue;
          }
          if (!isGifFile(f)) {
            try {
              const duration = await readDuration(f);
              if (duration > MAX_DURATION_SEC + 0.25) {
                setError(
                  `${f.name} is ${duration.toFixed(1)} s — max ${MAX_DURATION_SEC} s.`,
                );
                continue;
              }
            } catch {
              /* allow if metadata unreadable; size still capped */
            }
          }
          accepted.push(f);
        }
      } finally {
        setValidating(false);
      }
      if (accepted.length === 0) return;
      if (files.length > remaining) {
        setError(`Max ${max} clips — extras were ignored.`);
      }
      onChange({
        keepIds: selection.keepIds,
        newFiles: [...selection.newFiles, ...accepted],
      });
    },
    [remaining, validate, readDuration, onChange, selection, max],
  );

  const slots: Slot[] = [];
  for (const id of selection.keepIds) {
    const row = existing.find((e) => e.id === id);
    if (!row) continue;
    slots.push({
      key: `ex-${id}`,
      kind: "existing",
      previewUrl: row.url,
      isGif: isGifUrl(row.url),
      label: "Existing clip",
      onRemove: () =>
        onChange({
          keepIds: selection.keepIds.filter((k) => k !== id),
          newFiles: selection.newFiles,
        }),
    });
  }
  selection.newFiles.forEach((f, idx) => {
    slots.push({
      key: `new-${idx}-${f.name}`,
      kind: "new",
      previewUrl: newFileUrls[idx] ?? "",
      isGif: isGifFile(f),
      label: f.name,
      onRemove: () =>
        onChange({
          keepIds: selection.keepIds,
          newFiles: selection.newFiles.filter((_, i) => i !== idx),
        }),
    });
  });

  const gallery = slots.map((s) => ({
    url: s.previewUrl,
    kind: (s.isGif ? "image" : "video") as "image" | "video",
    alt: s.label,
  }));

  return (
    <div className="space-y-2">
      <Label
        htmlFor="oc-break"
        hint={`MP4 / WEBM / GIF · ≤10 s (video) · ≤50 MB each · up to ${max} · Optional`}
      >
        OC break clips
      </Label>

      <div
        className={cn(
          "space-y-3 rounded-md border border-dashed bg-surface/40 p-3",
          dragOver ? "border-primary/70 bg-primary/5" : "border-border",
          disabled && "pointer-events-none opacity-60",
        )}
        onDragOver={(e) => {
          e.preventDefault();
          if (canAddMore) setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (!canAddMore) return;
          void addFiles(Array.from(e.dataTransfer.files ?? []));
        }}
      >
        <input
          ref={inputRef}
          id="oc-break"
          type="file"
          accept={[...ACCEPTED, ".gif"].join(",")}
          disabled={disabled || !canAddMore}
          multiple
          className="sr-only"
          onChange={(e) => {
            void addFiles(Array.from(e.target.files ?? []));
            if (inputRef.current) inputRef.current.value = "";
          }}
        />

        {slots.length === 0 ? (
          <button
            type="button"
            disabled={!canAddMore || validating}
            onClick={() => inputRef.current?.click()}
            className="flex w-full flex-col items-center gap-2 px-6 py-8 text-center"
          >
            <VideoIcon className="h-8 w-8 text-muted-foreground" aria-hidden />
            <div className="text-sm font-medium text-foreground">
              Add OC break clips (optional)
            </div>
            <div className="text-xs text-muted-foreground">
              Up to {max} · GIF / MP4 / WEBM · {MAX_BYTES / 1024 / 1024} MB each
            </div>
            <Button type="button" variant="outline" size="sm" className="mt-2" loading={validating}>
              <Upload className="h-4 w-4" />
              Choose files
            </Button>
          </button>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {slots.map((slot, idx) => (
              <div
                key={slot.key}
                className="relative overflow-hidden rounded-md border border-border bg-black"
              >
                {slot.isGif ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={slot.previewUrl}
                    alt={slot.label}
                    className="aspect-video w-full object-contain"
                  />
                ) : (
                  <video
                    src={slot.previewUrl}
                    className="aspect-video w-full object-contain"
                    muted
                    playsInline
                    preload="metadata"
                  />
                )}
                <button
                  type="button"
                  aria-label="View full size"
                  onClick={() => lightbox.openGallery(gallery, idx)}
                  className="absolute left-1.5 top-1.5 rounded-full bg-black/70 p-1 text-white hover:bg-black/85"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Remove clip"
                  onClick={slot.onRemove}
                  className="absolute right-1.5 top-1.5 rounded-full bg-black/70 p-1 text-white hover:bg-black/85"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            {canAddMore ? (
              <button
                type="button"
                disabled={validating}
                onClick={() => inputRef.current?.click()}
                className="flex min-h-[100px] flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border bg-surface/40 text-xs text-muted-foreground hover:border-primary/50 hover:text-foreground"
              >
                <Plus className="h-5 w-5" />
                Add more ({remaining} left)
              </button>
            ) : null}
          </div>
        )}
      </div>

      {error ? (
        <p className="text-xs text-destructive">{error}</p>
      ) : currentCount === 0 ? (
        <p className="text-xs text-muted-foreground">
          Optional — up to {max} clips for the OC break.
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          {currentCount} attached · {remaining} slot
          {remaining === 1 ? "" : "s"} remaining
        </p>
      )}
      <MediaLightbox
        media={lightbox.media}
        onClose={lightbox.close}
        onPrev={lightbox.total > 1 ? lightbox.prev : undefined}
        onNext={lightbox.total > 1 ? lightbox.next : undefined}
        index={lightbox.index}
        total={lightbox.total}
      />
    </div>
  );
}

/** @deprecated Use OcBreakUpload — kept so old imports don't break mid-refactor. */
export { OcBreakUpload as VideoUpload };
