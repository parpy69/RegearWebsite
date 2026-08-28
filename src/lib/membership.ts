import { Prisma, type GuildMembershipRequest } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * Business rules for guild-membership requests.
 *
 * A user's account status (`User.status`) governs regear access. Verification
 * requests are the audit trail an admin uses to decide when to flip a user
 * from PENDING → ACTIVE. This module owns the creation + lookup logic; the
 * admin-side review workflow ships in a follow-up step.
 */

/** Most-recent request for a user, or null when they've never asked. */
export function findLatestForUser(
  userId: string,
): Promise<GuildMembershipRequest | null> {
  return prisma.guildMembershipRequest.findFirst({
    where: { userId },
    orderBy: { createdAt: "desc" },
  });
}

export class MembershipRequestError extends Error {
  code: "ALREADY_PENDING" | "ALREADY_APPROVED" | "INVALID_STATE";
  constructor(message: string, code: MembershipRequestError["code"]) {
    super(message);
    this.name = "MembershipRequestError";
    this.code = code;
  }
}

/**
 * Create a new verification request. Rejects when the user already has an
 * open one — every rejection lets them try again, but they can't spam admins
 * with duplicates while one is under review.
 */
export async function createMembershipRequest(args: {
  userId: string;
  ignAtRequest: string;
  screenshotUrl: string;
}): Promise<GuildMembershipRequest> {
  const existing = await findLatestForUser(args.userId);
  if (existing?.status === "PENDING") {
    throw new MembershipRequestError(
      "You already have a pending verification request.",
      "ALREADY_PENDING",
    );
  }
  if (existing?.status === "APPROVED") {
    throw new MembershipRequestError(
      "This account has already been verified.",
      "ALREADY_APPROVED",
    );
  }

  try {
    return await prisma.guildMembershipRequest.create({
      data: {
        userId: args.userId,
        ignAtRequest: args.ignAtRequest,
        screenshotUrl: args.screenshotUrl,
        // `status` defaults to PENDING.
      },
    });
  } catch (err) {
    // Collisions on `screenshotUrl` are essentially impossible (32-hex random),
    // but if they happen we don't want to leak the internal detail.
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      throw new MembershipRequestError(
        "Failed to record request — please try again.",
        "INVALID_STATE",
      );
    }
    throw err;
  }
}
