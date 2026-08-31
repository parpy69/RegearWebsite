import { cn } from "@/lib/utils";

/** Compact roster-flag chip — officers scan this next to the IGN. */
export function T10RegearBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-widest",
        "border-orange-600/50 bg-orange-500/20 text-orange-900",
        "dark:border-orange-400/50 dark:bg-orange-500/25 dark:text-orange-100",
        className,
      )}
    >
      T10 Regear
    </span>
  );
}
