import { PrismaClient } from "@prisma/client";

/**
 * Singleton Prisma client.
 *
 * In development Next.js hot-reloads modules, which would otherwise
 * spawn a new connection pool on every save. We stash the instance on
 * `globalThis` so we reuse the same client across reloads.
 *
 * On Neon pooled (`*-pooler*`) URLs we force `pgbouncer=true` +
 * `connection_limit=1` so serverless instances don't exhaust the pool
 * under concurrent guild traffic.
 */

declare global {
  // eslint-disable-next-line no-var
  var __prisma: PrismaClient | undefined;
}

function resolveDatabaseUrl(): string | undefined {
  const raw = process.env.DATABASE_URL;
  if (!raw) return undefined;
  const isPooler =
    raw.includes("-pooler") ||
    raw.includes("pgbouncer=true") ||
    process.env.VERCEL === "1";
  if (!isPooler) return raw;
  try {
    const url = new URL(raw);
    if (!url.searchParams.has("pgbouncer")) {
      url.searchParams.set("pgbouncer", "true");
    }
    if (!url.searchParams.has("connection_limit")) {
      url.searchParams.set("connection_limit", "1");
    }
    return url.toString();
  } catch {
    return raw;
  }
}

export const prisma =
  globalThis.__prisma ??
  new PrismaClient({
    datasources: {
      db: { url: resolveDatabaseUrl() },
    },
    log:
      process.env.NODE_ENV === "development"
        ? ["warn", "error"]
        : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalThis.__prisma = prisma;
}
