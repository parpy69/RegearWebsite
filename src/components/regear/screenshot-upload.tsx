"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Upload, X, ImageIcon, Maximize2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/input";
import { MediaLightbox, useMediaLightbox } from "@/components/regear/media-lightbox";
import { cn } from "@/lib/utils";

const ACCEPTED = ["image/png", "image/jpeg", "image/webp"] as const;
const MAX_BYTES = 10 * 1024 * 1024;

/** Clipboard paste often gives a nameless blob — normalize to a real File. */
function clipboardImageToFile(raw: File): File {
  const type = (ACCEPTED as readonly string[]).includes(raw.type)
    ? raw.type
    : "image/png";
  const ext =
    type === "image/jpeg" ? "jpg" : type === "image/webp" ? "webp" : "png";
  const name =
    raw.name && raw.name !== "image.png" && raw.name.includes(".")
      ? raw.name
      : `paste-${Date.now()}.${ext}`;
  if (raw.name === name && raw.type === type) return raw;
  return new File([raw], name, { type, lastModified: Date.now() });
}

export interface ExistingScreenshot {
  id: string;
  url: string;
}

export interface ScreenshotSelection {
  /** IDs of existing (server-side) screenshots the user wants to keep. */
  keepIds: string[];
  /** New files staged for upload with the next submit. */
  newFiles: File[];
}

interface ScreenshotUploadProps {
  existing?: ExistingScreenshot[];
  selection: ScreenshotSelection;
  onChange: (next: ScreenshotSelection) => void;
  disabled?: boolean;
  required?: boolean;
  /** Hard cap enforced client-side; server enforces the same. */
  max?: number;
}

interface Slot {
  key: string;
  kind: "existing" | "new";
  previewUrl: string;
  label: string;
  onRemove: () => void;
}

export function ScreenshotUpload({
  existing = [],
  selection,
  onChange,
  disabled,
  required = true,
  max = 6,
}: ScreenshotUploadProps) {
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const lightbox = useMediaLightbox();

  // Object URLs for staged files. Created synchronously so the first render
  // after picking a file already has a valid src (using useEffect here caused
  // the initial render to pass "" and trip Next's empty-src warning).
  // Cleanup runs when the list of URLs changes or on unmount.
  const newFileUrls = useMemo(
    () => selection.newFiles.map((f) => URL.createObjectURL(f)),
    [selection.newFiles],
  );
  useEffect(() => {
    return () => {
      for (const url of newFileUrls) URL.revokeObjectURL(url);
    };
  }, [newFileUrls]);

  const validate = useCallback((f: File): string | null => {
    if (!(ACCEPTED as readonly string[]).includes(f.type))
      return "Only PNG, JPEG or WEBP images are allowed.";
    if (f.size > MAX_BYTES) return `Image too large (max ${MAX_BYTES / 1024 / 1024} MB).`;
    if (f.size <= 0) return "Image is empty.";
    return null;
  }, []);

  const currentCount = selection.keepIds.length + selection.newFiles.length;
  const remaining = Math.max(0, max - currentCount);

  const addFiles = useCallback(
    (files: File[]) => {
      setError(null);
      if (files.length === 0) return;
      const capped = files.slice(0, remaining);
      for (const f of capped) {
        const err = validate(f);
        if (err) {
          setError(err);
          return;
        }
      }
      if (capped.length < files.length) {
        setError(`Max ${max} screenshots per submission — extras were ignored.`);
      }
      onChange({
        keepIds: selection.keepIds,
        newFiles: [...selection.newFiles, ...capped],
      });
    },
    [max, onChange, remaining, selection.keepIds, selection.newFiles, validate],
  );

  const removeExisting = useCallback(
    (id: string) => {
      setError(null);
      onChange({
        keepIds: selection.keepIds.filter((k) => k !== id),
        newFiles: selection.newFiles,
      });
    },
    [onChange, selection.keepIds, selection.newFiles],
  );

  const removeNew = useCallback(
    (idx: number) => {
      setError(null);
      const nextFiles = selection.newFiles.slice();
      nextFiles.splice(idx, 1);
      onChange({ keepIds: selection.keepIds, newFiles: nextFiles });
    },
    [onChange, selection.keepIds, selection.newFiles],
  );

  const slots: Slot[] = useMemo(() => {
    const s: Slot[] = [];
    const keepSet = new Set(selection.keepIds);
    let idx = 0;
    for (const e of existing) {
      if (!keepSet.has(e.id)) continue;
      idx += 1;
      s.push({
        key: `e-${e.id}`,
        kind: "existing",
        previewUrl: e.url,
        label: `Existing screenshot ${idx}`,
        onRemove: () => removeExisting(e.id),
      });
    }
    selection.newFiles.forEach((_f, i) => {
      idx += 1;
      s.push({
        key: `n-${i}`,
        kind: "new",
        previewUrl: newFileUrls[i] ?? "",
        label: `New screenshot ${idx}`,
        onRemove: () => removeNew(i),
      });
    });
    return s;
  }, [existing, selection.keepIds, selection.newFiles, newFileUrls, removeExisting, removeNew]);

  const openLightboxAt = useCallback(
    (index: number) => {
      lightbox.openGallery(
        slots.map((s) => ({ url: s.previewUrl, kind: "image", alt: s.label })),
        index,
      );
    },
    [lightbox, slots],
  );

  const canAddMore = remaining > 0 && !disabled;

  // Ctrl/Cmd+V — Discord-style paste of a copied screenshot.
  // Skips when focus is in a text field so notes/location paste still works.
  useEffect(() => {
    if (!canAddMore) return;

    function onPaste(e: ClipboardEvent) {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      const items = e.clipboardData?.items;
      if (!items?.length) return;

      const files: File[] = [];
      for (const item of Array.from(items)) {
        if (item.kind !== "file") continue;
        if (!item.type.startsWith("image/")) continue;
        const raw = item.getAsFile();
        if (!raw) continue;
        files.push(clipboardImageToFile(raw));
      }

      if (files.length === 0) return;
      e.preventDefault();
      addFiles(files);
    }

    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [addFiles, canAddMore]);

  return (
    <div className="space-y-2">
      <Label
        htmlFor="screenshot"
        hint={`PNG / JPEG / WEBP · max ${MAX_BYTES / 1024 / 1024} MB · up to ${max} · paste OK`}
      >
        Death screenshots{required ? " *" : ""}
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
          const files = Array.from(e.dataTransfer.files ?? []).filter((f) =>
            f.type.startsWith("image/"),
          );
          if (files.length) addFiles(files);
        }}
      >
        <input
          ref={inputRef}
          id="screenshot"
          type="file"
          accept={ACCEPTED.join(",")}
          disabled={disabled}
          multiple
          className="sr-only"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            if (files.length) addFiles(files);
            if (inputRef.current) inputRef.current.value = "";
          }}
        />

        {slots.length === 0 ? (
          <div
            className="flex cursor-pointer flex-col items-center gap-2 px-4 py-8 text-center hover:bg-surface/70"
            onClick={() => inputRef.current?.click()}
          >
            <ImageIcon className="h-8 w-8 text-muted-foreground" aria-hidden />
            <div className="text-sm font-medium text-foreground">
              Drop or paste your death screenshot{max > 1 ? "s" : ""}
            </div>
            <div className="text-xs text-muted-foreground">
              Ctrl+V / Cmd+V after copying a shot, or click to browse. PNG /
              JPEG / WEBP up to {MAX_BYTES / 1024 / 1024} MB. Attach up to {max}{" "}
              — one per death.
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-2"
              onClick={(e) => {
                e.stopPropagation();
                inputRef.current?.click();
              }}
            >
              <Upload className="h-4 w-4" />
              Choose files
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
            {slots.map((slot, i) => (
              <div
                key={slot.key}
                className="group relative overflow-hidden rounded-md border border-border/70 bg-surface-raised/60"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={slot.previewUrl}
                  alt={slot.label}
                  className="h-32 w-full object-cover"
                />
                <button
                  type="button"
                  aria-label={`View ${slot.label}`}
                  onClick={() => openLightboxAt(i)}
                  className="absolute left-1.5 top-1.5 rounded-full bg-black/70 p-1 text-white opacity-0 transition-opacity hover:bg-black/85 group-hover:opacity-100"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${slot.label}`}
                  onClick={slot.onRemove}
                  className="absolute right-1.5 top-1.5 rounded-full bg-black/70 p-1 text-white hover:bg-black/85"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
                <div className="absolute bottom-1 left-1 rounded-sm bg-black/60 px-1.5 py-0.5 font-mono text-[0.6rem] uppercase tracking-widest text-white/90">
                  {slot.kind === "existing" ? "saved" : "new"} · {i + 1}
                </div>
              </div>
            ))}
            {canAddMore ? (
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="flex h-32 w-full flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border/70 bg-surface/50 text-xs text-muted-foreground hover:border-primary/60 hover:text-primary"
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
          Optional — skip if you&apos;re only attaching an OC break video.
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          {currentCount} attached · {remaining} slot{remaining === 1 ? "" : "s"} remaining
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
