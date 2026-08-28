"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, ShieldCheck, ShieldX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { MediaLightbox } from "@/components/regear/media-lightbox";
import { useConfirm } from "@/components/ui/confirm-dialog";

interface Props {
  request: {
    id: string;
    ignAtRequest: string;
    screenshotUrl: string;
    createdAt: string | Date;
    user: {
      id: string;
      albionName: string;
      role: string;
      status: string;
    };
  };
}

/**
 * Single-row card for /admin/requests.
 *
 * Three actions, each hitting a dedicated API endpoint so the audit log gets
 * clean rows:
 *   - Approve as Member  → PATCH .../approve  { role: "MEMBER" }
 *   - Approve as Officer → PATCH .../approve  { role: "OFFICER" }
 *   - Reject             → PATCH .../reject
 *
 * All three call `router.refresh()` on success so the server component
 * re-fetches and the card disappears from the pending list.
 */
export function MembershipRequestCard({ request }: Props) {
  const router = useRouter();
  const confirm = useConfirm();
  const [busy, setBusy] = useState<"member" | "officer" | "reject" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [, startTransition] = useTransition();

  async function approve(role: "MEMBER" | "OFFICER") {
    setBusy(role === "OFFICER" ? "officer" : "member");
    setError(null);
    try {
      const res = await fetch(
        `/api/admin/membership-requests/${request.id}/approve`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ role }),
        },
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as
          | { error?: { message?: string } }
          | null;
        setError(body?.error?.message ?? "Approval failed");
        setBusy(null);
        return;
      }
      startTransition(() => router.refresh());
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
        `/api/admin/membership-requests/${request.id}/reject`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
        },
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

  const submitted = new Date(request.createdAt).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <>
      <div className="surface-panel space-y-4 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-[0.65rem] uppercase tracking-widest text-muted-foreground">
              Guild membership request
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
                Click to open full-size viewer
              </div>
            </div>
          </button>
        </div>

        {error ? (
          <div className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive">
            {error}
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => approve("MEMBER")}
            disabled={busy !== null}
            className="min-w-[9rem]"
          >
            {busy === "member" ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Approving…
              </>
            ) : (
              <>
                <Check className="mr-2 h-4 w-4" />
                Approve as Member
              </>
            )}
          </Button>
          <Button
            variant="secondary"
            onClick={() => approve("OFFICER")}
            disabled={busy !== null}
            className="min-w-[9rem]"
          >
            {busy === "officer" ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Approving…
              </>
            ) : (
              <>
                <ShieldCheck className="mr-2 h-4 w-4" />
                Approve as Officer
              </>
            )}
          </Button>
          <Button
            variant="destructive"
            onClick={() =>
              confirm.ask({
                title: "Reject verification request?",
                message: `This rejects ${request.ignAtRequest}'s membership request. Their account status stays PENDING so they can submit a fresh request later if the situation changes.`,
                confirmLabel: "Reject",
                tone: "danger",
                onConfirm: reject,
              })
            }
            disabled={busy !== null}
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
