import type { Metadata } from "next";
import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { env } from "@/lib/env";
import { listCategories } from "@/lib/categories";
import { guildToday } from "@/lib/threads";
import { formatDateLong, formatDateOnly } from "@/lib/date";
import { CATEGORY_SEEDS } from "@/lib/categories";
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

export default async function RegearHomePage() {
  await requireSession();
  const categories = await listCategories();

  const today = guildToday();
  const todayIso = formatDateOnly(today);
  const todayLong = formatDateLong(today);

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow={`Guild time · ${env.GUILD_TIMEZONE}`}
        title="Regear categories"
        description="Pick a category to open today's regear thread. Each thread is a fresh page every day."
        actions={
          <Badge tone="primary" className="text-xs">
            <CalendarDays className="h-3.5 w-3.5" />
            {todayLong}
          </Badge>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {categories.map((category) => {
          const seed =
            CATEGORY_SEEDS.find((s) => s.slug === category.slug) ??
            CATEGORY_SEEDS[0];
          const style = accentClasses[seed.accent];
          const href = `/regear/${category.slug}/${todayIso}`;

          return (
            <Link
              key={category.id}
              href={href}
              className="group focus-visible:outline-none"
              aria-label={`Open today's ${category.name} thread`}
            >
              <Card
                className={`relative flex h-full flex-col overflow-hidden border-2 transition-all group-hover:-translate-y-0.5 group-hover:shadow-glow ${style.ring}`}
              >
                <div
                  aria-hidden
                  className={`pointer-events-none absolute inset-0 -z-10 bg-gradient-to-br ${style.tint} to-transparent opacity-70`}
                />
                <div className="flex flex-1 flex-col justify-between gap-6 p-6">
                  <div className="space-y-2">
                    <p className="text-[0.65rem] font-semibold uppercase tracking-[0.3em] text-muted-foreground">
                      Today · {todayIso}
                    </p>
                    <h2
                      className={`font-display text-3xl font-bold uppercase tracking-[0.15em] ${style.text}`}
                    >
                      {category.name}
                    </h2>
                    {category.description ? (
                      <p className="text-sm text-muted-foreground">
                        {category.description}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs uppercase tracking-widest text-muted-foreground">
                      Open thread
                    </span>
                    <ArrowRight
                      className={`h-5 w-5 transition-transform group-hover:translate-x-1 ${style.text}`}
                    />
                  </div>
                </div>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
