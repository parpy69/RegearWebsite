import { z } from "zod";
import { jsonOk, parseJson } from "@/lib/api";
import { withCta } from "@/lib/cta-api";
import { getCtaEventView, leaveCta, moveSignup } from "@/lib/cta-events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("move"),
    userId: z.string().min(1).max(40),
    toSlotId: z.string().trim().min(1).max(40),
  }),
  z.object({
    action: z.literal("remove"),
    userId: z.string().min(1).max(40),
  }),
]);

/** OFFICER+: move / swap players between spots, or pull them off the sheet. */
export const POST = withCta<Ctx>("arrange", async (req, { params }) => {
  const { id } = await params;
  const body = await parseJson(req, bodySchema);
  if (body.action === "move") {
    await moveSignup(id, body.userId, body.toSlotId);
  } else {
    await leaveCta(id, body.userId);
  }
  return jsonOk({ event: await getCtaEventView(id) });
});
