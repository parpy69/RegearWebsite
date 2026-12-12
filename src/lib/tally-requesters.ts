import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatDateOnly } from "@/lib/date";
import { dropKey, type DropKey } from "@/lib/tally-drop";
import { submissionDomId } from "@/lib/submission-focus";

/** One approved line behind a tally row: who asked, how many, who approved. */
export interface TallyRequester {
  submissionId: string;
  name: string;
  quantity: number;
  /** APPROVED = not delivered yet, REGEARED = delivered. */
  status: "APPROVED" | "REGEARED";
  approvedBy: string | null;
  /** Thread day, YYYY-MM-DD. */
  dateIso: string;
  /** Thread page for that day, anchored to this submission card. */
  href: string;
}

/**
 * Who is behind each (item, tier) row of a category tally — the same
 * approved + delivered submissions the Approved column counts.
 */
export async function loadCategoryRequesters(
  categorySlug: string,
  opts: { from?: Date; to?: Date } = {},
): Promise<Record<DropKey, TallyRequester[]>> {
  const dateFilter: Prisma.DateTimeFilter = {};
  if (opts.from) dateFilter.gte = opts.from;
  if (opts.to) dateFilter.lte = opts.to;
  const rows = await prisma.submissionItem.findMany({
    where: {
      notReturned: false,
      submission: {
        status: { in: ["APPROVED", "REGEARED"] },
        regearThread: {
          category: { slug: categorySlug },
          ...(opts.from || opts.to ? { date: dateFilter } : {}),
        },
      },
    },
    select: {
      itemId: true,
      tier: true,
      quantity: true,
      submission: {
        select: {
          id: true,
          status: true,
          submitter: { select: { albionName: true } },
          reviewedBy: { select: { albionName: true } },
          regearThread: { select: { date: true } },
        },
      },
    },
  });
  const out: Record<DropKey, TallyRequester[]> = {};
  for (const r of rows) {
    const s = r.submission;
    if (s.status !== "APPROVED" && s.status !== "REGEARED") continue;
    const dateIso = formatDateOnly(s.regearThread.date);
    (out[dropKey(r.itemId, r.tier)] ??= []).push({
      submissionId: s.id,
      name: s.submitter.albionName,
      quantity: r.quantity,
      status: s.status,
      approvedBy: s.reviewedBy?.albionName ?? null,
      dateIso,
      href: `/regear/${categorySlug}/${dateIso}#${submissionDomId(s.id)}`,
    });
  }
  for (const list of Object.values(out)) {
    list.sort(
      (a, b) =>
        a.dateIso.localeCompare(b.dateIso) || a.name.localeCompare(b.name),
    );
  }
  return out;
}
