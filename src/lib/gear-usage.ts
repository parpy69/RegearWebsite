import { prisma } from "@/lib/prisma";

export interface GearUsageRole {
  role: string;
  quantity: number;
  requests: number;
  people: number;
}

export interface GearUsageItem {
  itemId: string;
  name: string;
  /** Total pieces approved across every role and tier. */
  quantity: number;
  /** Number of approved submissions that contained this item. */
  requests: number;
  people: number;
  /** Pieces by tier, e.g. { 8: 54, 9: 2 }. */
  tiers: { tier: number; quantity: number }[];
  /** Pieces by role (thread category), biggest first. */
  roles: GearUsageRole[];
}

/**
 * Gear usage for the admin Tally → Usage page: every item that was approved
 * (APPROVED or already delivered/REGEARED) in the optional inclusive date
 * range, with a per-role and per-tier breakdown. Pending and rejected
 * submissions are ignored. Read-only.
 */
export async function gearUsage(
  opts: { from?: Date; to?: Date } = {},
): Promise<GearUsageItem[]> {
  const dateFilter: { gte?: Date; lte?: Date } = {};
  if (opts.from) dateFilter.gte = opts.from;
  if (opts.to) dateFilter.lte = opts.to;
  const hasRange = Boolean(opts.from || opts.to);

  const rows = await prisma.submissionItem.findMany({
    where: {
      submission: {
        status: { in: ["APPROVED", "REGEARED"] },
        ...(hasRange ? { regearThread: { date: dateFilter } } : {}),
      },
    },
    select: {
      itemId: true,
      tier: true,
      quantity: true,
      item: { select: { name: true } },
      submission: {
        select: {
          submitterId: true,
          regearThread: { select: { category: { select: { name: true } } } },
        },
      },
    },
  });

  interface Acc {
    name: string;
    quantity: number;
    requests: number;
    people: Set<string>;
    tiers: Map<number, number>;
    roles: Map<string, { quantity: number; requests: number; people: Set<string> }>;
  }
  const byItem = new Map<string, Acc>();

  for (const r of rows) {
    let acc = byItem.get(r.itemId);
    if (!acc) {
      acc = {
        name: r.item.name,
        quantity: 0,
        requests: 0,
        people: new Set(),
        tiers: new Map(),
        roles: new Map(),
      };
      byItem.set(r.itemId, acc);
    }
    const submitter = r.submission.submitterId;
    const role = r.submission.regearThread.category.name;

    acc.quantity += r.quantity;
    acc.requests += 1;
    acc.people.add(submitter);
    acc.tiers.set(r.tier, (acc.tiers.get(r.tier) ?? 0) + r.quantity);

    const roleAcc = acc.roles.get(role) ?? {
      quantity: 0,
      requests: 0,
      people: new Set<string>(),
    };
    roleAcc.quantity += r.quantity;
    roleAcc.requests += 1;
    roleAcc.people.add(submitter);
    acc.roles.set(role, roleAcc);
  }

  return [...byItem.entries()]
    .map(([itemId, a]) => ({
      itemId,
      name: a.name,
      quantity: a.quantity,
      requests: a.requests,
      people: a.people.size,
      tiers: [...a.tiers.entries()]
        .map(([tier, quantity]) => ({ tier, quantity }))
        .sort((x, y) => y.quantity - x.quantity),
      roles: [...a.roles.entries()]
        .map(([role, v]) => ({
          role,
          quantity: v.quantity,
          requests: v.requests,
          people: v.people.size,
        }))
        .sort((x, y) => y.quantity - x.quantity),
    }))
    .sort((x, y) => y.quantity - x.quantity || x.name.localeCompare(y.name));
}
