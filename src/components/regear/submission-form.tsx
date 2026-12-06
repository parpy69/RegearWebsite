"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { ItemPicker, type SelectedItem } from "@/components/regear/item-picker";
import {
  ScreenshotUpload,
  type ExistingScreenshot,
  type ScreenshotSelection,
} from "@/components/regear/screenshot-upload";
import {
  OcBreakUpload,
  type ExistingOcBreak,
  type OcBreakSelection,
} from "@/components/regear/video-upload";
import {
  blobUploadsEnabled,
  uploadMediaViaBlob,
} from "@/lib/client-upload";
import { storeTicketMovedNotice } from "@/lib/ticket-moved-notice";
import {
  NO_TIER_ELIGIBILITY,
  type TierEligibilityGrants,
  hasBsShoeTierException,
  hasT10TierAccess,
  hasBrimstoneT11Access,
  unlocksAllItemTiers,
} from "@/lib/item-tier-locks";
import { withSubmissionFocusHash } from "@/lib/submission-focus";
import { cn } from "@/lib/utils";

export interface SubmissionFormInitial {
  id?: string;
  items?: SelectedItem[];
  notes?: string;
  location?: string;
  deathTime?: string;
  existingScreenshots?: ExistingScreenshot[];
  existingOcBreaks?: ExistingOcBreak[];
  /** @deprecated use existingOcBreaks */
  existingVideoUrl?: string | null;
}

interface SubmissionFormProps {
  mode: "create" | "edit";
  categorySlug: string;
  categoryName: string;
  date: string; // YYYY-MM-DD
  threadHref: string; // where to send the user after success
  /** Officers: keep `#sub-<id>` on save so the thread scrolls back to this card. */
  pinReturnToSubmission?: boolean;
  /** Shown in the “ticket moved” toast when an officer changes CTA day. */
  submitterName?: string;
  /** Runho / Rookie BS — shoes can be T8 or T9. */
  allowBsShoeTiers?: boolean;
  /** Gucci Return — every item unlocked T7–T11. */
  unlockAllTiers?: boolean;
  /** ADMIN/OWNER edit unlock. Combined with Gucci unlock from selected thread. */
  actorUnlocksAllTiers?: boolean;
  /** Submitter's combat-role slugs — used when the officer switches threads. */
  submitterCategorySlugs?: string[];
  /** Officer+ can move the ticket to another category thread. */
  canMoveThread?: boolean;
  /** Threads the officer can move this ticket to (built-in + admin-created). */
  threadOptions?: readonly { slug: string; name: string }[];
  /** Admin-defined tier eligibility of the submitter (tier ceiling / per-item). */
  eligibility?: TierEligibilityGrants;
  initial?: SubmissionFormInitial;
}

export function SubmissionForm({
  mode,
  categorySlug,
  categoryName,
  date: initialDate,
  threadHref,
  pinReturnToSubmission = false,
  submitterName,
  allowBsShoeTiers = false,
  unlockAllTiers = false,
  actorUnlocksAllTiers = false,
  submitterCategorySlugs = [],
  canMoveThread = false,
  threadOptions = [],
  eligibility = NO_TIER_ELIGIBILITY,
  initial,
}: SubmissionFormProps) {
  const router = useRouter();
  const [date, setDate] = useState(initialDate);
  const [threadSlug, setThreadSlug] = useState(categorySlug);
  const [items, setItems] = useState<SelectedItem[]>(initial?.items ?? []);
  const initialExisting = initial?.existingScreenshots ?? [];
  const [screenshots, setScreenshots] = useState<ScreenshotSelection>({
    keepIds: initialExisting.map((e) => e.id),
    newFiles: [],
  });
  const initialOcBreaks: ExistingOcBreak[] =
    initial?.existingOcBreaks ??
    (initial?.existingVideoUrl
      ? [{ id: "legacy", url: initial.existingVideoUrl }]
      : []);
  const [ocBreaks, setOcBreaks] = useState<OcBreakSelection>({
    keepIds: initialOcBreaks.map((e) => e.id),
    newFiles: [],
  });
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [location, setLocation] = useState(initial?.location ?? "");
  const [deathTime, setDeathTime] = useState(initial?.deathTime ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isEdit = mode === "edit";
  const canSubmit = items.length > 0 && Boolean(date);
  const selectedThreadName =
    threadOptions.find((c) => c.slug === threadSlug)?.name ?? categoryName;
  const bsTiers =
    hasBsShoeTierException(submitterCategorySlugs, threadSlug) ||
    allowBsShoeTiers;
  const unlockTiers =
    unlocksAllItemTiers(threadSlug) || unlockAllTiers;
  const hasT10Regear = hasT10TierAccess(submitterCategorySlugs);
  const hasBrimstoneT11 = hasBrimstoneT11Access(submitterCategorySlugs);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    if (items.length === 0) {
      setError("Add at least one item before submitting.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError("Pick a valid CTA day (YYYY-MM-DD).");
      return;
    }

    setSubmitting(true);
    try {
      const itemsPayload = items.map((i) => ({
        itemId: i.itemId,
        tier: i.tier,
        quantity: i.quantity,
      }));
      const metaCreate = {
        categorySlug,
        date,
        items: itemsPayload,
        notes: notes.trim() || null,
        location: location.trim() || null,
        deathTime: deathTime.trim() || null,
      };
      const metaEdit = {
        date,
        categorySlug: canMoveThread ? threadSlug : undefined,
        items: itemsPayload,
        notes: notes.trim() || null,
        location: location.trim() || null,
        deathTime: deathTime.trim() || null,
        keepScreenshotIds: screenshots.keepIds,
        keepOcBreakIds: ocBreaks.keepIds,
      };

      const form = new FormData();
      form.append("metadata", JSON.stringify(isEdit ? metaEdit : metaCreate));

      const useBlob = blobUploadsEnabled();
      if (useBlob) {
        for (const f of screenshots.newFiles) {
          const url = await uploadMediaViaBlob(f, "screenshots");
          form.append("screenshotUrl", url);
        }
        for (const f of ocBreaks.newFiles) {
          const url = await uploadMediaViaBlob(f, "videos");
          form.append("videoUrl", url);
        }
      } else {
        for (const f of screenshots.newFiles) form.append("screenshot", f);
        for (const f of ocBreaks.newFiles) form.append("video", f);

        let approxBytes = 0;
        for (const f of screenshots.newFiles) approxBytes += f.size;
        for (const f of ocBreaks.newFiles) approxBytes += f.size;
        if (approxBytes > 4 * 1024 * 1024) {
          setError(
            `Upload too large (${(approxBytes / 1024 / 1024).toFixed(1)} MB). Enable Vercel Blob, or compress under ~4 MB total.`,
          );
          return;
        }
      }

      const res = await fetch(
        isEdit
          ? `/api/regear/submissions/${initial?.id}`
          : `/api/regear/submissions`,
        {
          method: isEdit ? "PATCH" : "POST",
          body: form,
          credentials: "include",
        },
      );

      if (!res.ok) {
        let msg = "Something went wrong.";
        try {
          const data = (await res.json()) as {
            error?: string | { message?: string };
          };
          if (typeof data.error === "string") msg = data.error;
          else if (data.error?.message) msg = data.error.message;
        } catch {
          /* ignore */
        }
        setError(msg);
        return;
      }

      // After save: members follow the ticket. Officers stay on this day
      // unless they moved the ticket to another category thread.
      let destHref = threadHref;
      if (isEdit) {
        const movedDay = date !== initialDate;
        const movedThread = threadSlug !== categorySlug;
        if (pinReturnToSubmission) {
          if (movedThread && initial?.id) {
            destHref = withSubmissionFocusHash(
              `/regear/${threadSlug}/${date}`,
              initial.id,
            );
          } else if (movedDay && submitterName) {
            storeTicketMovedNotice({
              submitterName,
              fromIso: initialDate,
              toIso: date,
              categoryName,
              createdAt: Date.now(),
            });
            destHref = threadHref.split("#")[0]!;
          }
        } else {
          try {
            const data = (await res.json()) as {
              submission?: {
                id?: string;
                regearThread?: { date?: string; category?: { slug?: string } };
              };
            };
            const thread = data.submission?.regearThread;
            const raw = thread?.date;
            const slug = thread?.category?.slug ?? threadSlug;
            if (typeof raw === "string" && slug) {
              const iso = raw.slice(0, 10);
              destHref = `/regear/${slug}/${iso}`;
            } else if (movedDay || movedThread) {
              destHref = `/regear/${threadSlug}/${date}`;
            }
          } catch {
            if (movedDay || movedThread) {
              destHref = `/regear/${threadSlug}/${date}`;
            }
          }
        }
      }

      router.push(destHref);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <Card>
        <CardContent className="space-y-3 py-4">
          <div className="text-xs uppercase tracking-widest text-muted-foreground">
            {isEdit ? "Editing submission" : "Submitting to"}
          </div>
          {isEdit ? (
            <div className="space-y-4">
              {canMoveThread ? (
                <div className="space-y-1.5">
                  <Label>Thread</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {threadOptions.map((c) => {
                      const active = c.slug === threadSlug;
                      return (
                        <button
                          key={c.slug}
                          type="button"
                          disabled={submitting}
                          onClick={() => setThreadSlug(c.slug)}
                          className={cn(
                            "inline-flex h-9 items-center rounded-md border px-3 text-xs font-semibold uppercase tracking-widest transition-colors",
                            active
                              ? "border-primary bg-primary text-primary-foreground shadow-glow"
                              : "border-border bg-surface/60 text-muted-foreground hover:bg-surface-raised/70 hover:text-foreground",
                            "disabled:cursor-not-allowed disabled:opacity-50",
                          )}
                        >
                          {c.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
              <div className="space-y-1.5">
                <Label htmlFor="cta-date">
                  CTA day · {selectedThreadName}
                </Label>
                <Input
                  id="cta-date"
                  type="date"
                  required
                  disabled={submitting}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="max-w-xs font-mono"
                />
                <p className="text-xs text-muted-foreground">
                  {canMoveThread
                    ? "Wrong thread or day? Switch the category or date — this ticket moves there on save."
                    : `Wrong day? Change the date — this ticket moves to that day’s ${selectedThreadName} thread.`}
                  {pinReturnToSubmission && !canMoveThread
                    ? " You’ll stay on this day’s thread after saving."
                    : ""}
                </p>
              </div>
            </div>
          ) : (
            <div className="text-lg font-semibold text-foreground">
              {categoryName} · {date}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="py-5">
          <ScreenshotUpload
            existing={initialExisting}
            selection={screenshots}
            onChange={setScreenshots}
            required={false}
            disabled={submitting}
          />
        </CardContent>
      </Card>

      <Card>
        <CardContent className="py-5">
          <OcBreakUpload
            existing={initialOcBreaks}
            selection={ocBreaks}
            onChange={setOcBreaks}
            disabled={submitting}
          />
        </CardContent>
      </Card>

      <Card className="overflow-visible">
        <CardContent className="overflow-visible py-5">
          <ItemPicker
            value={items}
            onChange={setItems}
            disabled={submitting}
            allowBsShoeTiers={bsTiers}
            unlockAllTiers={unlockTiers}
            hasT10Regear={hasT10Regear}
            hasBrimstoneT11={hasBrimstoneT11}
            bypassT10Lock={actorUnlocksAllTiers}
            eligibility={eligibility}
            threadSlug={threadSlug}
          />
        </CardContent>
      </Card>

      <Card>
        <CardContent className="grid gap-4 py-5 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="location" hint="Optional">
              Zone / territory
            </Label>
            <Input
              id="location"
              placeholder="e.g. Deepwood Copse"
              maxLength={120}
              disabled={submitting}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="deathTime" hint="Optional">
              Time
            </Label>
            <Input
              id="deathTime"
              placeholder="e.g. 14 UTC"
              maxLength={40}
              disabled={submitting}
              value={deathTime}
              onChange={(e) => setDeathTime(e.target.value)}
            />
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <Label htmlFor="notes" hint="Optional · 2000 chars max">
              Notes
            </Label>
            <Textarea
              id="notes"
              placeholder="Any context an officer should know (build, comp, what happened)"
              maxLength={2000}
              disabled={submitting}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      {error ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      <div className="flex items-center justify-end gap-3">
        <Link
          href={threadHref}
          className="text-sm text-muted-foreground hover:text-foreground"
        >
          Cancel
        </Link>
        <Button type="submit" disabled={!canSubmit} loading={submitting}>
          {isEdit ? "Save changes" : "Submit regear"}
        </Button>
      </div>
    </form>
  );
}
