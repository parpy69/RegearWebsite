import { jsonOk } from "@/lib/api";
import { withCta } from "@/lib/cta-api";
import { canArrangeCta } from "@/lib/cta-comp";
import { getCtaEventView, leaveCta, signUpForCta } from "@/lib/cta-events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Join the sign-up list. Spots are assigned by staff. */
export const POST = withCta<Ctx>("view", async (_req, { params, session }) => {
  const { id } = await params;
  await signUpForCta(id, session.user.id, {
    ignoreClosed: canArrangeCta(session.user.role),
  });
  return jsonOk({ event: await getCtaEventView(id) });
});

/** Leave the CTA (list or spot). */
export const DELETE = withCta<Ctx>("view", async (_req, { params, session }) => {
  const { id } = await params;
  await leaveCta(id, session.user.id);
  return jsonOk({ event: await getCtaEventView(id) });
});
