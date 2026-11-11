import type { NextRequest } from "next/server";
import type { Session } from "@/lib/auth";
import { jsonError, withAuth } from "@/lib/api";
import {
  canArrangeCta,
  canEditCta,
  canSeeCtaLog,
  canViewCta,
} from "@/lib/cta-comp";
import { CtaError } from "@/lib/cta-events";

type Level = "view" | "arrange" | "edit" | "log";

const CHECK: Record<Level, (role: Session["user"]["role"]) => boolean> = {
  view: canViewCta,
  arrange: canArrangeCta,
  edit: canEditCta,
  log: canSeeCtaLog,
};

/**
 * Auth gate for /api/cta/*. Users below the view role get a 404 so the
 * page doesn't leak while it's admin-only.
 */
export function withCta<Ctx>(
  level: Level,
  handler: (
    req: NextRequest,
    ctx: Ctx & { session: Session },
  ) => Promise<Response> | Response,
) {
  return withAuth<Ctx>(async (req, ctx) => {
    const role = ctx.session.user.role;
    if (!canViewCta(role)) return jsonError(404, "Not found.");
    if (!CHECK[level](role)) return jsonError(403, "Forbidden.");
    try {
      return await handler(req, ctx);
    } catch (err) {
      if (err instanceof CtaError) return jsonError(err.status, err.message);
      throw err;
    }
  });
}
