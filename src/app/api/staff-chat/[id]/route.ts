import { UserRole } from "@prisma/client";
import { z } from "zod";
import { jsonError, jsonOk, parseJson, withMinRole } from "@/lib/api";
import { hasAtLeastRole } from "@/lib/permissions";
import { rateLimit } from "@/lib/rate-limit";
import { deleteStaffChat, editStaffChat } from "@/lib/staff-chat";
import { STAFF_CHAT_MAX_LEN } from "@/lib/staff-chat-types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const patchSchema = z.object({
  body: z.string().max(STAFF_CHAT_MAX_LEN),
});

export const PATCH = withMinRole<Ctx>(UserRole.OFFICER, async (req, { session, params }) => {
  const rl = rateLimit({
    key: `staff-chat-edit:${session.user.id}`,
    limit: 20,
    windowMs: 30_000,
  });
  if (!rl.ok) {
    return jsonError(429, "Slow down.", { retryAfterMs: rl.retryAfterMs });
  }
  const { id } = await params;
  const { body } = await parseJson(req, patchSchema);
  const result = await editStaffChat(id, session.user.id, body);
  if (result === "not_found") return jsonError(404, "Message not found.");
  if (result === "forbidden") return jsonError(403, "You can only edit your own messages.");
  if (result === "empty") return jsonError(400, "Message or picture required.");
  return jsonOk({ message: result });
});

export const DELETE = withMinRole<Ctx>(UserRole.OFFICER, async (_req, { session, params }) => {
  const { id } = await params;
  const canModerate = hasAtLeastRole(session.user.role, "ADMIN");
  const result = await deleteStaffChat(id, session.user.id, canModerate);
  if (result === "not_found") return jsonError(404, "Message not found.");
  if (result === "forbidden") return jsonError(403, "You can only delete your own messages.");
  return jsonOk({ ok: true });
});
