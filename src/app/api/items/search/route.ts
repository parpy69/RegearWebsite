import { z } from "zod";
import { withAuth, jsonOk } from "@/lib/api";
import { getUserCategorySlugs } from "@/lib/category-access";
import { T10_REGEAR_SLUG } from "@/lib/category-seeds";
import { searchItems } from "@/lib/items";
import { hasAtLeastRole } from "@/lib/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const querySchema = z.object({
  q: z.string().trim().default(""),
  limit: z.coerce.number().int().min(1).max(50).default(12),
  thread: z.string().trim().max(64).optional(),
});

/**
 * GET /api/items/search?q=<query>&limit=<n>
 *
 * Autocomplete-friendly item search. Signed-in only.
 * Empty query returns an empty array.
 *
 * Intentionally does NOT call `ensureItemsSeeded()` — that upserts the full
 * catalog (~150 rows) and on Vercel every cold function paid that cost before
 * every keystroke. Seed via `npm run db:seed` / deploy instead.
 */
export const GET = withAuth(async (req, { session }) => {
  const url = new URL(req.url);
  let q = "";
  let limit = 12;
  let threadSlug: string | undefined;
  try {
    const parsed = querySchema.parse({
      q: url.searchParams.get("q") ?? "",
      limit: url.searchParams.get("limit") ?? undefined,
      thread: url.searchParams.get("thread") ?? undefined,
    });
    q = parsed.q;
    limit = parsed.limit;
    threadSlug = parsed.thread || undefined;
  } catch {
    return jsonOk({ query: "", items: [] });
  }

  const slugs = await getUserCategorySlugs(session.user.id);
  const hasT10 =
    slugs.includes(T10_REGEAR_SLUG) ||
    hasAtLeastRole(session.user.role, "OFFICER");

  const items = q
    ? await searchItems(q, { limit, threadSlug, hasT10 })
    : [];
  return jsonOk({
    query: q,
    items: items.map((it) => ({
      id: it.id,
      name: it.name,
      tier: it.tier,
      enchantment: it.enchantment,
      itemType: it.itemType,
      slot: it.slot,
      allowedTiers: it.allowedTiers,
    })),
  });
});
