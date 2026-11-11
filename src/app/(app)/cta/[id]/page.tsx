import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireActiveSession } from "@/lib/auth";
import {
  canArrangeCta,
  canEditCta,
  canSeeCtaLog,
  canViewCta,
} from "@/lib/cta-comp";
import { getCtaEventTitle, getCtaEventViewFor } from "@/lib/cta-events";
import { CtaSheet } from "@/components/cta/cta-sheet";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const title = await getCtaEventTitle(id);
  return { title: title ? `${title} · CTA` : "CTA" };
}

export default async function CtaSheetPage({ params }: Props) {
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
      canSeeLog={canSeeCtaLog(user.role)}
    />
  );
}
