import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ChestSyncButtons } from "@/components/admin/chest-sync-panel";
import { formatDateTime } from "@/lib/utils";

const TONE = {
  OK: "success",
  API_ERROR: "warning",
  BAD_SHEET: "warning",
  PENDING_CHANGES: "destructive",
  WAITING_FIRST_APPLY: "muted",
} as const;

/** Chest allocation sheet sync: status + preview/apply buttons. */
export async function ChestSyncSection() {
  let state: Awaited<ReturnType<typeof prisma.chestSyncState.findUnique>> = null;
  let tableMissing = false;
  try {
    state = await prisma.chestSyncState.findUnique({ where: { id: "main" } });
  } catch {
    tableMissing = true;
  }
  if (tableMissing) return null;

  const details = (state?.details ?? {}) as { autoEnabled?: boolean; multiple?: string[] };
  const multiple = details.multiple ?? [];
  const tone = TONE[(state?.lastStatus ?? "") as keyof typeof TONE] ?? "muted";

  return (
    <details className="surface-panel px-6 py-4">
      <summary className="flex cursor-pointer flex-wrap items-center gap-3 text-sm">
        <span className="font-medium">Chest allocation sheet</span>
        <Badge tone={tone}>{state?.lastStatus ?? "NOT RUN YET"}</Badge>
        <span className="text-xs text-muted-foreground">
          {details.autoEnabled ? "Auto-sync on (every 10 min)" : "Auto-sync off"}
          {state?.lastRunAt ? ` · Last sync ${formatDateTime(state.lastRunAt)}` : ""}
        </span>
      </summary>
      <div className="mt-4 space-y-4 text-sm">
        <p className="text-muted-foreground">
          The Google Sheet is the source of truth. Chests are matched by IGN, so
          change a chest in the sheet and it appears here on the next sync.
          Chests typed here that the sheet lists will be overwritten by the sheet.
        </p>
        {state?.lastMessage ? <p>{state.lastMessage}</p> : null}
        {state?.unmatched != null ? (
          <p className="text-xs text-muted-foreground">
            {state.sheetFilled ?? 0} names in the sheet · {state.unmatched} have no
            website account yet.
          </p>
        ) : null}
        {multiple.length > 0 ? (
          <div>
            <div className="mb-1 text-xs font-semibold uppercase tracking-widest text-warning">
              Same IGN on more than one chest (website keeps one)
            </div>
            <ul className="space-y-0.5 text-xs">
              {multiple.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </div>
        ) : null}
        <ChestSyncButtons />
      </div>
    </details>
  );
}
