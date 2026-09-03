/** Tier pill styles for submission item chips (readable in light + dark). */
export function tierBadgeClassName(tier: number): string {
  switch (tier) {
    case 7:
      return "bg-sky-500/20 text-sky-800 ring-1 ring-inset ring-sky-600/45 dark:bg-sky-500/25 dark:text-sky-200 dark:ring-sky-400/50";
    case 8:
      return "bg-emerald-500/20 text-emerald-800 ring-1 ring-inset ring-emerald-600/45 dark:bg-emerald-500/25 dark:text-emerald-200 dark:ring-emerald-400/50";
    case 9:
      return "bg-amber-500/25 text-amber-900 ring-1 ring-inset ring-amber-600/50 dark:bg-amber-500/30 dark:text-amber-100 dark:ring-amber-400/55";
    case 10:
      return "bg-orange-500/25 text-orange-900 ring-1 ring-inset ring-orange-600/50 dark:bg-orange-500/30 dark:text-orange-100 dark:ring-orange-400/55";
    case 11:
      return "bg-violet-500/25 text-violet-900 ring-1 ring-inset ring-violet-600/50 dark:bg-violet-500/30 dark:text-violet-100 dark:ring-violet-400/55";
    default:
      return "bg-primary/20 text-primary ring-1 ring-inset ring-primary/45 dark:bg-primary/25";
  }
}
