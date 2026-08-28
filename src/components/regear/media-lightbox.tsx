"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X, ExternalLink } from "lucide-react";

export type LightboxMedia = { url: string; kind: "image" | "video"; alt?: string };

interface MediaLightboxProps {
  media: LightboxMedia | null;
  onClose: () => void;
}

/**
 * Modal that renders an image or video full-screen, with backdrop dismiss,
 * Escape close, and a fallback "open in new tab" link.
 *
 * Rendered via `createPortal` so it escapes any parent `overflow-hidden`
 * that would otherwise clip it inside a card.
 */
export function MediaLightbox({ media, onClose }: MediaLightboxProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!media) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [media, onClose]);

  if (!mounted || !media) return null;

  const content: ReactNode =
    media.kind === "image" ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={media.url}
        alt={media.alt ?? "Death screenshot"}
        className="max-h-full max-w-full object-contain"
      />
    ) : (
      <video
        src={media.url}
        controls
        autoPlay
        playsInline
        className="max-h-full max-w-full"
      />
    );

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={media.kind === "image" ? "Death screenshot" : "OC break video"}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[92vh] max-w-[92vw] items-center justify-center"
        onClick={(e) => e.stopPropagation()}
      >
        {content}
        <div className="absolute -top-3 right-0 flex translate-x-2 -translate-y-full items-center gap-2 md:top-2 md:translate-x-0 md:translate-y-0">
          <a
            href={media.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-full bg-black/70 px-3 py-1.5 text-xs text-white hover:bg-black/90"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Open in new tab
          </a>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black/90"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * Convenience hook for wiring a lightbox open/close pair without every
 * caller having to manage its own state.
 */
export function useMediaLightbox() {
  const [media, setMedia] = useState<LightboxMedia | null>(null);
  const open = useCallback((m: LightboxMedia) => setMedia(m), []);
  const close = useCallback(() => setMedia(null), []);
  return { media, open, close } as const;
}
