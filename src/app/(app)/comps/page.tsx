import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireActiveSession } from "@/lib/auth";
import { canEditCta, canViewCta } from "@/lib/cta-comp";
import { listCtaEvents } from "@/lib/cta-events";
import { listCtaPresets } from "@/lib/cta-presets";
import { PageHeader } from "@/components/ui/container";
import { CtaEventList } from "@/components/cta/cta-event-list";

export const metadata: Metadata = { title: "Comps" };
export const dynamic = "force-dynamic";

export default async function CompsPage() {
  const { user } = await requireActiveSession();
  if (!canViewCta(user.role)) notFound();
  const canEdit = canEditCta(user.role);
  const [events, presets] = await Promise.all([
    listCtaEvents(),
    canEdit ? listCtaPresets() : Promise.resolve([]),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="CTA masses"
        title="Comps"
        description="Party sign-up sheets. Pick a spot that matches your role and bring the build listed on it."
      />
      <CtaEventList events={events} presets={presets} canEdit={canEdit} />
    </div>
  );
}
