import Link from "next/link";
import type { UserStatus } from "@prisma/client";
import { UserKickButton } from "@/components/admin/user-kick-button";
import { UserStatusSelect } from "@/components/admin/user-status-select";
import { cn } from "@/lib/utils";

export interface DeactivatedUser {
  id: string;
  albionName: string;
  status: UserStatus;
  chestNumber: string | null;
  joined: string;
  lastSeen: string | null;
  pending: number;
  approved: number;
  delivered: number;
  denied: number;
  lastRequest: string | null;
  canDelete: boolean;
}

const COLUMNS =
  "md:grid-cols-[minmax(0,1.3fr)_120px_90px_minmax(0,2fr)_130px]";

const CHIP = "rounded-md px-2 py-0.5 text-xs font-semibold";

/** Removed / suspended / rejected accounts with their regear history. */
export function DeactivatedList({
  users,
  canChangeStatus,
}: {
  users: DeactivatedUser[];
  canChangeStatus: boolean;
}) {
  if (users.length === 0) return null;
  const open = (u: DeactivatedUser) => u.pending + u.approved;
  const withOpen = users.filter((u) => open(u) > 0);
  const openTotal = withOpen.reduce((n, u) => n + open(u), 0);
  // Unfinished regears first; otherwise keep the chosen sort.
  const rows = [...withOpen, ...users.filter((u) => open(u) === 0)];

  return (
    <>
      {openTotal > 0 ? (
        <p className="border-b border-border bg-[#FDF1E1] px-6 py-3 text-sm text-[#633806] dark:bg-[#3a2a14] dark:text-[#fad9a8]">
          {openTotal} regear{openTotal === 1 ? "" : "s"} from{" "}
          {withOpen.length} player{withOpen.length === 1 ? "" : "s"} still not
          delivered. They&apos;re at the top.
        </p>
      ) : null}
      <div
        className={cn(
          "hidden gap-4 border-b border-border px-6 py-3 text-xs font-semibold text-muted-foreground md:grid",
          COLUMNS,
        )}
      >
        <div>Player</div>
        <div>Status</div>
        <div>Chest</div>
        <div>Regears</div>
        <div />
      </div>
      <ul className="divide-y divide-border">
        {rows.map((u) => (
          <li
            key={u.id}
            id={`user-row-${u.id}`}
            className={cn(
              "grid scroll-mt-24 grid-cols-1 gap-3 px-6 py-3 md:items-center md:gap-4",
              COLUMNS,
              "data-[user-highlight]:bg-primary/15",
            )}
          >
            <div className="min-w-0">
              <p data-user-ign className="truncate font-medium">
                {u.albionName}
              </p>
              <p className="text-xs text-muted-foreground">
                Joined {u.joined}
                {u.lastSeen ? `, last seen ${u.lastSeen}` : ""}
              </p>
            </div>
            <UserStatusSelect
              userId={u.id}
              currentStatus={u.status}
              disabled={!canChangeStatus}
              disabledReason="Only admins can change status"
            />
            <div className="font-mono text-sm">{u.chestNumber ?? "—"}</div>
            <div>
              <div className="flex flex-wrap gap-1.5">
                {u.pending > 0 ? (
                  <span
                    className={cn(
                      CHIP,
                      "bg-[#FAE0BB] text-[#633806] dark:bg-[#5e4220] dark:text-[#fad9a8]",
                    )}
                  >
                    {u.pending} pending
                  </span>
                ) : null}
                {u.approved > 0 ? (
                  <span
                    className={cn(
                      CHIP,
                      "bg-[#BDE8DE] text-[#0B4F44] dark:bg-[#22504a] dark:text-[#b5ebdf]",
                    )}
                  >
                    {u.approved} approved
                  </span>
                ) : null}
                {u.delivered > 0 ? (
                  <span
                    className={cn(
                      CHIP,
                      "bg-[#D3EBB8] text-[#27500A] dark:bg-[#29523a] dark:text-[#c2ebc9]",
                    )}
                  >
                    {u.delivered} delivered
                  </span>
                ) : null}
                {u.denied > 0 ? (
                  <span
                    className={cn(
                      CHIP,
                      "bg-[#F7CFCF] text-[#791F1F] dark:bg-[#5e2a31] dark:text-[#fbc4c4]",
                    )}
                  >
                    {u.denied} denied
                  </span>
                ) : null}
                {u.lastRequest ? null : (
                  <span className="text-sm text-muted-foreground">
                    No regears
                  </span>
                )}
              </div>
              {u.lastRequest ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  Last request {u.lastRequest}
                </p>
              ) : null}
            </div>
            <div className="flex items-center gap-2 md:justify-end">
              <Link
                href={`/dashboard/member/${u.id}`}
                className="inline-flex h-8 items-center whitespace-nowrap rounded-md border border-border bg-surface/70 px-3 text-xs font-medium transition-colors hover:bg-surface-raised"
              >
                View
              </Link>
              {u.canDelete ? (
                <UserKickButton
                  userId={u.id}
                  albionName={u.albionName}
                  disabled={false}
                />
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
