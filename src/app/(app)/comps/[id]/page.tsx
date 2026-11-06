import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireActiveSession } from "@/lib/auth";
import { canArrangeCta, canEditCta, canViewCta } from "@/lib/cta-comp";
import { getCtaEventViewFor } from "@/lib/cta-events";
import { CtaSheet } from "@/components/cta/cta-sheet";

export const metadata: Metadata = { title: "Comp sign-up" };
export const dynamic = "force-dynamic";

export default async function CompSheetPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { user } = await requireActiveSession();
  if (!canViewCta(user.role)) notFound();
  const { id } = await params;
  const event = await getCtaEventViewFor(id, user);
  if (!event) notFound();

  return (
    <CtaSheet
      initial={event}
      me={{ id: user.id, albionName: user.albionName }}
      canArrange={canArrangeCta(user.role)}
      canEdit={canEditCta(user.role)}
    />
  );
}
