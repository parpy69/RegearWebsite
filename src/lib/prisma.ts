import { PrismaClient } from "@prisma/client";
import { resolveDatabaseUrl } from "@/lib/prisma-url";

/**
 * Singleton Prisma client.
 *
 * Constructed on first use, not at import. `next build` imports every route
 * while collecting page data, and the Vercel build env does not always have
 * DATABASE_URL yet. `new PrismaClient({ datasources: { db: { url: undefined } } })`
 * throws PrismaClientConstructorValidationError and fails the deploy.
 *
 * In development Next.js hot-reloads modules, which would otherwise spawn a
 * new connection pool on every save. The instance is stashed on `globalThis`.
 */

declare global {
  // eslint-disable-next-line no-var
  var __prisma: PrismaClient | undefined;
}

function createPrismaClient(): PrismaClient {
  const url = resolveDatabaseUrl();
  return new PrismaClient({
    ...(url ? { datasources: { db: { url } } } : {}),
    log:
      process.env.NODE_ENV === "development"
        ? ["warn", "error"]
        : ["error"],
  });
}

function getPrisma(): PrismaClient {
  if (!globalThis.__prisma) {
    globalThis.__prisma = createPrismaClient();
  }
  return globalThis.__prisma;
}

export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getPrisma();
    const value = Reflect.get(client, prop, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});
