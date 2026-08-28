import { z } from "zod";
import { withAuth, jsonOk } from "@/lib/api";
import { ensureItemsSeeded, searchItems } from "@/lib/items";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const querySchema = z.object({
  q: z.string().trim().default(""),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

/**
 * GET /api/items/search?q=<query>&limit=<n>
 *
 * Autocomplete-friendly item search. Signed-in only (public tool).
 * Empty query returns an empty array — the client can decide whether to
 * pre-populate suggestions.
 */
export const GET = withAuth(async (req) => {
  const url = new URL(req.url);
  const { q, limit } = querySchema.parse({
    q: url.searchParams.get("q") ?? "",
    limit: url.searchParams.get("limit") ?? undefined,
  });

  await ensureItemsSeeded();

  const items = q ? await searchItems(q, { limit }) : [];
  return jsonOk({
    query: q,
    items: items.map((it) => ({
      id: it.id,
      name: it.name,
      tier: it.tier,
      enchantment: it.enchantment,
      itemType: it.itemType,
      slot: it.slot,
    })),
  });
});
