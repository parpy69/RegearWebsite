import { prisma } from "@/lib/prisma";
import { formatDateOnly } from "@/lib/date";
import { submissionDomId } from "@/lib/submission-focus";

export interface DeliveryItem {
  name: string;
  tier: number;
  quantity: number;
}

export interface DeliveryRequest {
  submissionId: string;
  dateIso: string;
  /** Thread page for that day, anchored to this request's card. */
  href: string;
  delivered: boolean;
}

export interface DeliveryPlayer {
  userId: string;
  name: string;
  chest: string | null;
  /** Requests still to deliver (APPROVED). */
  toDeliver: number;
  /** Requests already delivered (REGEARED). */
  deliveredCount: number;
  /** True when the player has requests and every one is delivered. */
  done: boolean;
  /** What to drop in the chest: the undelivered items, or all items once done. */
  items: DeliveryItem[];
  pieces: number;
  requests: DeliveryRequest[];
}

/**
 * Per-player delivery worksheet for one category and an inclusive date range:
 * every APPROVED request (not delivered yet) and every REGEARED one, folded
 * per player with the items to put in their chest. Pending/rejected requests
 * are never included. Read-only.
 */
export async function loadDeliveryList(
  categorySlug: string,
  range: { from: Date; to: Date },
): Promise<DeliveryPlayer[]> {
  const rows = await prisma.regearSubmission.findMany({
    where: {
      status: { in: ["APPROVED", "REGEARED"] },
      regearThread: {
        category: { slug: categorySlug },
        date: { gte: range.from, lte: range.to },
      },
    },
    select: {
      id: true,
      status: true,
      submitter: {
        select: { id: true, albionName: true, chestNumber: true },
      },
      regearThread: { select: { date: true } },
      items: {
        select: { tier: true, quantity: true, item: { select: { name: true } } },
      },
    },
  });

  interface Acc {
    userId: string;
    name: string;
    chest: string | null;
    toDeliver: number;
    deliveredCount: number;
    open: Map<string, DeliveryItem>;
    all: Map<string, DeliveryItem>;
    requests: DeliveryRequest[];
  }
  const byPlayer = new Map<string, Acc>();

  for (const r of rows) {
    const u = r.submitter;
    const acc =
      byPlayer.get(u.id) ??
      ({
        userId: u.id,
        name: u.albionName,
        chest: u.chestNumber ?? null,
        toDeliver: 0,
        deliveredCount: 0,
        open: new Map(),
        all: new Map(),
        requests: [],
      } as Acc);
    byPlayer.set(u.id, acc);

    const delivered = r.status === "REGEARED";
    if (delivered) acc.deliveredCount += 1;
    else acc.toDeliver += 1;

    const dateIso = formatDateOnly(r.regearThread.date);
    acc.requests.push({
      submissionId: r.id,
      dateIso,
      href: `/regear/${categorySlug}/${dateIso}#${submissionDomId(r.id)}`,
      delivered,
    });

    for (const it of r.items) {
      const key = `${it.item.name}#${it.tier}`;
      const add = (m: Map<string, DeliveryItem>) => {
        const cur = m.get(key) ?? { name: it.item.name, tier: it.tier, quantity: 0 };
        cur.quantity += it.quantity;
        m.set(key, cur);
      };
      add(acc.all);
      if (!delivered) add(acc.open);
    }
  }

  const sortItems = (m: Map<string, DeliveryItem>) =>
    [...m.values()].sort(
      (a, b) => b.tier - a.tier || b.quantity - a.quantity || a.name.localeCompare(b.name),
    );

  return [...byPlayer.values()]
    .map((a): DeliveryPlayer => {
      const done = a.toDeliver === 0 && a.deliveredCount > 0;
      const items = sortItems(done ? a.all : a.open);
      return {
        userId: a.userId,
        name: a.name,
        chest: a.chest,
        toDeliver: a.toDeliver,
        deliveredCount: a.deliveredCount,
        done,
        items,
        pieces: items.reduce((n, i) => n + i.quantity, 0),
        requests: a.requests.sort((x, y) => x.dateIso.localeCompare(y.dateIso)),
      };
    })
    .sort(
      (a, b) =>
        Number(a.done) - Number(b.done) ||
        b.pieces - a.pieces ||
        a.name.localeCompare(b.name),
    );
}
