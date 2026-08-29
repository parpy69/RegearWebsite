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
import { VideoUpload } from "@/components/regear/video-upload";
import {
  blobUploadsEnabled,
  uploadMediaViaBlob,
} from "@/lib/client-upload";

export interface SubmissionFormInitial {
  id?: string;
  items?: SelectedItem[];
  notes?: string;
  location?: string;
  deathTime?: string;
  existingScreenshots?: ExistingScreenshot[];
  existingVideoUrl?: string | null;
}

interface SubmissionFormProps {
  mode: "create" | "edit";
  categorySlug: string;
  categoryName: string;
  date: string; // YYYY-MM-DD
  threadHref: string; // where to send the user after success
  initial?: SubmissionFormInitial;
}

export function SubmissionForm({
  mode,
  categorySlug,
  categoryName,
  date: initialDate,
  threadHref,
  initial,
}: SubmissionFormProps) {
  const router = useRouter();
  const [date, setDate] = useState(initialDate);
  const [items, setItems] = useState<SelectedItem[]>(initial?.items ?? []);
  const initialExisting = initial?.existingScreenshots ?? [];
  const [screenshots, setScreenshots] = useState<ScreenshotSelection>({
    keepIds: initialExisting.map((e) => e.id),
    newFiles: [],
  });
  const [video, setVideo] = useState<File | null>(null);
  const [videoCleared, setVideoCleared] = useState(false);
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [location, setLocation] = useState(initial?.location ?? "");
  const [deathTime, setDeathTime] = useState(initial?.deathTime ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isEdit = mode === "edit";
  const totalScreenshots = screenshots.keepIds.length + screenshots.newFiles.length;
  const canSubmit = items.length > 0 && totalScreenshots > 0 && Boolean(date);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    if (items.length === 0) {
      setError("Add at least one item before submitting.");
      return;
    }
    if (totalScreenshots === 0) {
      setError("At least one death screenshot is required.");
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
        items: itemsPayload,
        notes: notes.trim() || null,
        location: location.trim() || null,
        deathTime: deathTime.trim() || null,
        keepScreenshotIds: screenshots.keepIds,
      };

      const form = new FormData();
      form.append("metadata", JSON.stringify(isEdit ? metaEdit : metaCreate));
      if (isEdit && videoCleared && !video) form.append("clearVideo", "true");

      const useBlob = blobUploadsEnabled();
      if (useBlob) {
        for (const f of screenshots.newFiles) {
          const url = await uploadMediaViaBlob(f, "screenshots");
          form.append("screenshotUrl", url);
        }
        if (video) {
          const url = await uploadMediaViaBlob(video, "videos");
          form.append("videoUrl", url);
        }
      } else {
        for (const f of screenshots.newFiles) form.append("screenshot", f);
        if (video) form.append("video", video);

        // Without Blob, Vercel serverless caps the request body ~4.5 MB.
        let approxBytes = 0;
        for (const f of screenshots.newFiles) approxBytes += f.size;
        if (video) approxBytes += video.size;
        if (approxBytes > 4 * 1024 * 1024) {
          setError(
            `Upload too large (${(approxBytes / 1024 / 1024).toFixed(1)} MB). Enable Vercel Blob, or compress screenshots under ~4 MB total.`,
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

      // After a day move, land on the destination thread.
      let destHref = threadHref;
      if (isEdit) {
        try {
          const data = (await res.json()) as {
            submission?: {
              regearThread?: { date?: string; category?: { slug?: string } };
            };
          };
          const thread = data.submission?.regearThread;
          const raw = thread?.date;
          const slug = thread?.category?.slug ?? categorySlug;
          if (typeof raw === "string" && slug) {
            const iso = raw.slice(0, 10);
            destHref = `/regear/${slug}/${iso}`;
          } else if (date !== initialDate) {
            destHref = `/regear/${categorySlug}/${date}`;
          }
        } catch {
          if (date !== initialDate) {
            destHref = `/regear/${categorySlug}/${date}`;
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
            <div className="space-y-1.5">
              <Label htmlFor="cta-date">
                CTA day · {categoryName}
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
                Wrong thread? Change the date — this ticket moves to that day&apos;s
                {categoryName} thread.
              </p>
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
            required
            disabled={submitting}
          />
        </CardContent>
      </Card>

      <Card>
        <CardContent className="py-5">
          <VideoUpload
            file={video}
            onFileChange={setVideo}
            existingUrl={initial?.existingVideoUrl ?? null}
            cleared={videoCleared}
            onCleared={setVideoCleared}
            disabled={submitting}
          />
        </CardContent>
      </Card>

      <Card className="overflow-visible">
        <CardContent className="overflow-visible py-5">
          <ItemPicker value={items} onChange={setItems} disabled={submitting} />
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
