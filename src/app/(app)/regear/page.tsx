import type { Metadata } from "next";
import Link from "next/link";
import { requireActiveSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { listCategoriesForUser } from "@/lib/category-access";
import { GUCCI_REGEARS_SLUG } from "@/lib/category-seeds";
import { applyDueThreadAutoLocks, guildToday } from "@/lib/threads";
import { formatDateLong, formatDateOnly } from "@/lib/date";
import {
  CATEGORY_SEEDS,
  isCustomRoleSlug,
  type CategorySeed,
} from "@/lib/categories";
import { PageHeader } from "@/components/ui/container";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ArrowRight, CalendarDays } from "lucide-react";

export const metadata: Metadata = { title: "Regears" };
export const dynamic = "force-dynamic";

const accentClasses: Record<
  (typeof CATEGORY_SEEDS)[number]["accent"],
  { ring: string; text: string; tint: string }
> = {
  primary: {
    ring: "border-primary/40 hover:border-primary/70",
    text: "text-primary",
    tint: "from-primary/20 via-transparent",
  },
  accent: {
    ring: "border-accent/40 hover:border-accent/70",
    text: "text-accent",
    tint: "from-accent/20 via-transparent",
  },
  success: {
    ring: "border-success/40 hover:border-success/70",
    text: "text-success",
    tint: "from-success/20 via-transparent",
  },
  warning: {
    ring: "border-warning/40 hover:border-warning/70",
    text: "text-warning",
    tint: "from-warning/20 via-transparent",
  },
  destructive: {
    ring: "border-destructive/40 hover:border-destructive/70",
    text: "text-destructive",
    tint: "from-destructive/20 via-transparent",
  },
};

/** Card style for admin-created roles (they have no entry in CATEGORY_SEEDS). */
const CUSTOM_ROLE_CARD_STYLE: CategorySeed = {
  slug: "custom",
  name: "Custom",
  description: "",
  accent: "accent",
};

/** Thread dates are date-only (midnight UTC), so format them in UTC. */
function formatThreadDate(d: Date | null): string {
  if (!d) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(d);
}

function hexAlpha(hex: string, alpha: number): string {
  const a = Math.round(alpha * 255)
    .toString(16)
    .padStart(2, "0");
  return `${hex}${a}`;
}

function resolveCategoryCardStyle(seed: (typeof CATEGORY_SEEDS)[number]) {
  if (seed.color) {
    const c = seed.color;
    return {
      cardClassName: `relative flex h-full flex-col overflow-hidden border-2 transition-all group-hover:-translate-y-0.5 group-hover:shadow-glow`,
      cardStyle: { borderColor: hexAlpha(c, 0.45) } as React.CSSProperties,
      tintStyle: {
        background: `linear-gradient(to bottom right, ${hexAlpha(c, 0.22)}, transparent 70%)`,
      } as React.CSSProperties,
      textStyle: { color: c } as React.CSSProperties,
    };
  }
  const style = accentClasses[seed.accent];
  return {
    cardClassName: `relative flex h-full flex-col overflow-hidden border-2 transition-all group-hover:-translate-y-0.5 group-hover:shadow-glow ${style.ring}`,
    cardStyle: undefined,
    tintStyle: undefined,
    textStyle: undefined,
    textClassName: style.text,
    tintClassName: `pointer-events-none absolute inset-0 -z-10 bg-gradient-to-br ${style.tint} to-transparent opacity-70`,
  };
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
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((category) => {
            const seed =
              CATEGORY_SEEDS.find((s) => s.slug === category.slug) ??
              (isCustomRoleSlug(category.slug)
                ? CUSTOM_ROLE_CARD_STYLE
                : CATEGORY_SEEDS[0]);
            const style = resolveCategoryCardStyle(seed);
            const href = `/regear/${category.slug}/${todayIso}`;

            return (
              <Link
                key={category.id}
                href={href}
                className="group focus-visible:outline-none"
                aria-label={`Open today's ${category.name} thread`}
              >
                <Card className={style.cardClassName} style={style.cardStyle}>
                  {style.tintClassName ? (
                    <div aria-hidden className={style.tintClassName} />
                  ) : (
                    <div
                      aria-hidden
                      className="pointer-events-none absolute inset-0 -z-10 opacity-70"
                      style={style.tintStyle}
                    />
                  )}
                  <div className="flex flex-1 flex-col justify-between gap-6 p-6">
                    <div className="space-y-2">
                      <p className="text-[0.65rem] font-semibold uppercase tracking-[0.3em] text-muted-foreground">
                        Today · {todayIso}
                      </p>
                      <h2
                        className={`font-display text-3xl font-bold uppercase tracking-[0.15em] ${style.textClassName ?? ""}`}
                        style={style.textStyle}
                      >
                        {category.name}
                      </h2>
                      {activity.has(category.id) ? (
                        <div className="space-y-0.5 pt-1 text-xs text-muted-foreground">
                          <p>
                            Last dropped:{" "}
                            <span className="font-medium text-foreground">
                              {formatThreadDate(activity.get(category.id)!.dropped)}
                            </span>
                          </p>
                          <p>
                            Last delivered:{" "}
                            <span className="font-medium text-foreground">
                              {formatThreadDate(activity.get(category.id)!.delivered)}
                            </span>
                          </p>
                          {activity.get(category.id)!.upToDate ? (
                            <p className="font-medium text-emerald-800 dark:text-emerald-400">
                              Up to date · nothing requested since
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs uppercase tracking-widest text-muted-foreground">
                        Open thread
                      </span>
                      <ArrowRight
                        className={`h-5 w-5 transition-transform group-hover:translate-x-1 ${style.textClassName ?? ""}`}
                        style={style.textStyle}
                      />
                    </div>
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
