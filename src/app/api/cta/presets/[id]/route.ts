import { jsonOk } from "@/lib/api";
import { withCta } from "@/lib/cta-api";
import {
  deleteCtaPreset,
  getCtaPresetParties,
  listCtaPresets,
} from "@/lib/cta-presets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const GET = withCta<Ctx>("edit", async (_req, { params }) => {
  const { id } = await params;
  return jsonOk({ parties: await getCtaPresetParties(id) });
});

export const DELETE = withCta<Ctx>("edit", async (_req, { params }) => {
  const { id } = await params;
  await deleteCtaPreset(id);
  return jsonOk({ presets: await listCtaPresets() });
});
