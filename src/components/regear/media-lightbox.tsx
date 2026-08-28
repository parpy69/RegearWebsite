"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X, ExternalLink, ChevronLeft, ChevronRight } from "lucide-react";

export type LightboxMedia = { url: string; kind: "image" | "video"; alt?: string };

interface MediaLightboxProps {
  media: LightboxMedia | null;
  onClose: () => void;
  /** Optional gallery navigation — provide when the current media is part of a series. */
  onPrev?: () => void;
  onNext?: () => void;
  /** Counter shown top-left (e.g. "2 / 5"). Omit to hide. */
  index?: number;
  total?: number;
}

/**
 * Modal that renders an image or video full-screen, with backdrop dismiss,
 * Escape close, arrow-key navigation between items in a gallery, and a
 * fallback "open in new tab" link.
 */
export function MediaLightbox({
  media,
  onClose,
  onPrev,
  onNext,
  index,
  total,
}: MediaLightboxProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!media) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft" && onPrev) onPrev();
      else if (e.key === "ArrowRight" && onNext) onNext();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [media, onClose, onPrev, onNext]);

  if (!mounted || !media) return null;

  // The image/video itself swallows click events so users don't accidentally
  // close the modal while inspecting the media. Everything else in the
  // backdrop — sides, top/bottom padding, empty space around a portrait
  // screenshot — bubbles up to the root and closes.
  const content: ReactNode =
    media.kind === "image" ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={media.url}
        alt={media.alt ?? "Death screenshot"}
        className="max-h-full max-w-full object-contain"
        onClick={(e) => e.stopPropagation()}
      />
    ) : (
      <video
        src={media.url}
        controls
        autoPlay
        playsInline
        className="max-h-full max-w-full"
        onClick={(e) => e.stopPropagation()}
      />
    );

  const showCounter = typeof index === "number" && typeof total === "number" && total > 1;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={media.kind === "image" ? "Death screenshot" : "OC break video"}
      className="fixed inset-0 z-50 flex flex-col bg-black/85 backdrop-blur-sm"
      onClick={onClose}
    >
      {/* Top bar — always inside the viewport, holds counter + actions. */}
      <div
        className="flex items-center justify-between gap-3 px-4 pt-3 pb-1 md:px-6 md:pt-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pointer-events-none min-w-0">
          {showCounter ? (
            <span className="rounded-full bg-black/70 px-3 py-1 font-mono text-xs text-white">
              {(index ?? 0) + 1} / {total}
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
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

      {/* Content stage — image/video is bounded by the flex-1 area so it can
          never overflow past the top bar or the bottom of the viewport. */}
      <div className="relative flex flex-1 items-center justify-center px-4 pb-4 md:px-16 md:pb-8">
        {onPrev ? (
          <button
            type="button"
            aria-label="Previous"
            onClick={(e) => {
              e.stopPropagation();
              onPrev();
            }}
            className="absolute left-2 top-1/2 z-10 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black/90 md:left-4"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        ) : null}
        {onNext ? (
          <button
            type="button"
            aria-label="Next"
            onClick={(e) => {
              e.stopPropagation();
              onNext();
            }}
            className="absolute right-2 top-1/2 z-10 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black/90 md:right-4"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        ) : null}

        <div className="flex h-full max-h-full w-full max-w-[88vw] items-center justify-center">
          {content}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * Convenience hook — supports either a single media open() or a gallery
 * openGallery(items, startIndex). When a gallery is active, `prev`/`next`
 * cycle through its items and the lightbox renders navigation controls.
 */
export function useMediaLightbox() {
  const [gallery, setGallery] = useState<LightboxMedia[] | null>(null);
  const [index, setIndex] = useState(0);

  const open = useCallback((m: LightboxMedia) => {
    setGallery([m]);
    setIndex(0);
  }, []);
  const openGallery = useCallback(
    (items: LightboxMedia[], startIndex = 0) => {
      if (items.length === 0) return;
      setGallery(items);
      setIndex(Math.max(0, Math.min(items.length - 1, startIndex)));
    },
    [],
  );
  const close = useCallback(() => {
    setGallery(null);
    setIndex(0);
  }, []);
  const prev = useCallback(() => {
    setGallery((g) => {
      if (!g || g.length < 2) return g;
      setIndex((i) => (i - 1 + g.length) % g.length);
      return g;
    });
  }, []);
  const next = useCallback(() => {
    setGallery((g) => {
      if (!g || g.length < 2) return g;
      setIndex((i) => (i + 1) % g.length);
      return g;
    });
  }, []);

  const media = gallery && gallery.length > 0 ? gallery[index] : null;
  const total = gallery?.length ?? 0;

  return { media, open, openGallery, close, prev, next, index, total } as const;
}
