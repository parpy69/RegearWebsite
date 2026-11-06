import { jsonOk } from "@/lib/api";
import { withCta } from "@/lib/cta-api";
import { duplicateCtaEvent } from "@/lib/cta-events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const POST = withCta<Ctx>("edit", async (_req, { params, session }) => {
  const { id } = await params;
  const newId = await duplicateCtaEvent(id, session.user.id);
  return jsonOk({ id: newId }, 201);
});
