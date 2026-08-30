/** Tier pill styles for submission item chips (high contrast on dark UI). */
export function tierBadgeClassName(tier: number): string {
  switch (tier) {
    case 7:
      return "bg-sky-500/25 text-sky-200 ring-1 ring-inset ring-sky-400/50";
    case 8:
      return "bg-emerald-500/25 text-emerald-200 ring-1 ring-inset ring-emerald-400/50";
    case 9:
      return "bg-amber-500/30 text-amber-100 ring-1 ring-inset ring-amber-400/55";
    case 10:
      return "bg-orange-500/30 text-orange-100 ring-1 ring-inset ring-orange-400/55";
    default:
      return "bg-primary/25 text-primary ring-1 ring-inset ring-primary/45";
  }
}
