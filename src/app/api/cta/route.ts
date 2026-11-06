import { z } from "zod";
import { jsonOk, parseJson } from "@/lib/api";
import { withCta } from "@/lib/cta-api";
import { createCtaEvent, listCtaEvents } from "@/lib/cta-events";
import { getCtaPresetParties } from "@/lib/cta-presets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createSchema = z.object({
  title: z.string().trim().min(1).max(80),
  startsAt: z.string().trim().max(60).default(""),
  presetId: z.string().min(1).max(40).optional(),
});

export const GET = withCta("view", async () => {
  return jsonOk({ events: await listCtaEvents() });
});

export const POST = withCta("edit", async (req, { session }) => {
  const body = await parseJson(req, createSchema);
  const parties = body.presetId
    ? await getCtaPresetParties(body.presetId)
    : undefined;
  const id = await createCtaEvent({ ...body, parties }, session.user.id);
  return jsonOk({ id }, 201);
});
