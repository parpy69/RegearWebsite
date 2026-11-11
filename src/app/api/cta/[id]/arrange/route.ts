import { z } from "zod";
import { jsonOk, parseJson } from "@/lib/api";
import { withCta } from "@/lib/cta-api";
import { getCtaEventViewFor, leaveCta, moveSignup } from "@/lib/cta-events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("move"),
    userId: z.string().min(1).max(40),
    /** null = back to the sign-up list. */
    toSlotId: z.string().trim().min(1).max(40).nullable(),
  }),
  z.object({
    action: z.literal("remove"),
    userId: z.string().min(1).max(40),
  }),
]);

/** ADMIN+: place / swap / unplace signed-up players, or remove them. */
export const POST = withCta<Ctx>(
  "arrange",
  async (req, { params, session }) => {
    const { id } = await params;
    const body = await parseJson(req, bodySchema);
    if (body.action === "move") {
      await moveSignup(id, body.userId, body.toSlotId, session.user);
    } else {
      await leaveCta(id, body.userId, session.user, { allowEnded: true });
    }
    return jsonOk({ event: await getCtaEventViewFor(id, session.user) });
  },
);
