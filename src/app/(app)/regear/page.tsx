import type { Metadata } from "next";
import Link from "next/link";
import { requireActiveSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { listCategoriesForUser } from "@/lib/category-access";
import { GUCCI_REGEARS_SLUG } from "@/lib/category-seeds";
import { applyDueThreadAutoLocks, guildToday } from "@/lib/threads";
import { formatDateLong, formatDateOnly } from "@/lib/date";
import { PageHeader } from "@/components/ui/container";
import { Badge } from "@/components/ui/badge";
import { ArrowRight, CalendarDays } from "lucide-react";

export const metadata: Metadata = { title: "Regears" };
export const dynamic = "force-dynamic";

type Palette = {
  /** Light: card fill, border, pill/footer fill, text on pill, role name. */
  l: [string, string, string, string, string];
  /** Dark: same five slots. */
  d: [string, string, string, string, string];
};

const PALETTES: Record<string, Palette> = {
  tank: {
    l: ["#EAF1FD", "#B5D0F7", "#CFE0FA", "#0C447C", "#185FA5"],
    d: ["#18283f", "#2f5185", "#24406b", "#bcd6fb", "#7db2f5"],
  },
  dps: {
    l: ["#FCECEC", "#F2B8B8", "#F7CFCF", "#791F1F", "#A32D2D"],
    d: ["#3a1c20", "#7d3a42", "#5e2a31", "#fbc4c4", "#f58a8a"],
  },
  healer: {
    l: ["#EBF5E1", "#BFDDA0", "#D3EBB8", "#27500A", "#3B6D11"],
    d: ["#1b3324", "#3b6b4a", "#29523a", "#c2ebc9", "#7fd194"],
  },
  support: {
    l: ["#FDF1E1", "#F5CE98", "#FAE0BB", "#633806", "#854F0B"],
    d: ["#3a2a14", "#7d5a2a", "#5e4220", "#fad9a8", "#f2b45e"],
  },
  [GUCCI_REGEARS_SLUG]: {
    l: ["#F0EDFD", "#CFC8F5", "#DDD7F8", "#3C3489", "#534AB7"],
    d: ["#2a2145", "#5a4b9a", "#40336f", "#d4cbfa", "#a99bf5"],
  },
  "runho-bs": {
    l: ["#E1F5F0", "#9FD9CB", "#BDE8DE", "#0B4F44", "#0F6E5E"],
    d: ["#152f2b", "#2f6b60", "#22504a", "#b5ebdf", "#6fd6c1"],
  },
  "rookie-bs": {
    l: ["#FCE8F1", "#F2B2CF", "#F7CCE0", "#72173F", "#A8265F"],
    d: ["#3a1b2b", "#7d3a5c", "#5e2943", "#f9c6dc", "#f58bb9"],
  },
  "akorthus-bs": {
    l: ["#F1F5DC", "#CFDC8A", "#E0EAAE", "#3F4D0B", "#5F7414"],
    d: ["#2a3014", "#5c6b27", "#444f1f", "#dde8a8", "#bcd460"],
  },
  "sankai-bs": {
    l: ["#E0F4F8", "#9ED6E3", "#BDE6EF", "#0C4B5C", "#12708A"],
    d: ["#12303a", "#2a6477", "#1c4a5a", "#b3e4f0", "#66c7de"],
  },
};

/** Admin-created roles (no entry above) get a neutral card. */
const NEUTRAL_PALETTE: Palette = {
  l: ["#F1F0EC", "#D3D1C7", "#E2E0D8", "#444441", "#5F5E5A"],
  d: ["#23262b", "#454b54", "#343942", "#d3d6db", "#b0b5bd"],
};

/** Card rows on the page, top to bottom. Anything not listed goes last. */
const ROWS: string[][] = [
  ["tank", "dps", "healer"],
  ["support", GUCCI_REGEARS_SLUG],
  ["runho-bs", "rookie-bs", "akorthus-bs", "sankai-bs"],
];

/** Thread dates are date-only (midnight UTC), so format them in UTC. */
function formatThreadDate(d: Date | null): string {
  if (!d) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
  }).format(d);
}

function paletteVars(p: Palette): React.CSSProperties {
  return {
    "--bg": p.l[0],
    "--bd": p.l[1],
    "--pl": p.l[2],
    "--tx": p.l[3],
    "--nm": p.l[4],
    "--dbg": p.d[0],
    "--dbd": p.d[1],
    "--dpl": p.d[2],
    "--dtx": p.d[3],
    "--dnm": p.d[4],
  } as React.CSSProperties;
}

export default async function RegearHomePage() {
  const session = await requireActiveSession();
  // After 10:00 UTC, flip yesterday's threads to isLocked via the normal lock fields.
  await applyDueThreadAutoLocks().catch((err) =>
    console.error("[regear] auto-lock failed", err),
  );
  const categories = await listCategoriesForUser({
    userId: session.user.id,
    role: session.user.role,
  });

  // Every card: the last day covered by a drop, and the
  // latest thread day that is fully delivered (has Delivered regears and
  // nothing left Pending/Approved).
  const activity = new Map<
    string,
    { dropped: Date | null; delivered: Date | null; upToDate: boolean }
  >();
  try {
    await Promise.all(
      categories.map(async (c) => {
          const [drop, finished, outstanding] = await Promise.all([
            prisma.tallyDropNotice.findFirst({
              where: { categoryId: c.id },
              orderBy: { postedAt: "desc" },
              select: { toIso: true, postedAt: true },
            }),
            prisma.regearThread.findFirst({
              where: {
                categoryId: c.id,
                submissions: {
                  some: { status: "REGEARED" },
                  none: { status: { in: ["PENDING", "APPROVED"] } },
                },
              },
              orderBy: { date: "desc" },
              select: { date: true },
            }),
            // Gucci Return only: nothing waiting means nothing was asked for
            // since the last delivery, so the card is up to date.
            c.slug === GUCCI_REGEARS_SLUG
              ? prisma.regearSubmission.count({
                  where: {
                    regearThread: { categoryId: c.id },
                    status: { in: ["PENDING", "APPROVED"] },
                  },
                })
              : Promise.resolve(-1),
          ]);
          const dropDay = drop
            ? drop.toIso
              ? new Date(`${drop.toIso}T00:00:00Z`)
              : new Date(
                  Date.UTC(
                    drop.postedAt.getUTCFullYear(),
                    drop.postedAt.getUTCMonth(),
                    drop.postedAt.getUTCDate(),
                  ),
                )
            : null;
          activity.set(c.id, {
            dropped: dropDay,
            delivered: finished?.date ?? null,
            upToDate: outstanding === 0 && finished !== null,
          });
        }),
    );
  } catch (err) {
    console.error("[regear] last drop/delivered lookup failed", err);
    activity.clear();
  }

  const today = guildToday();
  const todayIso = formatDateOnly(today);
  const todayLong = formatDateLong(today);

  // Group the cards into the fixed rows; roles not listed (admin-created
  // ones) go in a last row so nothing disappears.
  const bySlug = new Map(categories.map((c) => [c.slug, c]));
  const placed = new Set<string>();
  const rows: (typeof categories)[] = ROWS.map((slugs) =>
    slugs.flatMap((slug) => {
      const c = bySlug.get(slug);
      if (!c) return [];
      placed.add(slug);
      return [c];
    }),
  ).filter((r) => r.length > 0);
  const rest = categories.filter((c) => !placed.has(c.slug));
  if (rest.length > 0) rows.push(rest);

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Daily threads"
        title="Regear categories"
        description="Pick a category to open today's regear thread. Each thread is a fresh page every day."
        actions={
          <Badge
            tone="primary"
            className="gap-2 px-3.5 py-2 text-sm font-semibold tracking-wide sm:text-base"
          >
            <CalendarDays className="h-4 w-4 sm:h-5 sm:w-5" />
            {todayLong}
          </Badge>
        }
      />

      {categories.length === 0 ? (
        <div className="surface-panel px-6 py-10 text-center">
          <p className="font-display text-lg font-semibold tracking-wide">
            No combat roles assigned
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Ask an officer to give you one or more roles (Tank, DPS, Healer, …)
            on the Users page before you can open regear threads.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {rows.map((row, rowIdx) => (
            <div
              key={rowIdx}
              className={
                row.length > 3
                  ? "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
                  : "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
              }
            >
              {row.map((category) => {
                const palette = PALETTES[category.slug] ?? NEUTRAL_PALETTE;
                const info = activity.get(category.id);
                const href = `/regear/${category.slug}/${todayIso}`;

                return (
                  <Link
                    key={category.id}
                    href={href}
                    className="group focus-visible:outline-none"
                    aria-label={`Open today's ${category.name} thread`}
                  >
                    <div
                      style={paletteVars(palette)}
                      className="flex h-full flex-col gap-3 rounded-2xl border bg-[var(--bg)] border-[var(--bd)] p-5 transition-all group-hover:-translate-y-0.5 group-hover:shadow-md dark:bg-[var(--dbg)] dark:border-[var(--dbd)]"
                    >
                      <div className="flex items-center justify-between">
                        <span className="rounded-full bg-[var(--pl)] px-2.5 py-0.5 text-[0.65rem] font-semibold text-[var(--tx)] dark:bg-[var(--dpl)] dark:text-[var(--dtx)]">
                          Today
                        </span>
                        <span className="font-mono text-[0.7rem] text-muted-foreground">
                          {todayIso.slice(5)}
                        </span>
                      </div>
                      <h2 className="font-display text-2xl font-bold uppercase leading-tight tracking-[0.05em] text-[var(--nm)] dark:text-[var(--dnm)]">
                        {category.name}
                      </h2>
                      {info ? (
                        <div className="space-y-1 text-xs text-muted-foreground">
                          <div className="flex items-center justify-between">
                            <span>Last dropped</span>
                            <span className="rounded bg-white px-2 py-px font-semibold text-[var(--tx)] dark:bg-black/35 dark:text-[var(--dtx)]">
                              {formatThreadDate(info.dropped)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span>Last delivered</span>
                            <span className="rounded bg-white px-2 py-px font-semibold text-[var(--tx)] dark:bg-black/35 dark:text-[var(--dtx)]">
                              {formatThreadDate(info.delivered)}
                            </span>
                          </div>
                          {info.upToDate ? (
                            <p className="pt-0.5 font-medium text-emerald-800 dark:text-emerald-400">
                              Up to date · nothing requested since
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                      <div className="mt-auto flex items-center justify-between rounded-lg bg-[var(--pl)] px-3 py-1.5 text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-[var(--tx)] dark:bg-[var(--dpl)] dark:text-[var(--dtx)]">
                        Open thread
                        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
