import { cookies } from "next/headers";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/password";
import {
  SESSION_COOKIE,
  cookieOptions,
  signSessionToken,
} from "@/lib/session";
import { toSessionUser } from "@/lib/auth";
import { jsonError, jsonOk, parseJson, withApi } from "@/lib/api";

export const runtime = "nodejs";

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Invalid email"),
  password: z.string().min(1, "Password required"),
});

export const POST = withApi(async (req) => {
  const input = await parseJson(req, loginSchema);

  const user = await prisma.user.findUnique({ where: { email: input.email } });

  // Constant-ish response time regardless of whether the user exists —
  // do the bcrypt compare even against a dummy hash to reduce timing leakage.
  const dummyHash = "$2a$10$abcdefghijklmnopqrstuv0123456789abcdefghijklmnopqrst";
  const hash = user?.passwordHash ?? dummyHash;
  const ok = await verifyPassword(input.password, hash);

  if (!user || !ok) {
    return jsonError(401, "Invalid email or password");
  }

  const { token, expiresAt } = await signSessionToken({
    userId: user.id,
    role: user.role,
    albionName: user.albionName,
  });

  const maxAge = Math.max(
    1,
    Math.floor((expiresAt.getTime() - Date.now()) / 1000),
  );
  const store = await cookies();
  store.set(SESSION_COOKIE, token, cookieOptions(maxAge));

  return jsonOk({ user: toSessionUser(user) });
});
