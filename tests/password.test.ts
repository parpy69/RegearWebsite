import { describe, expect, it } from "vitest";
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  hashPassword,
  isValidPassword,
  verifyPassword,
} from "@/lib/password";

describe("password", () => {
  it("hash + verify roundtrip", async () => {
    const hash = await hashPassword("hunter2hunter2");
    expect(hash).toMatch(/^\$2[aby]?\$/);
    expect(await verifyPassword("hunter2hunter2", hash)).toBe(true);
  });

  it("verify rejects wrong password", async () => {
    const hash = await hashPassword("correcthorse");
    expect(await verifyPassword("wronghorse", hash)).toBe(false);
  });

  it("rejects short passwords when hashing", async () => {
    await expect(hashPassword("short")).rejects.toThrow();
  });

  it("rejects overly long passwords when hashing", async () => {
    await expect(
      hashPassword("a".repeat(MAX_PASSWORD_LENGTH + 1)),
    ).rejects.toThrow();
  });

  it("isValidPassword bounds", () => {
    expect(isValidPassword("a".repeat(MIN_PASSWORD_LENGTH - 1))).toBe(false);
    expect(isValidPassword("a".repeat(MIN_PASSWORD_LENGTH))).toBe(true);
    expect(isValidPassword("a".repeat(MAX_PASSWORD_LENGTH))).toBe(true);
    expect(isValidPassword("a".repeat(MAX_PASSWORD_LENGTH + 1))).toBe(false);
  });

  it("verifyPassword handles invalid hashes without throwing", async () => {
    expect(await verifyPassword("anything", "")).toBe(false);
    expect(await verifyPassword("anything", "garbage")).toBe(false);
  });

  it("two hashes of the same password differ (salted)", async () => {
    const a = await hashPassword("samepassword");
    const b = await hashPassword("samepassword");
    expect(a).not.toBe(b);
    expect(await verifyPassword("samepassword", a)).toBe(true);
    expect(await verifyPassword("samepassword", b)).toBe(true);
  });
});
