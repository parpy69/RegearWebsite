import { jsonOk } from "@/lib/api";
import { withCta } from "@/lib/cta-api";
import { listCtaLog } from "@/lib/cta-events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** ADMIN+: who joined, left, got removed or moved. Newest first. */
export const GET = withCta<Ctx>("log", async (_req, { params }) => {
  const { id } = await params;
  return jsonOk({ entries: await listCtaLog(id) });
});
