import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  Clock,
  ShieldCheck,
  ShieldX,
  ShieldAlert,
  ShieldOff,
  CheckCircle2,
} from "lucide-react";
import type { UserStatus } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { findLatestForUser } from "@/lib/membership";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { VerificationForm } from "@/components/auth/verification-form";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = { title: "Verify guild membership" };
export const dynamic = "force-dynamic";

/**
 * Landing page for every account that isn't ACTIVE.
 *
 * PENDING users see either the verification form (never submitted, or last
 * request rejected) or a "submitted, waiting for review" panel. Other statuses
 * (SUSPENDED / REJECTED / REMOVED) get terminal-state messaging.
 *
 * Both the edge middleware and `requireActiveSession` funnel non-ACTIVE users
 * here — ACTIVE users get bounced to /regear.
 */
export default async function VerifyPage() {
  const { user } = await requireSession();
  // Re-mint the cookie before bouncing — otherwise a JWT still marked
  // PENDING loops forever against middleware / soft redirects.
  if (user.status === "ACTIVE") {
    redirect("/api/auth/refresh-session?next=/regear");
  }

  const latest =
    user.status === "PENDING" ? await findLatestForUser(user.id) : null;

  const view = pickView(user.status, latest?.status ?? null);

  return (
    <div className="relative isolate flex min-h-[calc(100dvh-4rem)] items-center justify-center px-4 py-16">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-grid-fade opacity-70"
      />
      <div className="w-full max-w-lg">
        <div className="surface-panel space-y-6 p-8 animate-fade-in">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-primary/40 bg-gradient-to-br from-primary/25 to-primary/5 shadow-glow">
            {view.icon}
          </div>

          <div className="space-y-2 text-center">
            <h1 className="font-display text-2xl font-bold tracking-wide">
              {view.title}
            </h1>
            <p className="text-sm text-muted-foreground">{view.description}</p>
          </div>

          <div className="rounded-md border border-border bg-surface/60 p-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-[0.65rem] uppercase tracking-widest text-muted-foreground">
                  In-game name
                </div>
                <div className="mt-0.5 font-mono text-sm text-foreground">
                  {user.albionName}
                </div>
              </div>
              <Badge tone={view.tone}>
                {view.kind === "form" ? "Screenshot needed" : user.status}
              </Badge>
            </div>
          </div>

          {view.kind === "form" ? (
            <VerificationForm
              albionName={user.albionName}
              wasRejected={view.wasRejected}
            />
          ) : null}

          {view.kind === "submitted" && latest ? (
            <div className="rounded-md border border-success/40 bg-success/10 p-4 text-center">
              <p className="text-sm text-success-foreground">
                Your guild membership request has been submitted.
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                An administrator will review your request.
              </p>
              <p className="mt-3 text-[0.7rem] text-muted-foreground">
                Submitted{" "}
                {new Date(latest.createdAt).toLocaleString(undefined, {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              </p>
            </div>
          ) : null}

          <div className="flex flex-col items-center gap-3 pt-2">
            <p className="text-xs text-muted-foreground">
              Signed in as{" "}
              <span className="font-mono text-foreground">
                {user.albionName}
              </span>
            </p>
            <SignOutButton />
          </div>
        </div>
      </div>
    </div>
  );
}

type ViewTone = "warning" | "muted" | "primary" | "success";

type View =
  | {
      kind: "form";
      wasRejected: boolean;
      title: string;
      description: string;
      tone: ViewTone;
      icon: React.ReactNode;
    }
  | {
      kind: "submitted";
      title: string;
      description: string;
      tone: ViewTone;
      icon: React.ReactNode;
    }
  | {
      kind: "info";
      title: string;
      description: string;
      tone: ViewTone;
      icon: React.ReactNode;
    };

function pickView(
  userStatus: UserStatus,
  requestStatus: "PENDING" | "APPROVED" | "REJECTED" | null,
): View {
  if (userStatus === "PENDING") {
    if (!requestStatus || requestStatus === "REJECTED") {
      return {
        kind: "form",
        wasRejected: requestStatus === "REJECTED",
        title: "Verify guild membership",
        description:
          "Upload a screenshot of your character selection screen so an admin can confirm you're in the guild before you get regear access.",
        tone: "warning",
        icon: <Clock className="h-6 w-6 text-primary" />,
      };
    }
    if (requestStatus === "PENDING") {
      return {
        kind: "submitted",
        title: "Waiting for admin review",
        description:
          "Your verification request is queued. Approvals usually happen within a few hours — feel free to check back later.",
        tone: "primary",
        icon: <CheckCircle2 className="h-6 w-6 text-primary" />,
      };
    }
    // APPROVED but user.status still PENDING → admin approved the request but
    // hasn't flipped the user yet. Fall through to "waiting" copy.
    return {
      kind: "info",
      title: "Almost there",
      description:
        "Your request was approved. Access will unlock shortly — try refreshing in a minute.",
      tone: "success",
      icon: <ShieldCheck className="h-6 w-6 text-primary" />,
    };
  }

  if (userStatus === "SUSPENDED") {
    return {
      kind: "info",
      title: "Account suspended",
      description:
        "An officer has temporarily suspended this account. Reach out on Discord if you think this is a mistake.",
      tone: "warning",
      icon: <ShieldAlert className="h-6 w-6 text-primary" />,
    };
  }
  if (userStatus === "REJECTED") {
    return {
      kind: "info",
      title: "Access denied",
      description:
        "Your verification was rejected and this account cannot access regears. Contact an admin on Discord if you believe this was a mistake.",
      tone: "muted",
      icon: <ShieldX className="h-6 w-6 text-primary" />,
    };
  }
  if (userStatus === "REMOVED") {
    return {
      kind: "info",
      title: "Account removed",
      description:
        "This account has been removed from the guild roster and no longer has access.",
      tone: "muted",
      icon: <ShieldOff className="h-6 w-6 text-primary" />,
    };
  }
  // Should not be reachable — ACTIVE was redirected upstream.
  return {
    kind: "info",
    title: "Active",
    description: "You're good to go.",
    tone: "success",
    icon: <ShieldCheck className="h-6 w-6 text-primary" />,
  };
}
