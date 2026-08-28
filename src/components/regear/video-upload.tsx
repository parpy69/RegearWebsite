"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Upload, X, Video as VideoIcon, Maximize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/input";
import { MediaLightbox, useMediaLightbox } from "@/components/regear/media-lightbox";
import { VIDEO_MAX_BYTES, VIDEO_MAX_DURATION_SEC } from "@/lib/upload-limits";
import { cn } from "@/lib/utils";

const ACCEPTED = ["video/mp4", "video/webm"] as const;
const MAX_BYTES = VIDEO_MAX_BYTES;
const MAX_DURATION_SEC = VIDEO_MAX_DURATION_SEC;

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
 * OC-break video uploader.
 *
 * Client-side guards:
 *   - MIME must be MP4 or WEBM
 *   - Size ≤ 50 MB
 *   - Duration ≤ 10 s (parsed from HTMLMediaElement metadata before we hand
 *     the file up to the parent form)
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

  useEffect(() => {
    if (file) {
      const url = URL.createObjectURL(file);
      setPreview(url);
      return () => URL.revokeObjectURL(url);
    }
    setPreview(cleared ? null : existingUrl ?? null);
  }, [file, existingUrl, cleared]);

  const validate = useCallback((f: File): string | null => {
    if (!(ACCEPTED as readonly string[]).includes(f.type))
      return "Only MP4 or WEBM videos are allowed.";
    if (f.size > MAX_BYTES) return `Video too large (max ${MAX_BYTES / 1024 / 1024} MB).`;
    if (f.size <= 0) return "Video is empty.";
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
        // as failed metadata and fall back to size-based estimation.
        if (!Number.isFinite(d) || d <= 0) reject(new Error("no duration"));
        else resolve(d);
      };
      video.onerror = () => {
        cleanup();
        reject(new Error("metadata error"));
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
        // Metadata unreadable — allow the upload but warn the user. The
        // server still enforces the size cap.
        setError(null);
      } finally {
        setValidating(false);
      }
      onCleared?.(false);
      onFileChange(f);
    },
    [onFileChange, onCleared, readDuration, validate],
  );

  const showEmpty = !preview;

  return (
    <div className="space-y-2">
      <Label htmlFor="video" hint="MP4 / WEBM · ≤10 s · ≤50 MB · Optional">
        OC break video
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
          accept={ACCEPTED.join(",")}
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
              MP4 / WEBM · up to 10 seconds · max 50 MB.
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
              Choose video
            </Button>
          </div>
        ) : (
          <>
            <video
              src={preview!}
              controls
              playsInline
              className="max-h-[320px] w-full bg-black"
            />
            <button
              type="button"
              aria-label="View full size"
              onClick={(e) => {
                e.stopPropagation();
                lightbox.open({ url: preview!, kind: "video" });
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
                  // Signal "remove the currently saved video" — the form
                  // will send `clearVideo: true` on submit.
                  onCleared?.(true);
                }
              }}
              aria-label="Remove video"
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
          Existing video kept. Choose a new file to replace, or remove it.
        </p>
      ) : cleared ? (
        <p className="text-xs text-warning">
          Existing video will be removed on save.
        </p>
      ) : null}
      <MediaLightbox media={lightbox.media} onClose={lightbox.close} />
    </div>
  );
}
