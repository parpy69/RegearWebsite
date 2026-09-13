import type { AuditAction, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * Audit-log writer. Append-only; nothing else should touch `AuditLog`.
 *
 * `actorNameSnap` / `targetNameSnap` are captured at write time so the log
 * remains meaningful even if the underlying user rows are renamed or deleted
 * later (FKs are ON DELETE SET NULL).
 *
 * Failure to persist an audit row must NEVER block the primary action —
 * callers wrap this in try/catch and log to stderr instead. The audit log
 * is diagnostic, not the source of truth.
 */

export type AuditMetadata = Prisma.InputJsonValue;

export interface WriteAuditInput {
  actorId: string;
  actorNameSnap: string;
  targetId?: string | null;
  targetNameSnap?: string | null;
  action: AuditAction;
  metadata?: AuditMetadata;
}

export async function writeAudit(input: WriteAuditInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: input.actorId,
        actorNameSnap: input.actorNameSnap,
        targetId: input.targetId ?? null,
        targetNameSnap: input.targetNameSnap ?? null,
        action: input.action,
        metadata: input.metadata ?? undefined,
      },
    });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("[audit] failed to write audit row", err);
  }
}

/**
 * Human-readable one-liner rendered in the audit UI. Kept alongside the
 * writer so schema drift is caught by TypeScript.
 */
export function renderAudit(row: {
  action: AuditAction;
  actorNameSnap: string;
  targetNameSnap: string | null;
  metadata: unknown;
}): string {
  const meta = (row.metadata ?? {}) as Record<string, unknown>;
  const actor = row.actorNameSnap;
  const target = row.targetNameSnap ?? "(deleted)";
  switch (row.action) {
    case "USER_IGN_CHANGED":
      return `${actor} renamed ${meta.from ?? "?"} → ${meta.to ?? "?"}`;
    case "USER_ROLE_CHANGED":
      return `${actor} changed ${target}'s role from ${meta.from ?? "?"} to ${meta.to ?? "?"}`;
    case "USER_STATUS_CHANGED":
      return `${actor} changed ${target}'s status from ${meta.from ?? "?"} to ${meta.to ?? "?"}`;
    case "USER_KICKED":
      return `${actor} kicked ${target} (account deleted)`;
    case "USER_CATEGORIES_CHANGED": {
      const slugs = Array.isArray(meta.slugs)
        ? (meta.slugs as string[]).join(", ") || "(none)"
        : "(none)";
      return `${actor} set ${target}'s combat roles to ${slugs}`;
    }
    case "USER_CHEST_CHANGED": {
      const from =
        meta.from === null || meta.from === undefined || meta.from === ""
          ? "none"
          : String(meta.from);
      const to =
        meta.to === null || meta.to === undefined || meta.to === ""
          ? "none"
          : String(meta.to);
      return `${actor} set ${target}'s chest ${from} → ${to}`;
    }
    case "MEMBERSHIP_APPROVED": {
      const slugs = Array.isArray(meta.slugs)
        ? (meta.slugs as string[]).join(", ")
        : "";
      const roles = slugs ? ` · ${slugs}` : "";
      return `${actor} approved ${target} as ${meta.role ?? "MEMBER"}${roles}`;
    }
    case "MEMBERSHIP_REJECTED":
      return `${actor} rejected ${target}'s membership request`;
    case "SUBMISSION_REVIEWED":
      return `${actor} marked ${target}'s submission ${meta.status ?? "?"}`;
    case "PASSWORD_RESET_APPROVED":
      return `${actor} approved a password reset for ${target}`;
    case "PASSWORD_RESET_REJECTED":
      return `${actor} rejected ${target}'s password reset request`;
    case "PASSWORD_RESET_REDEEMED":
      return `${target} redeemed a password reset`;
    default: {
      const _exhaustive: never = row.action;
      return String(_exhaustive);
    }
  }
}
