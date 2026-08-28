"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Upload, X, ImageIcon, Maximize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/input";
import { MediaLightbox, useMediaLightbox } from "@/components/regear/media-lightbox";
import { cn } from "@/lib/utils";

const ACCEPTED = ["image/png", "image/jpeg", "image/webp"] as const;
const MAX_BYTES = 10 * 1024 * 1024;

interface ScreenshotUploadProps {
  /** File chosen by the user (null if none / cleared). */
  file: File | null;
  onFileChange: (file: File | null) => void;
  /** URL of the existing screenshot (edit mode) — shown when no new file is picked. */
  existingUrl?: string | null;
  disabled?: boolean;
  required?: boolean;
}

export function ScreenshotUpload({
  file,
  onFileChange,
  existingUrl,
  disabled,
  required = true,
}: ScreenshotUploadProps) {
  const [preview, setPreview] = useState<string | null>(existingUrl ?? null);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const lightbox = useMediaLightbox();

  useEffect(() => {
    if (file) {
      const url = URL.createObjectURL(file);
      setPreview(url);
      return () => URL.revokeObjectURL(url);
    }
    setPreview(existingUrl ?? null);
  }, [file, existingUrl]);

  const validate = useCallback((f: File): string | null => {
    if (!(ACCEPTED as readonly string[]).includes(f.type))
      return "Only PNG, JPEG or WEBP images are allowed.";
    if (f.size > MAX_BYTES) return `Image too large (max ${MAX_BYTES / 1024 / 1024} MB).`;
    if (f.size <= 0) return "Image is empty.";
    return null;
  }, []);

  const handleFile = useCallback(
    (f: File | null) => {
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
      onFileChange(f);
    },
    [onFileChange, validate],
  );

  return (
    <div className="space-y-2">
      <Label htmlFor="screenshot" hint="PNG / JPEG / WEBP · max 10 MB">
        Death screenshot{required ? " *" : ""}
      </Label>
      <div
        className={cn(
          "relative flex flex-col items-center justify-center overflow-hidden rounded-md border border-dashed transition-colors",
          "min-h-[220px] cursor-pointer bg-surface/40",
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
          if (f) handleFile(f);
        }}
      >
        <input
          ref={inputRef}
          id="screenshot"
          type="file"
          accept={ACCEPTED.join(",")}
          disabled={disabled}
          className="sr-only"
          onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
        />
        {preview ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={preview}
              alt="Death screenshot preview"
              className="max-h-[360px] w-full object-contain"
            />
            <button
              type="button"
              aria-label="View full size"
              onClick={(e) => {
                e.stopPropagation();
                lightbox.open({ url: preview, kind: "image", alt: "Death screenshot" });
              }}
              className="absolute left-2 top-2 rounded-full bg-black/70 p-1.5 text-white hover:bg-black/85"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleFile(null);
                if (inputRef.current) inputRef.current.value = "";
              }}
              aria-label="Remove screenshot"
              className="absolute right-2 top-2 rounded-full bg-black/70 p-1.5 text-white hover:bg-black/85"
            >
              <X className="h-4 w-4" />
            </button>
          </>
        ) : (
          <div className="flex flex-col items-center gap-2 px-6 py-8 text-center">
            <ImageIcon className="h-8 w-8 text-muted-foreground" aria-hidden />
            <div className="text-sm font-medium text-foreground">
              Drop your death screenshot here
            </div>
            <div className="text-xs text-muted-foreground">
              or click to browse. PNG / JPEG / WEBP up to 10 MB.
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
              Choose file
            </Button>
          </div>
        )}
      </div>
      {error ? (
        <p className="text-xs text-destructive">{error}</p>
      ) : file ? (
        <p className="text-xs text-muted-foreground">
          {file.name} · {(file.size / 1024).toFixed(0)} KB
        </p>
      ) : existingUrl ? (
        <p className="text-xs text-muted-foreground">
          Existing screenshot kept. Choose a new file to replace it.
        </p>
      ) : null}
      <MediaLightbox media={lightbox.media} onClose={lightbox.close} />
    </div>
  );
}
