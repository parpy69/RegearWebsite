import { UserRole } from "@prisma/client";
import { z } from "zod";
import { jsonError, jsonOk, parseJson, withMinRole } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import {
  listStaffChat,
  postStaffChat,
} from "@/lib/staff-chat";
import { STAFF_CHAT_MAX_LEN } from "@/lib/staff-chat-types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const postSchema = z.object({
  body: z.string().trim().min(1).max(STAFF_CHAT_MAX_LEN),
});

export const GET = withMinRole(UserRole.OFFICER, async () => {
  const { messages, staff } = await listStaffChat();
  const res = jsonOk({ messages, staff });
  res.headers.set("Cache-Control", "no-store, max-age=0");
  return res;
});

export const POST = withMinRole(UserRole.OFFICER, async (req, { session }) => {
  const rl = rateLimit({
    key: `staff-chat:${session.user.id}`,
    limit: 20,
    windowMs: 30_000,
  });
  if (!rl.ok) {
    return jsonError(429, "Slow down.", { retryAfterMs: rl.retryAfterMs });
  }
  const { body } = await parseJson(req, postSchema);
  const message = await postStaffChat(session.user.id, body);
  return jsonOk({ message });
});
