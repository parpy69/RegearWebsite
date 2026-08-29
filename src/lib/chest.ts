/** Normalize officer-typed chest codes: trim + uppercase. */
export function normalizeChestCode(raw: string): string {
  return raw.trim().toUpperCase();
}
