"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import type { CtaEventSummary } from "@/lib/cta-comp";

export function CtaEventList({
  events,
  canEdit,
}: {
  events: CtaEventSummary[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    setError(null);
    const res = await fetch("/api/cta", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title, startsAt }),
    });
    const body = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok || !body?.id) {
      setError(body?.error?.message ?? "Could not create the CTA.");
      return;
    }
    router.push(`/comps/${body.id}`);
  }

  return (
    <div className="space-y-6">
      {canEdit ? (
        <form
          onSubmit={onCreate}
          className="surface-panel grid gap-3 p-5 md:grid-cols-[1fr_16rem_auto] md:items-end"
        >
          <div className="space-y-1.5">
            <Label htmlFor="cta-title">New CTA</Label>
            <Input
              id="cta-title"
              value={title}
              maxLength={80}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Saturday ZvZ mass"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cta-time" hint="Optional">
              Time
            </Label>
            <Input
              id="cta-time"
              value={startsAt}
              maxLength={60}
              onChange={(e) => setStartsAt(e.target.value)}
              placeholder="Sat 18:00 UTC"
            />
          </div>
          <Button type="submit" loading={busy} disabled={!title.trim()}>
            <Plus className="h-4 w-4" />
            Create
          </Button>
          {error ? (
            <p className="text-sm text-destructive md:col-span-3">{error}</p>
          ) : null}
        </form>
      ) : null}

      {events.length === 0 ? (
        <div className="surface-panel px-5 py-10 text-center text-sm text-muted-foreground">
          No CTAs yet.
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {events.map((ev) => (
            <li key={ev.id}>
              <Link
                href={`/comps/${ev.id}`}
                className="surface-panel flex h-full flex-col gap-2 p-5 transition-colors hover:border-primary/50"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-display text-lg font-semibold text-foreground">
                    {ev.title}
                  </span>
                  <Badge tone={ev.signupsOpen ? "success" : "muted"}>
                    {ev.signupsOpen ? "Open" : "Closed"}
                  </Badge>
                </div>
                {ev.startsAt ? (
                  <span className="text-sm text-muted-foreground">{ev.startsAt}</span>
                ) : null}
                <span className="mt-auto inline-flex items-center gap-1.5 text-sm text-foreground">
                  <UsersRound className="h-4 w-4 text-primary" />
                  {ev.signupCount} / {ev.slotCount} signed up
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
