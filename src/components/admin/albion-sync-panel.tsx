import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/utils";

const STATUS_TONE = {
  OK: "success",
  API_ERROR: "warning",
  BAD_ROSTER: "warning",
  ABORTED_TOO_MANY: "destructive",
} as const;

/**
 * Albion roster check: last run, who is currently missing from the guild,
 * and the recent automatic removals. Read-only; degrades to nothing if the
 * AlbionSyncState table doesn't exist yet.
 */
export async function AlbionSyncPanel() {
  let state: Awaited<ReturnType<typeof prisma.albionSyncState.findUnique>> = null;
  try {
    state = await prisma.albionSyncState.findUnique({ where: { id: "main" } });
  } catch {
    return null;
  }
  if (!state) return null;

  const counts = (state.missCounts ?? {}) as Record<string, number>;
  const missingIds = Object.keys(counts);
  const [missingUsers, removals] = await Promise.all([
    missingIds.length
      ? prisma.user.findMany({
          where: { id: { in: missingIds }, status: "ACTIVE" },
          select: { id: true, albionName: true },
          orderBy: { albionName: "asc" },
        })
      : Promise.resolve([]),
    prisma.auditLog.findMany({
      where: { actorId: null, action: "USER_STATUS_CHANGED", actorNameSnap: "Albion roster sync" },
      orderBy: { createdAt: "desc" },
      take: 15,
      select: { id: true, targetNameSnap: true, createdAt: true },
    }),
  ]);
  const staffMissing = Array.isArray(state.staffMissing)
    ? (state.staffMissing as string[])
    : [];
  const tone = STATUS_TONE[state.lastStatus as keyof typeof STATUS_TONE] ?? "muted";

  return (
    <details className="surface-panel px-6 py-4">
      <summary className="flex cursor-pointer flex-wrap items-center gap-3 text-sm">
        <span className="font-medium">Albion guild roster check</span>
        <Badge tone={tone}>{state.lastStatus ?? "—"}</Badge>
        <span className="text-xs text-muted-foreground">
          {state.lastRunAt ? `Last check ${formatDateTime(state.lastRunAt)}` : "Not run yet"}
          {state.rosterSize != null ? ` · ${state.rosterSize} in guild` : ""}
        </span>
      </summary>
      <div className="mt-4 space-y-4 text-sm">
        {state.lastMessage ? (
          <p className="text-muted-foreground">{state.lastMessage}</p>
        ) : null}

        {staffMissing.length > 0 ? (
          <div>
            <div className="mb-1 text-xs font-semibold uppercase tracking-widest text-warning">
              Officers/admins not found in guild (never auto-removed)
            </div>
            <p>{staffMissing.join(", ")}</p>
          </div>
        ) : null}

        <div>
          <div className="mb-1 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            Not found in the guild right now ({missingUsers.length})
          </div>
          {missingUsers.length === 0 ? (
            <p className="text-muted-foreground">Everyone matches the guild roster.</p>
          ) : (
            <>
              <p>
                {missingUsers
                  .map((u) => `${u.albionName} (${counts[u.id]}/2)`)
                  .join(", ")}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Removed automatically at 2/2. If someone changed their in-game
                name, fix their IGN here before the next check.
              </p>
            </>
          )}
        </div>

        <div>
          <div className="mb-1 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            Recent automatic removals
          </div>
          {removals.length === 0 ? (
            <p className="text-muted-foreground">None yet.</p>
          ) : (
            <ul className="space-y-0.5">
              {removals.map((r) => (
                <li key={r.id}>
                  <span className="font-medium">{r.targetNameSnap ?? "(deleted)"}</span>{" "}
                  <span className="text-xs text-muted-foreground">
                    {formatDateTime(r.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-1 text-xs text-muted-foreground">
            Removed accounts can be restored by setting their status back to ACTIVE.
          </p>
        </div>
      </div>
    </details>
  );
}
