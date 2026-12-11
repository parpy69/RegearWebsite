import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireActiveSession } from "@/lib/auth";
import Link from "next/link";
import { canArrangeCta, canEditCta, canViewCta } from "@/lib/cta-comp";
import { listCtaEvents } from "@/lib/cta-events";
import { listCtaPresets } from "@/lib/cta-presets";
import { PageHeader } from "@/components/ui/container";
import { CtaEventList } from "@/components/cta/cta-event-list";

export const metadata: Metadata = { title: "CTA" };
export const dynamic = "force-dynamic";

export default async function CtaPage() {
  const { user } = await requireActiveSession();
  if (!canViewCta(user.role)) notFound();
  const canEdit = canEditCta(user.role);
  const [{ events, hasMore }, presets] = await Promise.all([
    listCtaEvents(),
    canEdit ? listCtaPresets() : Promise.resolve([]),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="CTA masses"
        title="CTA"
        actions={
          canArrangeCta(user.role) ? (
            <Link
              href="/cta/attendance"
              className="inline-flex h-9 items-center gap-2 rounded-md border border-border bg-surface/60 px-3 text-sm text-muted-foreground transition-colors hover:bg-surface-raised/70 hover:text-foreground"
            >
              Attendance
            </Link>
          ) : undefined
        }
        description={
          <>
            Click a CTA and sign up with your role. Add a note with the
            weapon(s) you want to play, e.g. “x GA or x Siegebow”.{" "}
            <strong className="font-semibold text-foreground">
              Running late? Tick “I&apos;ll be late” when you sign up (or later)
              so the caller knows.
            </strong>{" "}
            The comp comes first, so the caller may move you to a different spot
            or role. Once you&apos;re placed, check your spot for the build and
            notes.
          </>
        }
      />
      <CtaEventList
        events={events}
        hasMore={hasMore}
        serverNow={Date.now()}
        presets={presets}
        canEdit={canEdit}
      />
    </div>
  );
}
