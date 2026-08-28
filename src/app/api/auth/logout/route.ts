import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/lib/session";
import { jsonOk, withApi } from "@/lib/api";

export const runtime = "nodejs";

export const POST = withApi(async () => {
  const store = await cookies();
  store.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return jsonOk({ ok: true });
});
