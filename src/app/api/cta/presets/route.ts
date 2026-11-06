import { z } from "zod";
import { jsonOk, parseJson } from "@/lib/api";
import { withCta } from "@/lib/cta-api";
import { compPartiesSchema } from "@/lib/cta-comp";
import { listCtaPresets, saveCtaPreset } from "@/lib/cta-presets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const saveSchema = z.object({
  name: z.string().trim().min(1).max(40),
  parties: compPartiesSchema,
});

export const GET = withCta("edit", async () => {
  return jsonOk({ presets: await listCtaPresets() });
});

/** Create, or overwrite the preset with the same name. */
export const POST = withCta("edit", async (req, { session }) => {
  const body = await parseJson(req, saveSchema);
  const id = await saveCtaPreset(body.name, body.parties, session.user.id);
  return jsonOk({ id, presets: await listCtaPresets() });
});
