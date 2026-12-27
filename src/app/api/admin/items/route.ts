import { z } from "zod";
import { UserRole } from "@prisma/client";
import { jsonError, jsonOk, parseJson, withMinRole } from "@/lib/api";
import {
  CatalogError,
  addCatalogItem,
  setCatalogItemRemoved,
} from "@/lib/item-catalog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function run(action: () => Promise<void>) {
  try {
    await action();
    return jsonOk({ ok: true });
  } catch (err) {
    if (err instanceof CatalogError) return jsonError(400, err.message);
    throw err;
  }
}

const addSchema = z.object({
  name: z.string().max(60),
  group: z.string().max(20),
  tiers: z.array(z.number().int()).max(5),
  gameName: z.string().max(60).optional(),
});

/** POST /api/admin/items. Admin-only: add an item to the regear list. */
export const POST = withMinRole(UserRole.ADMIN, async (req) => {
  const body = await parseJson(req, addSchema);
  return run(() => addCatalogItem(body));
});

const removeSchema = z.object({ id: z.string().min(1), removed: z.boolean() });

/** PATCH /api/admin/items. Admin-only: remove an item from the list, or put it back. */
export const PATCH = withMinRole(UserRole.ADMIN, async (req) => {
  const body = await parseJson(req, removeSchema);
  return run(() => setCatalogItemRemoved(body.id, body.removed));
});
