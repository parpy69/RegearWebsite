import { randomInt } from "crypto";
import bcrypt from "bcryptjs";
import {
  normalizeResetCode,
  RESET_CODE_LENGTH,
} from "@/lib/password-reset-code";

const BCRYPT_ROUNDS = 10;

/** Unambiguous alphabet — no 0/O/1/I/L. */
const RESET_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function generateResetCode(): string {
  let out = "";
  for (let i = 0; i < RESET_CODE_LENGTH; i++) {
    out += RESET_CODE_ALPHABET[randomInt(RESET_CODE_ALPHABET.length)];
  }
  return out;
}

export async function hashResetCode(code: string): Promise<string> {
  return bcrypt.hash(normalizeResetCode(code), BCRYPT_ROUNDS);
}

export async function verifyResetCode(
  plain: string,
  hash: string,
): Promise<boolean> {
  const code = normalizeResetCode(plain);
  if (!code || !hash) return false;
  try {
    return await bcrypt.compare(code, hash);
  } catch {
    return false;
  }
}
