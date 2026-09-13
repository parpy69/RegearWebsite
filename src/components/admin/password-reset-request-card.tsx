"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, KeyRound, Loader2, ShieldX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { MediaLightbox } from "@/components/regear/media-lightbox";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { formatResetCode } from "@/lib/password-reset-code";

interface Props {
  request: {
    id: string;
    ignAtRequest: string;
    screenshotUrl: string;
    note: string | null;
    createdAt: string | Date;
    user: {
      id: string;
      albionName: string;
      role: string;
      status: string;
    };
  };
  canAct: boolean;
  blockedReason?: string;
}

export function PasswordResetRequestCard({
  request,
  canAct,
  blockedReason,
}: Props) {
  const router = useRouter();
  const confirm = useConfirm();
  const [busy, setBusy] = useState<"approve" | "reject" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [issued, setIssued] = useState<{
    code: string;
    expiresAt: string;
    ign: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [, startTransition] = useTransition();

  async function approve() {
    setBusy("approve");
    setError(null);
    try {
      const res = await fetch(
        `/api/admin/password-reset-requests/${request.id}/approve`,
        { method: "PATCH" },
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as
          | { error?: { message?: string } }
          | null;
        setError(body?.error?.message ?? "Approval failed");
        setBusy(null);
        return;
      }
      const data = (await res.json()) as {
        code: string;
        expiresAt: string;
        ign: string;
      };
      setIssued(data);
      setBusy(null);
    } catch {
      setError("Network error");
      setBusy(null);
    }
  }

  async function reject() {
    setBusy("reject");
    setError(null);
    try {
      const res = await fetch(
        `/api/admin/password-reset-requests/${request.id}/reject`,
        { method: "PATCH" },
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as
          | { error?: { message?: string } }
          | null;
        setError(body?.error?.message ?? "Rejection failed");
        setBusy(null);
        return;
      }
      startTransition(() => router.refresh());
    } catch {
      setError("Network error");
      setBusy(null);
    }
  }

  async function copyCode() {
    if (!issued) return;
    try {
      await navigator.clipboard.writeText(formatResetCode(issued.code));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  const submitted = new Date(request.createdAt).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

  if (issued) {
    const expires = new Date(issued.expiresAt).toLocaleString(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    });
    return (
      <div className="surface-panel space-y-4 border-primary/40 p-6">
        <div className="flex items-start gap-3">
          <KeyRound className="mt-0.5 h-5 w-5 text-primary" />
          <div>
            <h3 className="font-display text-xl font-semibold">
              DM this code to {issued.ign}
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              One-time. Expires {expires}. You will not see it again.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <code className="rounded-md border border-border bg-surface/80 px-3 py-2 font-mono text-lg tracking-[0.2em]">
            {formatResetCode(issued.code)}
          </code>
          <Button type="button" variant="secondary" onClick={copyCode}>
            {copied ? (
              <>
                <Check className="mr-2 h-4 w-4" />
                Copied
              </>
            ) : (
              <>
                <Copy className="mr-2 h-4 w-4" />
                Copy
              </>
            )}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Tell them to open /reset, enter their IGN + this code, and pick a
          new password. You never set or see their password.
        </p>
        <Button
          type="button"
          onClick={() => startTransition(() => router.refresh())}
        >
          Done
        </Button>
      </div>
    );
  }

  return (
    <>
      <div className="surface-panel space-y-4 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-[0.65rem] uppercase tracking-widest text-muted-foreground">
              Password reset request
            </div>
            <h3 className="mt-1 font-display text-xl font-semibold">
              {request.ignAtRequest}
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Submitted {submitted}
            </p>
            {request.user.albionName !== request.ignAtRequest ? (
              <p className="mt-1 text-[0.7rem] text-warning">
                Account IGN is now{" "}
                <span className="font-mono">{request.user.albionName}</span>
              </p>
            ) : null}
          </div>
          <div className="flex items-center gap-1.5">
            <Badge tone="muted">{request.user.role}</Badge>
            <Badge tone="warning">{request.user.status}</Badge>
          </div>
        </div>

        <div className="rounded-md border border-border bg-surface/50 p-3">
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            className="group flex w-full items-center gap-3 text-left"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={request.screenshotUrl}
              alt="Character selection screenshot"
              className="h-16 w-24 rounded border border-border object-cover"
            />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium">
                View character selection screenshot
              </div>
              <div className="text-xs text-muted-foreground">
                Confirm this IGN matches the account before issuing a code
              </div>
            </div>
          </button>
        </div>

        {request.note ? (
          <p className="rounded-md border border-border bg-surface/40 px-3 py-2 text-sm">
            <span className="text-[0.65rem] uppercase tracking-widest text-muted-foreground">
              Note
            </span>
            <span className="mt-1 block">{request.note}</span>
          </p>
        ) : null}

        {error ? (
          <div className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive">
            {error}
          </div>
        ) : null}

        {!canAct && blockedReason ? (
          <p className="text-xs text-warning">{blockedReason}</p>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button
            onClick={approve}
            disabled={busy !== null || !canAct}
            className="min-w-[9rem]"
          >
            {busy === "approve" ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Approving…
              </>
            ) : (
              <>
                <KeyRound className="mr-2 h-4 w-4" />
                Approve & issue code
              </>
            )}
          </Button>
          <Button
            variant="destructive"
            onClick={() =>
              confirm.ask({
                title: "Reject password reset?",
                message: `This rejects ${request.ignAtRequest}'s reset request. They can submit again later.`,
                confirmLabel: "Reject",
                tone: "danger",
                onConfirm: reject,
              })
            }
            disabled={busy !== null || !canAct}
          >
            <ShieldX className="mr-2 h-4 w-4" />
            Reject
          </Button>
        </div>
      </div>

      {lightboxOpen ? (
        <MediaLightbox
          media={{
            kind: "image",
            url: request.screenshotUrl,
            alt: request.ignAtRequest,
          }}
          onClose={() => setLightboxOpen(false)}
        />
      ) : null}

      {confirm.dialog}
    </>
  );
}
