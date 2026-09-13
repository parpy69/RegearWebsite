export const RESET_CODE_LENGTH = 8;
export const RESET_CODE_TTL_MS = 24 * 60 * 60 * 1000;

/** Strip spaces/hyphens and uppercase so `AB3K-7Q2M` and `ab3k7q2m` match. */
export function normalizeResetCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function formatResetCode(code: string): string {
  const n = normalizeResetCode(code);
  if (n.length === RESET_CODE_LENGTH) {
    return `${n.slice(0, 4)}-${n.slice(4)}`;
  }
  return n;
}
