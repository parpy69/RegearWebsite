import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { jsonOk, jsonError, withMinRole } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/officer/users/search?q=<ign>&limit=<n>
 *
 * IGN autocomplete for officers/admins (global header → member dashboard).
 */
export const GET = withMinRole(UserRole.OFFICER, async (req) => {
  const url = new URL(req.url);
  const raw = (url.searchParams.get("q") ?? "").trim();
  const limitRaw = Number(url.searchParams.get("limit") ?? "8");
  const limit = Number.isFinite(limitRaw)
    ? Math.min(20, Math.max(1, Math.floor(limitRaw)))
    : 8;

  if (raw.length < 1) {
    return jsonOk({ users: [] as const });
  }
  if (raw.length > 64) {
    return jsonError(400, "Query too long.");
  }

  // Case-insensitive contains. Roster is small; rank exact/prefix in JS.
  const needle = raw.toLowerCase();
  if (needle.length < 1) return jsonOk({ users: [] as const });

  const candidates = await prisma.user.findMany({
    where: {
      albionName: { contains: needle, mode: "insensitive" },
      status: { not: "REMOVED" },
    },
    select: {
      id: true,
      albionName: true,
      role: true,
      status: true,
    },
    take: 60,
    orderBy: { albionName: "asc" },
  });

  const ranked = candidates
    .map((u) => {
      const n = u.albionName.toLowerCase();
      const rank =
        n === needle ? 0 : n.startsWith(needle) ? 1 : n.includes(needle) ? 2 : 9;
      return { u, rank };
    })
    .filter((x) => x.rank < 9)
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        a.u.albionName.length - b.u.albionName.length ||
        a.u.albionName.localeCompare(b.u.albionName),
    )
    .slice(0, limit)
    .map(({ u }) => u);

  return jsonOk({ users: ranked });
});
