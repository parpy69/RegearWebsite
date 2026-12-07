import { z } from "zod";
import { UserRole } from "@prisma/client";
import { jsonError, jsonOk, parseJson, withMinRole } from "@/lib/api";
import { runChestSync } from "@/lib/chest-sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const bodySchema = z.object({ apply: z.boolean() });

/**
 * POST /api/officer/chests/sync
 * Body: { apply: false } → preview the changes the sheet would make.
 *       { apply: true }  → write them (also switches on the automatic sync).
 */
export const POST = withMinRole(UserRole.OFFICER, async (req) => {
  const { apply } = await parseJson(req, bodySchema);
  try {
    const result = await runChestSync({ apply });
    return jsonOk({ result });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("[chest-sync] manual run failed", err);
    return jsonError(500, "Chest sync failed. Is the ChestSyncState table created?");
  }
});
