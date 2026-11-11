import { z } from "zod";
import { jsonError, jsonOk, parseJson } from "@/lib/api";
import { withCta } from "@/lib/cta-api";
import { compPartiesSchema } from "@/lib/cta-comp";
import {
  deleteCtaEvent,
  getCtaEventViewFor,
  updateCtaEvent,
} from "@/lib/cta-events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const patchSchema = z.object({
  title: z.string().trim().min(1).max(80).optional(),
  startsAt: z.string().trim().max(60).optional(),
  notes: z.string().max(4000).optional(),
  signupsOpen: z.boolean().optional(),
  ended: z.boolean().optional(),
  parties: compPartiesSchema.optional(),
  baseUpdatedAt: z.string().datetime().optional(),
});

export const GET = withCta<Ctx>("view", async (_req, { params, session }) => {
  const { id } = await params;
  const event = await getCtaEventViewFor(id, session.user);
  if (!event) return jsonError(404, "CTA not found.");
  const res = jsonOk({ event });
  res.headers.set("Cache-Control", "no-store, max-age=0");
  return res;
});

export const PATCH = withCta<Ctx>("edit", async (req, { params, session }) => {
  const { id } = await params;
  const body = await parseJson(req, patchSchema);
  await updateCtaEvent(id, body);
  return jsonOk({ event: await getCtaEventViewFor(id, session.user) });
});

export const DELETE = withCta<Ctx>("edit", async (_req, { params }) => {
  const { id } = await params;
  await deleteCtaEvent(id);
  return jsonOk({ ok: true });
});
