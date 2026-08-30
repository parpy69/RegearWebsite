import { Lock } from "lucide-react";
import { ThreadLockControl } from "@/components/regear/thread-lock-control";
import { cn } from "@/lib/utils";

interface Props {
  categorySlug: string;
  dateIso: string;
  showUnlock?: boolean;
  className?: string;
}

export function ThreadLockedBanner({
  categorySlug,
  dateIso,
  showUnlock = false,
  className,
}: Props) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3",
        className,
      )}
      role="status"
    >
      <div className="flex min-w-0 items-start gap-3">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-800 dark:text-amber-300" aria-hidden />
        <div className="min-w-0 space-y-0.5">
          <p className="text-sm font-semibold text-amber-950 dark:text-amber-100">
            Thread locked for this day
          </p>
          <p className="text-xs text-amber-900/80 dark:text-amber-200/80">
            No new submissions can be posted. Existing entries can still be reviewed by
            officers.
          </p>
        </div>
      </div>
      {showUnlock ? (
        <ThreadLockControl
          categorySlug={categorySlug}
          dateIso={dateIso}
          isLocked
          variant="banner"
        />
      ) : null}
    </div>
  );
}
