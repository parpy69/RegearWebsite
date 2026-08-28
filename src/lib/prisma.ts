import { PrismaClient } from "@prisma/client";

/**
 * Singleton Prisma client.
 *
 * In development Next.js hot-reloads modules, which would otherwise
 * spawn a new connection pool on every save. We stash the instance on
 * `globalThis` so we reuse the same client across reloads.
 */

declare global {
  // eslint-disable-next-line no-var
  var __prisma: PrismaClient | undefined;
}

export const prisma =
  globalThis.__prisma ??
  new PrismaClient({
    log:
      process.env.NODE_ENV === "development"
        ? ["query", "warn", "error"]
        : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalThis.__prisma = prisma;
}
