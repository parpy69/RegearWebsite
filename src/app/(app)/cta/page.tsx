import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireActiveSession } from "@/lib/auth";
import Link from "next/link";
import { BarChart3 } from "lucide-react";
import { canArrangeCta, canEditCta, canViewCta } from "@/lib/cta-comp";
import { listCtaEvents } from "@/lib/cta-events";
import { listCtaPresets } from "@/lib/cta-presets";
import { PageHeader } from "@/components/ui/container";
import { CtaEventList } from "@/components/cta/cta-event-list";

export const metadata: Metadata = { title: "CTA" };
export const dynamic = "force-dynamic";

const TIPS = [
  {
    title: "Sign up",
    text: "Click a CTA and sign up with your role. Add a note with the weapon(s) you want to play, e.g. “x GA or x Siegebow”.",
    tone: "border-[#B5D0F7] bg-[#EAF1FD] text-[#0C447C] dark:border-[#2f5185] dark:bg-[#18283f] dark:text-[#bcd6fb]",
  },
  {
    title: "Running late?",
    text: "Tick “I'll be late” when you sign up (or later) so the caller knows.",
    tone: "border-[#F5CE98] bg-[#FDF1E1] text-[#633806] dark:border-[#7d5a2a] dark:bg-[#3a2a14] dark:text-[#fad9a8]",
  },
  {
    title: "The comp comes first",
    text: "The caller may move you to a different spot or role. Once you're placed, check your spot for the build and notes.",
    tone: "border-[#CFC8F5] bg-[#F0EDFD] text-[#3C3489] dark:border-[#5a4b9a] dark:bg-[#2a2145] dark:text-[#d4cbfa]",
  },
];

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
              className="inline-flex h-10 items-center gap-2 rounded-md border border-primary/60 bg-primary/20 px-4 text-sm font-semibold uppercase tracking-wider text-primary transition-colors hover:bg-primary/30"
            >
              <BarChart3 className="h-4 w-4" />
              CTA attendance
            </Link>
          ) : undefined
        }
      />
      <ul className="grid gap-3 md:grid-cols-3">
        {TIPS.map((tip) => (
          <li
            key={tip.title}
            className={`rounded-xl border px-4 py-3 text-sm ${tip.tone}`}
          >
            <p className="font-semibold">{tip.title}</p>
            <p className="mt-0.5">{tip.text}</p>
          </li>
        ))}
      </ul>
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
