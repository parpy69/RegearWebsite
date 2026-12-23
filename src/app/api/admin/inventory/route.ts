import { z } from "zod";
import { UserRole } from "@prisma/client";
import { jsonError, jsonOk, parseJson, withMinRole } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { StockError, adjustStock, submitStockLog } from "@/lib/stock";
import { MIN_STOCK_TIER } from "@/lib/stock-log-parse";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("log"),
    kind: z.enum(["COUNT", "RESTOCK"]),
    text: z.string().min(1).max(3_000_000),
    subtractRemovals: z.boolean(),
    /** true = only show what the log contains, save nothing. */
    dryRun: z.boolean(),
  }),
  z.object({
    action: z.literal("adjust"),
    itemId: z.string().min(1),
    tier: z.number().int().min(MIN_STOCK_TIER).max(11),
    amount: z
      .number()
      .int()
      .min(-100_000)
      .max(100_000)
      .refine((n) => n !== 0),
  }),
]);

/** POST /api/admin/inventory. Admin-only: preview/save a chest log, or correct one item. */
export const POST = withMinRole(UserRole.ADMIN, async (req, { session }) => {
  const body = await parseJson(req, bodySchema);
  const actorName = session.user.albionName;
  try {
    if (body.action === "adjust") {
      await adjustStock({
        itemId: body.itemId,
        tier: body.tier,
        amount: body.amount,
        actorName,
      });
      return jsonOk({ ok: true });
    }
    const preview = await submitStockLog({
      kind: body.kind,
      text: body.text,
      subtractRemovals: body.subtractRemovals,
      dryRun: body.dryRun,
      actorName,
    });
    return jsonOk({ ok: true, preview });
  } catch (err) {
    if (err instanceof StockError) return jsonError(400, err.message);
    throw err;
  }
});

const deleteSchema = z.object({ id: z.string().min(1) });

/** DELETE /api/admin/inventory. Admin-only: remove one saved count, restock or correction. */
export const DELETE = withMinRole(UserRole.ADMIN, async (req) => {
  const { id } = await parseJson(req, deleteSchema);
  await prisma.stockLog.deleteMany({ where: { id } });
  return jsonOk({ ok: true });
});
