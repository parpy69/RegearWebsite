import { z } from "zod";
import { jsonOk, parseJson } from "@/lib/api";
import { withCta } from "@/lib/cta-api";
import {
  deleteCtaPreset,
  getCtaPresetParties,
  listCtaPresets,
  renameCtaPreset,
} from "@/lib/cta-presets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const renameSchema = z.object({ name: z.string().trim().min(1).max(40) });

export const GET = withCta<Ctx>("edit", async (_req, { params }) => {
  const { id } = await params;
  return jsonOk({ parties: await getCtaPresetParties(id) });
});

export const PATCH = withCta<Ctx>("edit", async (req, { params }) => {
  const { id } = await params;
  const { name } = await parseJson(req, renameSchema);
  await renameCtaPreset(id, name);
  return jsonOk({ presets: await listCtaPresets() });
});

export const DELETE = withCta<Ctx>("edit", async (_req, { params }) => {
  const { id } = await params;
  await deleteCtaPreset(id);
  return jsonOk({ presets: await listCtaPresets() });
});
