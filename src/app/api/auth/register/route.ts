import { cookies } from "next/headers";
import { z } from "zod";
import { Prisma, UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hashPassword, MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@/lib/password";
import {
  SESSION_COOKIE,
  cookieOptions,
  signSessionToken,
} from "@/lib/session";
import { toSessionUser } from "@/lib/auth";
import { jsonError, jsonOk, parseJson, withApi } from "@/lib/api";

export const runtime = "nodejs";

const registerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  albionName: z
    .string()
    .trim()
    .min(2, "Albion username must be at least 2 characters")
    .max(40)
    // Albion in-game names allow letters, numbers, and a small set of specials.
    .regex(/^[A-Za-z0-9_.\- ]+$/, "Albion username has invalid characters"),
  email: z.string().trim().toLowerCase().email("Invalid email"),
  password: z
    .string()
    .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`)
    .max(MAX_PASSWORD_LENGTH),
});

export const POST = withApi(async (req) => {
  const input = await parseJson(req, registerSchema);

  const passwordHash = await hashPassword(input.password);

  // First-registrant + INITIAL_ADMIN_EMAIL both promote to ADMIN so a fresh
  // install has a way to bootstrap. Everyone else starts as MEMBER.
  const userCount = await prisma.user.count();
  const bootstrapEmail = process.env.INITIAL_ADMIN_EMAIL?.toLowerCase().trim();
  const shouldBeAdmin =
    userCount === 0 || (!!bootstrapEmail && bootstrapEmail === input.email);

  let user;
  try {
    user = await prisma.user.create({
      data: {
        email: input.email,
        passwordHash,
        name: input.name,
        albionName: input.albionName,
        role: shouldBeAdmin ? UserRole.ADMIN : UserRole.MEMBER,
      },
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      const target = Array.isArray(err.meta?.target)
        ? (err.meta?.target as string[])[0]
        : String(err.meta?.target ?? "field");
      const label = target === "albionName" ? "Albion username" : target;
      return jsonError(409, `An account with that ${label} already exists`, {
        field: target,
      });
    }
    throw err;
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

  return jsonOk({ user: toSessionUser(user) }, 201);
});
