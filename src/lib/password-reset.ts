import { Prisma, type PasswordResetRequest, type UserStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hasAtLeastRole, type Role } from "@/lib/permissions";
import { isOwnerRole } from "@/lib/user-admin";

export {
  formatResetCode,
  normalizeResetCode,
  RESET_CODE_LENGTH,
  RESET_CODE_TTL_MS,
} from "@/lib/password-reset-code";
export {
  generateResetCode,
  hashResetCode,
  verifyResetCode,
} from "@/lib/password-reset-secret";

export class PasswordResetError extends Error {
  code:
    | "ALREADY_PENDING"
    | "ALREADY_APPROVED"
    | "INVALID_STATE"
    | "NOT_ELIGIBLE"
    | "NOT_FOUND"
    | "FORBIDDEN";
  constructor(message: string, code: PasswordResetError["code"]) {
    super(message);
    this.name = "PasswordResetError";
    this.code = code;
  }
}

export function accountCanRequestReset(status: UserStatus): boolean {
  return (
    status === "ACTIVE" || status === "PENDING" || status === "SUSPENDED"
  );
}

export function resetRequestBlockedReason(
  latest: { status: string; codeExpiresAt: Date | null } | null,
  now = new Date(),
): "ALREADY_PENDING" | "ALREADY_APPROVED" | null {
  if (!latest) return null;
  if (latest.status === "PENDING") return "ALREADY_PENDING";
  if (
    latest.status === "APPROVED" &&
    latest.codeExpiresAt != null &&
    latest.codeExpiresAt.getTime() > now.getTime()
  ) {
    return "ALREADY_APPROVED";
  }
  return null;
}

/**
 * Officers can reset MEMBER/OFFICER.
 * Admins can also reset ADMIN.
 * Only OWNER can reset OWNER.
 */
export function canApprovePasswordReset(args: {
  actorRole: Role;
  targetRole: Role;
}): { ok: true } | { ok: false; message: string } {
  const { actorRole, targetRole } = args;
  if (!hasAtLeastRole(actorRole, "OFFICER")) {
    return { ok: false, message: "Only officers can approve password resets" };
  }
  if (isOwnerRole(targetRole) && !isOwnerRole(actorRole)) {
    return { ok: false, message: "Only the owner can reset the owner account" };
  }
  if (targetRole === "ADMIN" && !hasAtLeastRole(actorRole, "ADMIN")) {
    return { ok: false, message: "Only admins can reset an admin account" };
  }
  return { ok: true };
}

export function findLatestPasswordReset(
  userId: string,
): Promise<PasswordResetRequest | null> {
  return prisma.passwordResetRequest.findFirst({
    where: { userId },
    orderBy: { createdAt: "desc" },
  });
}

export async function createPasswordResetRequest(args: {
  userId: string;
  ignAtRequest: string;
  screenshotUrl: string;
  note?: string | null;
}): Promise<PasswordResetRequest> {
  const existing = await findLatestPasswordReset(args.userId);
  const blocked = resetRequestBlockedReason(existing);
  if (blocked === "ALREADY_PENDING") {
    throw new PasswordResetError(
      "You already have a pending password reset request.",
      "ALREADY_PENDING",
    );
  }
  if (blocked === "ALREADY_APPROVED") {
    throw new PasswordResetError(
      "An officer already approved a reset. Ask them for the code, or wait until it expires.",
      "ALREADY_APPROVED",
    );
  }

  try {
    return await prisma.passwordResetRequest.create({
      data: {
        userId: args.userId,
        ignAtRequest: args.ignAtRequest,
        screenshotUrl: args.screenshotUrl,
        note: args.note?.trim() || null,
      },
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      throw new PasswordResetError(
        "Failed to record request — please try again.",
        "INVALID_STATE",
      );
    }
    throw err;
  }
}
