"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Upload, X, Video as VideoIcon, Maximize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/input";
import { MediaLightbox, useMediaLightbox } from "@/components/regear/media-lightbox";
import { VIDEO_MAX_BYTES, VIDEO_MAX_DURATION_SEC } from "@/lib/upload-limits";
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

interface VideoUploadProps {
  file: File | null;
  onFileChange: (file: File | null) => void;
  /**
   * URL of existing video for the submission (edit mode). Ignored when a
   * new `file` is picked. If `cleared` is `true`, we ignore this URL and
   * show the empty state — used to signal "delete the current video".
   */
  existingUrl?: string | null;
  cleared?: boolean;
  onCleared?: (cleared: boolean) => void;
  disabled?: boolean;
}

/**
 * OC-break clip uploader (MP4 / WEBM / GIF).
 *
 * Client-side guards:
 *   - MIME must be MP4, WEBM, or GIF
 *   - Size ≤ 50 MB
 *   - Duration ≤ 10 s for real videos (GIFs skip duration check)
 */
export function VideoUpload({
  file,
  onFileChange,
  existingUrl,
  cleared,
  onCleared,
  disabled,
}: VideoUploadProps) {
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [validating, setValidating] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const lightbox = useMediaLightbox();

  const previewIsGif =
    (file ? isGifFile(file) : false) ||
    (!file && existingUrl && !cleared ? isGifUrl(existingUrl) : false);

  useEffect(() => {
    if (file) {
      const url = URL.createObjectURL(file);
      setPreview(url);
      return () => URL.revokeObjectURL(url);
    }
    setPreview(cleared ? null : existingUrl ?? null);
  }, [file, existingUrl, cleared]);

  const validate = useCallback((f: File): string | null => {
    const okType =
      (ACCEPTED as readonly string[]).includes(f.type) ||
      (!f.type && /\.gif$/i.test(f.name));
    if (!okType) return "Only MP4, WEBM, or GIF are allowed.";
    if (f.size > MAX_BYTES) return `File too large (max ${MAX_BYTES / 1024 / 1024} MB).`;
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
        // Some browsers return Infinity for streams they can't seek — treat
        // that as unreadable rather than a hard fail.
        if (!Number.isFinite(d)) reject(new Error("unreadable duration"));
        else resolve(d);
      };
      video.onerror = () => {
        cleanup();
        reject(new Error("unreadable duration"));
      };
    });
  }, []);

  const handleFile = useCallback(
    async (f: File | null) => {
      setError(null);
      if (!f) {
        onFileChange(null);
        return;
      }
      const err = validate(f);
      if (err) {
        setError(err);
        return;
      }
      // GIFs have no reliable HTMLMediaElement duration — skip the 10s check.
      if (!isGifFile(f)) {
        setValidating(true);
        try {
          const duration = await readDuration(f);
          if (duration > MAX_DURATION_SEC + 0.25) {
            setError(
              `Video is ${duration.toFixed(1)} s long — max ${MAX_DURATION_SEC} s.`,
            );
            return;
          }
        } catch {
          setError(null);
        } finally {
          setValidating(false);
        }
      }
      onCleared?.(false);
      onFileChange(f);
    },
    [onFileChange, onCleared, readDuration, validate],
  );

  const showEmpty = !preview;

  return (
    <div className="space-y-2">
      <Label htmlFor="video" hint="MP4 / WEBM / GIF · ≤10 s (video) · ≤50 MB · Optional">
        OC break clip
      </Label>
      <div
        className={cn(
          "relative flex flex-col items-center justify-center overflow-hidden rounded-md border border-dashed transition-colors",
          "min-h-[180px] cursor-pointer bg-surface/40",
          dragOver
            ? "border-primary/70 bg-primary/5"
            : "border-border hover:border-primary/50 hover:bg-surface/70",
          disabled && "pointer-events-none opacity-60",
        )}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f) void handleFile(f);
        }}
      >
        <input
          ref={inputRef}
          id="video"
          type="file"
          accept={[...ACCEPTED, ".gif"].join(",")}
          disabled={disabled}
          className="sr-only"
          onChange={(e) => void handleFile(e.target.files?.[0] ?? null)}
        />
        {showEmpty ? (
          <div className="flex flex-col items-center gap-2 px-6 py-8 text-center">
            <VideoIcon className="h-8 w-8 text-muted-foreground" aria-hidden />
            <div className="text-sm font-medium text-foreground">
              Add an OC break clip (optional)
            </div>
            <div className="text-xs text-muted-foreground">
              GIF, MP4, or WEBM · videos up to 10 seconds · max 50 MB.
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-2"
              loading={validating}
              onClick={(e) => {
                e.stopPropagation();
                inputRef.current?.click();
              }}
            >
              <Upload className="h-4 w-4" />
              Choose file
            </Button>
          </div>
        ) : (
          <>
            {previewIsGif ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={preview!}
                alt="OC break GIF preview"
                className="max-h-[320px] w-full object-contain bg-black"
              />
            ) : (
              <video
                src={preview!}
                controls
                playsInline
                className="max-h-[320px] w-full bg-black"
              />
            )}
            <button
              type="button"
              aria-label="View full size"
              onClick={(e) => {
                e.stopPropagation();
                lightbox.open({
                  url: preview!,
                  kind: previewIsGif ? "image" : "video",
                });
              }}
              className="absolute left-2 top-2 rounded-full bg-black/70 p-1.5 text-white hover:bg-black/85"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (file) {
                  onFileChange(null);
                  if (inputRef.current) inputRef.current.value = "";
                } else {
                  onCleared?.(true);
                }
              }}
              aria-label="Remove clip"
              className="absolute right-2 top-2 rounded-full bg-black/70 p-1.5 text-white hover:bg-black/85"
            >
              <X className="h-4 w-4" />
            </button>
          </>
        )}
      </div>
      {error ? (
        <p className="text-xs text-destructive">{error}</p>
      ) : file ? (
        <p className="text-xs text-muted-foreground">
          {file.name} · {(file.size / 1024 / 1024).toFixed(2)} MB
        </p>
      ) : existingUrl && !cleared ? (
        <p className="text-xs text-muted-foreground">
          Existing clip kept. Choose a new file to replace, or remove it.
        </p>
      ) : cleared ? (
        <p className="text-xs text-warning">
          Existing clip will be removed on save.
        </p>
      ) : null}
      <MediaLightbox media={lightbox.media} onClose={lightbox.close} />
    </div>
  );
}
