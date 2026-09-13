import { describe, expect, it } from "vitest";
import { renderAudit } from "@/lib/audit";
import {
  accountCanRequestReset,
  canApprovePasswordReset,
  formatResetCode,
  generateResetCode,
  hashResetCode,
  normalizeResetCode,
  RESET_CODE_LENGTH,
  resetRequestBlockedReason,
  verifyResetCode,
} from "@/lib/password-reset";

describe("password-reset codes", () => {
  it("generates an 8-char unambiguous code", () => {
    const code = generateResetCode();
    expect(code).toHaveLength(RESET_CODE_LENGTH);
    expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]+$/);
  });

  it("normalizes spacing, case, and hyphens", () => {
    expect(normalizeResetCode("ab3k-7q2m")).toBe("AB3K7Q2M");
    expect(normalizeResetCode(" ab 3k 7q2m ")).toBe("AB3K7Q2M");
  });

  it("formats as XXXX-XXXX", () => {
    expect(formatResetCode("ab3k7q2m")).toBe("AB3K-7Q2M");
  });

  it("hash + verify roundtrip", async () => {
    const code = "AB3K7Q2M";
    const hash = await hashResetCode(code);
    expect(await verifyResetCode("ab3k-7q2m", hash)).toBe(true);
    expect(await verifyResetCode("WRONGCOD", hash)).toBe(false);
  });
});

describe("password-reset eligibility", () => {
  it("allows ACTIVE / PENDING / SUSPENDED", () => {
    expect(accountCanRequestReset("ACTIVE")).toBe(true);
    expect(accountCanRequestReset("PENDING")).toBe(true);
    expect(accountCanRequestReset("SUSPENDED")).toBe(true);
    expect(accountCanRequestReset("REMOVED")).toBe(false);
    expect(accountCanRequestReset("REJECTED")).toBe(false);
  });

  it("blocks a second PENDING request", () => {
    expect(
      resetRequestBlockedReason({ status: "PENDING", codeExpiresAt: null }),
    ).toBe("ALREADY_PENDING");
  });

  it("blocks an unexpired APPROVED code", () => {
    const future = new Date(Date.now() + 60_000);
    expect(
      resetRequestBlockedReason({ status: "APPROVED", codeExpiresAt: future }),
    ).toBe("ALREADY_APPROVED");
  });

  it("allows a new request after reject / redeem / expired approve", () => {
    expect(
      resetRequestBlockedReason({ status: "REJECTED", codeExpiresAt: null }),
    ).toBeNull();
    expect(
      resetRequestBlockedReason({ status: "REDEEMED", codeExpiresAt: null }),
    ).toBeNull();
    expect(
      resetRequestBlockedReason({
        status: "APPROVED",
        codeExpiresAt: new Date(Date.now() - 1000),
      }),
    ).toBeNull();
  });
});

describe("canApprovePasswordReset", () => {
  it("officers can reset members and other officers", () => {
    expect(
      canApprovePasswordReset({ actorRole: "OFFICER", targetRole: "MEMBER" }).ok,
    ).toBe(true);
    expect(
      canApprovePasswordReset({ actorRole: "OFFICER", targetRole: "OFFICER" }).ok,
    ).toBe(true);
  });

  it("officers cannot reset admin or owner", () => {
    expect(
      canApprovePasswordReset({ actorRole: "OFFICER", targetRole: "ADMIN" }).ok,
    ).toBe(false);
    expect(
      canApprovePasswordReset({ actorRole: "OFFICER", targetRole: "OWNER" }).ok,
    ).toBe(false);
  });

  it("admins can reset admin but not owner", () => {
    expect(
      canApprovePasswordReset({ actorRole: "ADMIN", targetRole: "ADMIN" }).ok,
    ).toBe(true);
    expect(
      canApprovePasswordReset({ actorRole: "ADMIN", targetRole: "OWNER" }).ok,
    ).toBe(false);
  });

  it("owner can reset anyone", () => {
    expect(
      canApprovePasswordReset({ actorRole: "OWNER", targetRole: "OWNER" }).ok,
    ).toBe(true);
  });
});

describe("renderAudit password reset", () => {
  it("renders approve / reject / redeem lines", () => {
    expect(
      renderAudit({
        action: "PASSWORD_RESET_APPROVED",
        actorNameSnap: "Ava",
        targetNameSnap: "Parpy",
        metadata: {},
      }),
    ).toBe("Ava approved a password reset for Parpy");
    expect(
      renderAudit({
        action: "PASSWORD_RESET_REJECTED",
        actorNameSnap: "Ava",
        targetNameSnap: "Parpy",
        metadata: {},
      }),
    ).toBe("Ava rejected Parpy's password reset request");
    expect(
      renderAudit({
        action: "PASSWORD_RESET_REDEEMED",
        actorNameSnap: "Parpy",
        targetNameSnap: "Parpy",
        metadata: {},
      }),
    ).toBe("Parpy redeemed a password reset");
  });
});
