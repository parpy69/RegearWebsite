import { z } from "zod";
import { jsonError, jsonOk, parseJson, withMinRole } from "@/lib/api";
import { isThreadCategorySlug } from "@/lib/category-seeds";
import { parseDateOnly } from "@/lib/date";
import { setThreadLocked, ThreadError } from "@/lib/threads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const threadLockSchema = z.object({
  categorySlug: z
    .string()
    .min(1)
    .refine(isThreadCategorySlug, "Unknown category"),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD")
    .refine((v) => parseDateOnly(v) !== null, "date must be a valid calendar date"),
  isLocked: z.boolean(),
});

/**
 * PATCH /api/regear/threads/lock
 *
 * Officer/admin only. Lock or unlock a category+day thread so members cannot
 * post new submissions (or edit their own) for that day.
 */
export const PATCH = withMinRole("OFFICER", async (req, { session }) => {
  const input = await parseJson(req, threadLockSchema);
  const date = parseDateOnly(input.date);
  if (!date) return jsonError(400, "Invalid date.");

  try {
    const thread = await setThreadLocked({
      categorySlug: input.categorySlug,
      date,
      isLocked: input.isLocked,
      actor: { id: session.user.id, role: session.user.role },
    });
    return jsonOk({ thread });
  } catch (err) {
    if (err instanceof ThreadError) return jsonError(err.status, err.message);
    throw err;
  }
});
