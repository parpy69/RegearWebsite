import { prisma } from "@/lib/prisma";
import { GUCCI_REGEARS_SLUG } from "@/lib/category-seeds";

export interface DeathUsageRole {
  role: string;
  requests: number;
  /** Requests that have an OC Break video attached. */
  ocBreak: number;
  rejected: number;
  players: number;
}

export interface DeathUsage {
  roles: DeathUsageRole[];
  totalRequests: number;
  totalOcBreak: number;
}

/**
 * Death-regear request analysis for the admin Tally → Usage → Deaths view:
 * requests per role and how many of them carry an OC Break video. Every
 * submitted request counts (rejected ones are tallied separately per role).
 * Gucci Return is excluded — it is an item-return flow, not a death. Read-only.
 */
export async function deathUsage(
  opts: { from?: Date; to?: Date } = {},
): Promise<DeathUsage> {
  const dateFilter: { gte?: Date; lte?: Date } = {};
  if (opts.from) dateFilter.gte = opts.from;
  if (opts.to) dateFilter.lte = opts.to;
  const hasRange = Boolean(opts.from || opts.to);

  const rows = await prisma.regearSubmission.findMany({
    where: {
      regearThread: {
        category: { slug: { not: GUCCI_REGEARS_SLUG } },
        ...(hasRange ? { date: dateFilter } : {}),
      },
    },
    select: {
      status: true,
      ocBreakVideoUrl: true,
      submitterId: true,
      regearThread: { select: { category: { select: { name: true } } } },
    },
  });

  const byRole = new Map<
    string,
    { requests: number; ocBreak: number; rejected: number; players: Set<string> }
  >();
  for (const r of rows) {
    const role = r.regearThread.category.name;
    const acc = byRole.get(role) ?? {
      requests: 0,
      ocBreak: 0,
      rejected: 0,
      players: new Set<string>(),
    };
    acc.requests += 1;
    if (r.ocBreakVideoUrl && r.ocBreakVideoUrl.trim() !== "") acc.ocBreak += 1;
    if (r.status === "REJECTED") acc.rejected += 1;
    acc.players.add(r.submitterId);
    byRole.set(role, acc);
  }

  const roles = [...byRole.entries()]
    .map(([role, v]) => ({
      role,
      requests: v.requests,
      ocBreak: v.ocBreak,
      rejected: v.rejected,
      players: v.players.size,
    }))
    .sort((a, b) => b.requests - a.requests || a.role.localeCompare(b.role));

  return {
    roles,
    totalRequests: roles.reduce((n, r) => n + r.requests, 0),
    totalOcBreak: roles.reduce((n, r) => n + r.ocBreak, 0),
  };
}
