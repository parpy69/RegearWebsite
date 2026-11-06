import { z } from "zod";
import { jsonOk, parseJson } from "@/lib/api";
import { withCta } from "@/lib/cta-api";
import { canArrangeCta } from "@/lib/cta-comp";
import { getCtaEventView, leaveCta, signUpForSlot } from "@/lib/cta-events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const bodySchema = z.object({ slotId: z.string().trim().min(1).max(40) });

/** Sign yourself up for a spot (or switch to it). */
export const POST = withCta<Ctx>("view", async (req, { params, session }) => {
  const { id } = await params;
  const { slotId } = await parseJson(req, bodySchema);
  await signUpForSlot(id, session.user.id, slotId, {
    ignoreClosed: canArrangeCta(session.user.role),
  });
  return jsonOk({ event: await getCtaEventView(id) });
});

/** Leave your spot. */
export const DELETE = withCta<Ctx>("view", async (_req, { params, session }) => {
  const { id } = await params;
  await leaveCta(id, session.user.id);
  return jsonOk({ event: await getCtaEventView(id) });
});
