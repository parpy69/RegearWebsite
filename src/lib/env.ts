import { z } from "zod";

/**
 * Runtime-validated environment configuration.
 *
 * Import `env` from this module anywhere in the app instead of touching
 * `process.env` directly. This makes the required config explicit and
 * fails fast at boot when something is missing.
 */

function stripQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

/** Pull a postgres URL out of common paste mistakes (`psql '...'`, quoted .env lines). */
function normalizeDatabaseUrl(raw: unknown): unknown {
  if (typeof raw !== "string") return raw;
  const unquoted = stripQuotes(raw);
  const match = unquoted.match(/postgres(?:ql)?:\/\/\S+/i);
  if (!match) return unquoted;
  return match[0].replace(/[?'"]+$/, "");
}

function emptyToUndefined(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const trimmed = stripQuotes(value);
  return trimmed.length === 0 ? undefined : trimmed;
}

function defaultPublicAppUrl(): string {
  const explicit = emptyToUndefined(process.env.NEXT_PUBLIC_APP_URL);
  if (typeof explicit === "string") {
    if (/^https?:\/\//i.test(explicit)) return explicit;
    return `https://${explicit}`;
  }
  const vercel = process.env.VERCEL_URL;
  if (vercel) return `https://${vercel}`;
  return "http://localhost:3000";
}

const serverSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  DATABASE_URL: z
    .string()
    .min(1, "DATABASE_URL is required")
    .refine(
      (v) => /^postgres(?:ql)?:\/\//i.test(v),
      "DATABASE_URL must be a postgres connection string (postgresql://...), not a psql command",
    ),
  AUTH_SECRET: z.string().min(16, "AUTH_SECRET must be at least 16 characters"),
  /**
   * Session lifetime in seconds. Defaults to 7 days.
   */
  SESSION_MAX_AGE: z.coerce
    .number()
    .int()
    .positive()
    .default(60 * 60 * 24 * 7),
  /**
   * Optional Albion in-game name that will be automatically promoted to ADMIN
   * (and marked ACTIVE, bypassing guild verification) the first time it
   * registers. Used to bootstrap a fresh install.
   */
  INITIAL_ADMIN_ALBION_NAME: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .optional()
    .or(z.literal("").transform(() => undefined)),
  /**
   * IANA timezone the guild operates on. This drives when "a new day" starts
   * for daily regear threads. Any string accepted by
   * `Intl.DateTimeFormat({ timeZone })` is valid — e.g. "UTC",
   * "Europe/London", "America/Los_Angeles", "Asia/Singapore".
   */
  GUILD_TIMEZONE: z
    .string()
    .default("UTC")
    .refine((tz) => {
      try {
        new Intl.DateTimeFormat("en-CA", { timeZone: tz });
        return true;
      } catch {
        return false;
      }
    }, "GUILD_TIMEZONE must be a valid IANA timezone (e.g. 'UTC', 'Europe/London')"),

  /**
   * Storage driver for uploads.
   *   - `local` — disk under UPLOAD_DIR (dev / VPS with persistent disk)
   *   - `db`    — Postgres MediaObject rows (fine for small images)
   *   - `blob`  — Vercel Blob (needed for large videos on Vercel)
   * Defaults: blob when BLOB_READ_WRITE_TOKEN is set, else db on Vercel, else local.
   */
  STORAGE_DRIVER: z
    .enum(["local", "db", "blob"])
    .default(
      process.env.BLOB_READ_WRITE_TOKEN
        ? "blob"
        : process.env.VERCEL
          ? "db"
          : "local",
    ),
  /** Where the `local` driver writes files. Defaults to <repo>/uploads. */
  UPLOAD_DIR: z.string().optional(),
  /** Present when a Vercel Blob store is linked — also enables client uploads. */
  BLOB_READ_WRITE_TOKEN: z.string().optional(),
  /**
   * Shared secret for /api/cron/* (Vercel Cron sends Authorization: Bearer …).
   * Optional in local/dev; required for cron auth in production.
   */
  CRON_SECRET: z.string().min(16).optional(),
});

const clientSchema = z.object({
  NEXT_PUBLIC_APP_NAME: z.string().default("OC"),
  NEXT_PUBLIC_APP_URL: z.string().url(),
  /** When true, clients upload media straight to Vercel Blob (large videos). */
  NEXT_PUBLIC_USE_BLOB: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});

// NEXT_PUBLIC_* vars must be referenced explicitly so Next.js can inline them
// into the client bundle at build time.
const clientRaw = {
  NEXT_PUBLIC_APP_NAME: emptyToUndefined(process.env.NEXT_PUBLIC_APP_NAME),
  NEXT_PUBLIC_APP_URL: defaultPublicAppUrl(),
  NEXT_PUBLIC_USE_BLOB:
    process.env.NEXT_PUBLIC_USE_BLOB ??
    (process.env.BLOB_READ_WRITE_TOKEN ? "true" : "false"),
};

const serverRaw = {
  ...process.env,
  DATABASE_URL: normalizeDatabaseUrl(process.env.DATABASE_URL),
  AUTH_SECRET: emptyToUndefined(process.env.AUTH_SECRET),
  INITIAL_ADMIN_ALBION_NAME: emptyToUndefined(
    process.env.INITIAL_ADMIN_ALBION_NAME,
  ),
  GUILD_TIMEZONE: emptyToUndefined(process.env.GUILD_TIMEZONE),
  STORAGE_DRIVER: emptyToUndefined(process.env.STORAGE_DRIVER),
  CRON_SECRET: emptyToUndefined(process.env.CRON_SECRET),
};

function parse<T extends z.ZodTypeAny>(
  schema: T,
  input: unknown,
  label: string,
): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  • ${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("\n");
    throw new Error(
      `Invalid ${label} environment variables:\n${issues}\n` +
        `See .env.example for the expected shape.`,
    );
  }
  return result.data;
}

const isServer = typeof window === "undefined";

export const env = {
  ...(isServer
    ? parse(serverSchema, serverRaw, "server")
    : ({} as z.infer<typeof serverSchema>)),
  ...parse(clientSchema, clientRaw, "client"),
};

export type Env = typeof env;
