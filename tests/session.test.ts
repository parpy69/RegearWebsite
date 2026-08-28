import { describe, expect, it } from "vitest";
import { signSessionToken, verifySessionToken } from "@/lib/session";

const SECRET = "test-secret-that-is-long-enough-1234567890";

describe("session token", () => {
  it("roundtrips a signed token", async () => {
    const { token, expiresAt } = await signSessionToken(
      { userId: "u1", role: "OFFICER", status: "ACTIVE", albionName: "Blade" },
      { secret: SECRET, maxAgeSeconds: 60 },
    );
    expect(token).toBeTypeOf("string");
    expect(expiresAt.getTime()).toBeGreaterThan(Date.now());

    const payload = await verifySessionToken(token, { secret: SECRET });
    expect(payload).not.toBeNull();
    expect(payload?.sub).toBe("u1");
    expect(payload?.role).toBe("OFFICER");
    expect(payload?.status).toBe("ACTIVE");
    expect(payload?.albionName).toBe("Blade");
  });

  it("carries PENDING status through the token", async () => {
    const { token } = await signSessionToken(
      { userId: "u1", role: "MEMBER", status: "PENDING", albionName: "Newbie" },
      { secret: SECRET, maxAgeSeconds: 60 },
    );
    const payload = await verifySessionToken(token, { secret: SECRET });
    expect(payload?.status).toBe("PENDING");
  });

  it("rejects tokens signed with a different secret", async () => {
    const { token } = await signSessionToken(
      { userId: "u1", role: "MEMBER", status: "ACTIVE", albionName: "Nubcake" },
      { secret: SECRET, maxAgeSeconds: 60 },
    );
    const payload = await verifySessionToken(token, {
      secret: "different-secret-that-is-also-long-enough-abc",
    });
    expect(payload).toBeNull();
  });

  it("rejects tampered tokens", async () => {
    const { token } = await signSessionToken(
      { userId: "u1", role: "MEMBER", status: "ACTIVE", albionName: "Nub" },
      { secret: SECRET, maxAgeSeconds: 60 },
    );
    const parts = token.split(".");
    const bytes = Buffer.from(parts[1], "base64url");
    bytes[0] = bytes[0] ^ 0xff;
    const tampered = [parts[0], bytes.toString("base64url"), parts[2]].join(".");
    const payload = await verifySessionToken(tampered, { secret: SECRET });
    expect(payload).toBeNull();
  });

  it("rejects expired tokens", async () => {
    const { token } = await signSessionToken(
      { userId: "u1", role: "MEMBER", status: "ACTIVE", albionName: "Old" },
      { secret: SECRET, maxAgeSeconds: -1 },
    );
    const payload = await verifySessionToken(token, { secret: SECRET });
    expect(payload).toBeNull();
  });

  it("rejects missing / empty tokens", async () => {
    expect(await verifySessionToken(null, { secret: SECRET })).toBeNull();
    expect(await verifySessionToken("", { secret: SECRET })).toBeNull();
    expect(await verifySessionToken(undefined, { secret: SECRET })).toBeNull();
    expect(await verifySessionToken("not-a-jwt", { secret: SECRET })).toBeNull();
  });
});
