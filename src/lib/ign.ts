/**
 * Canonical IGN normalization. Applied everywhere we compare or dedupe Albion
 * in-game names — registration, login, admin actions. Kept as its own module
 * so unit tests can pin the exact rules independently of any Prisma model.
 *
 * Rules:
 *   - Trim outer whitespace.
 *   - Collapse any internal whitespace run to a single space.
 *   - Lowercase.
 *
 * Two IGNs that produce the same output are considered the same account for
 * uniqueness purposes ("Parpy" and "parpy " both collapse to "parpy").
 */
export function normalizeIgn(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}
