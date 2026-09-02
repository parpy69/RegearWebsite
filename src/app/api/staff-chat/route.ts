import { UserRole } from "@prisma/client";
import { z } from "zod";
import { jsonError, jsonOk, parseJson, withMinRole } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import {
  listStaffChat,
  postStaffChat,
} from "@/lib/staff-chat";
import {
  STAFF_CHAT_IMAGE_URL_RE,
  STAFF_CHAT_MAX_LEN,
} from "@/lib/staff-chat-types";
import { saveScreenshot, UploadError } from "@/lib/uploads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const postSchema = z
  .object({
    body: z.string().max(STAFF_CHAT_MAX_LEN).optional().default(""),
    imageUrl: z
      .string()
      .regex(STAFF_CHAT_IMAGE_URL_RE)
      .nullable()
      .optional(),
  })
  .transform((v) => ({
    body: v.body.trim(),
    imageUrl: v.imageUrl ?? null,
  }))
  .refine((v) => v.body.length > 0 || v.imageUrl, {
    message: "Message or picture required.",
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

  const contentType = req.headers.get("content-type") ?? "";
  let body = "";
  let imageUrl: string | null = null;

  try {
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      body = String(form.get("body") ?? "").trim();
      if (body.length > STAFF_CHAT_MAX_LEN) {
        return jsonError(400, "Message too long.");
      }
      const file = form.get("image");
      if (file instanceof File && file.size > 0) {
        const stored = await saveScreenshot(file);
        imageUrl = stored.url;
      }
    } else {
      const parsed = await parseJson(req, postSchema);
      body = parsed.body;
      imageUrl = parsed.imageUrl;
    }
  } catch (err) {
    if (err instanceof UploadError) return jsonError(400, err.message);
    throw err;
  }

  if (!body && !imageUrl) {
    return jsonError(400, "Message or picture required.");
  }

  const message = await postStaffChat(session.user.id, body, imageUrl);
  return jsonOk({ message });
});
