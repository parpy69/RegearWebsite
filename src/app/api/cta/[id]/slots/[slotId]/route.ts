import { jsonOk, parseJson } from "@/lib/api";
import { withCta } from "@/lib/cta-api";
import { slotOpSchema } from "@/lib/cta-comp";
import { applyCtaSlotOp, getCtaEventViewFor } from "@/lib/cta-events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; slotId: string }> };

/** ADMIN+: edit one spot (role, label, notes, add/remove an item). */
export const POST = withCta<Ctx>("edit", async (req, { params, session }) => {
  const { id, slotId } = await params;
  const op = await parseJson(req, slotOpSchema);
  await applyCtaSlotOp(id, slotId, op);
  return jsonOk({ event: await getCtaEventViewFor(id, session.user) });
});
