import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatDateOnly } from "@/lib/date";
import { dropKey, type DropKey } from "@/lib/tally-drop";
import { submissionDomId } from "@/lib/submission-focus";

/** One line behind a tally row: who asked, how many, who approved (if anyone yet). */
export interface TallyRequester {
  submissionId: string;
  name: string;
  quantity: number;
  /** PENDING = still waiting for review, APPROVED = not delivered yet, REGEARED = delivered. */
  status: "PENDING" | "APPROVED" | "REGEARED";
  approvedBy: string | null;
  /** Thread day, YYYY-MM-DD. */
  dateIso: string;
  /** Thread page for that day, anchored to this submission card. */
  href: string;
}

/**
 * Who is behind each (item, tier) row of a category tally: approved and
 * delivered submissions (what the Approved column counts) plus pending ones,
 * so a row with 0 approved still shows whose ticket is waiting.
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
      submission: {
        status: { in: ["PENDING", "APPROVED", "REGEARED"] },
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
    if (s.status !== "PENDING" && s.status !== "APPROVED" && s.status !== "REGEARED")
      continue;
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
