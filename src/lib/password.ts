import bcrypt from "bcryptjs";

/**
 * Bcrypt cost factor. 10 ≈ ~65ms/hash on a modern desktop; adjust as fleet perf demands.
 * Do NOT change on live data without a migration plan — old hashes remain valid because
 * the cost is embedded in the hash itself.
 */
const BCRYPT_ROUNDS = 10;

/** Minimum allowed plaintext password length. */
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

export function isValidPassword(value: string): boolean {
  return (
    typeof value === "string" &&
    value.length >= MIN_PASSWORD_LENGTH &&
    value.length <= MAX_PASSWORD_LENGTH
  );
}

export async function hashPassword(plain: string): Promise<string> {
  if (!isValidPassword(plain)) {
    throw new Error(
      `Password must be ${MIN_PASSWORD_LENGTH}-${MAX_PASSWORD_LENGTH} characters`,
    );
  }
  return bcrypt.hash(plain, BCRYPT_ROUNDS);
}

export async function verifyPassword(
  plain: string,
  hash: string,
): Promise<boolean> {
  if (typeof plain !== "string" || typeof hash !== "string" || hash.length === 0) {
    return false;
  }
  try {
    return await bcrypt.compare(plain, hash);
  } catch {
    return false;
  }
}
