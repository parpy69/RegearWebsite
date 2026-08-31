import { cn } from "@/lib/utils";

/** Roster chest code — same value officers set on Users. */
export function ChestBadge({
  chestNumber,
  className,
}: {
  chestNumber: string | null | undefined;
  className?: string;
}) {
  if (!chestNumber) return null;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 font-mono text-[0.65rem] font-semibold uppercase tracking-widest text-foreground",
        className,
      )}
    >
      Chest {chestNumber}
    </span>
  );
}
