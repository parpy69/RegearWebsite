"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Loader2, X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ConfirmRequest {
  title: string;
  message: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "primary";
  onConfirm: () => Promise<unknown> | void;
}

interface Props {
  request: ConfirmRequest | null;
  onClose: () => void;
}

/**
 * Portal-rendered modal for destructive confirmations. Callers use the
 * `useConfirm()` hook so they don't have to manage state — just call
 * `ask({...})` and get a promise-like flow through `onConfirm`.
 */
export function ConfirmDialog({ request, onClose }: Props) {
  const [mounted, setMounted] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (!request) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !pending) onClose();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [request, onClose, pending]);

  if (!mounted || !request) return null;
  const tone = request.tone ?? "danger";
  const confirmLabel = request.confirmLabel ?? "Confirm";
  const cancelLabel = request.cancelLabel ?? "Cancel";

  const confirm = async () => {
    setPending(true);
    try {
      await request.onConfirm();
      onClose();
    } finally {
      setPending(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={pending ? undefined : onClose}
    >
      <div
        className="w-full max-w-md rounded-lg border border-border bg-surface-raised p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div
            className={cn(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
              tone === "danger" ? "bg-red-500/15 text-red-400" : "bg-primary/15 text-primary",
            )}
          >
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="flex-1">
            <h3 className="font-display text-base font-semibold text-foreground">
              {request.title}
            </h3>
            <div className="mt-1 text-sm text-muted-foreground">{request.message}</div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            disabled={pending}
            className="text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            className="inline-flex h-9 items-center rounded-md border border-border bg-surface px-3 text-sm text-foreground transition-colors hover:bg-surface-raised/70 disabled:opacity-40"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={confirm}
            disabled={pending}
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors disabled:opacity-60",
              tone === "danger"
                ? "bg-red-500/90 text-white hover:bg-red-500"
                : "bg-primary text-primary-foreground hover:bg-primary/90",
            )}
          >
            {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * Hook that gives you a stable `ask(req)` and the dialog element to render.
 * Usage:
 *   const confirm = useConfirm();
 *   <>
 *     ...
 *     {confirm.dialog}
 *   </>
 *   ...
 *   onClick={() => confirm.ask({ title, message, onConfirm })}
 */
export function useConfirm() {
  const [request, setRequest] = useState<ConfirmRequest | null>(null);
  const ask = useCallback((r: ConfirmRequest) => setRequest(r), []);
  const close = useCallback(() => setRequest(null), []);
  const dialog = <ConfirmDialog request={request} onClose={close} />;
  return { ask, close, dialog } as const;
}
