"use client";

import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Fixed left-side confirmation toast (ticket moves, combat role changes, …).
 */
export function SideToast({
  eyebrow,
  children,
  onDismiss,
  autoHideMs = 12_000,
}: {
  eyebrow: string;
  children: ReactNode;
  onDismiss: () => void;
  autoHideMs?: number;
}) {
  useEffect(() => {
    const t = window.setTimeout(onDismiss, autoHideMs);
    return () => window.clearTimeout(t);
  }, [onDismiss, autoHideMs]);

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "fixed bottom-6 left-4 z-50 w-[min(22rem,calc(100vw-2rem))]",
        "animate-fade-in rounded-lg border border-primary/50 bg-background/95 p-4 shadow-glow backdrop-blur",
      )}
    >
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-primary">
            {eyebrow}
          </p>
          {children}
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground"
          aria-label="Dismiss"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
