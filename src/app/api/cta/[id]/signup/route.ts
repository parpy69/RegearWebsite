import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api";
import { withCta } from "@/lib/cta-api";
import {
  SIGNUP_NOTE_MAX,
  canArrangeCta,
  signupRoleSchema,
} from "@/lib/cta-comp";
import { getCtaEventViewFor, leaveCta, signUpForCta } from "@/lib/cta-events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const bodySchema = z
  .object({
    role: signupRoleSchema.nullable().optional(),
    note: z
      .string()
      .trim()
      .max(SIGNUP_NOTE_MAX)
      .transform((s) => s.replace(/\s+/g, " "))
      .optional(),
    late: z.boolean().optional(),
  })
  .default({});

/** Join the sign-up list (or change role / note / late). Spots are assigned by staff. */
export const POST = withCta<Ctx>("view", async (req, { params, session }) => {
  const { id } = await params;
  const parsed = bodySchema.safeParse(await req.json().catch(() => undefined));
  if (!parsed.success) return jsonError(400, "Invalid sign-up details.");
  await signUpForCta(id, session.user.id, parsed.data, {
    ignoreClosed: canArrangeCta(session.user.role),
  });
  return jsonOk({ event: await getCtaEventViewFor(id, session.user) });
});

/** Leave the CTA (list or spot). */
export const DELETE = withCta<Ctx>(
  "view",
  async (_req, { params, session }) => {
    const { id } = await params;
    await leaveCta(id, session.user.id, session.user, {
      allowEnded: canArrangeCta(session.user.role),
    });
    return jsonOk({ event: await getCtaEventViewFor(id, session.user) });
  },
);
