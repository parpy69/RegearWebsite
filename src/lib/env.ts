import { z } from "zod";

/**
 * Runtime-validated environment configuration.
 *
 * Import `env` from this module anywhere in the app instead of touching
 * `process.env` directly. This makes the required config explicit and
 * fails fast at boot when something is missing.
 */

const serverSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  DATABASE_URL: z.string().url("DATABASE_URL must be a valid connection string"),
  AUTH_SECRET: z
    .string()
    .min(16, "AUTH_SECRET must be at least 16 characters"),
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
   * Storage driver for uploads. Only `local` is currently implemented, but
   * the storage layer is structured so adding `s3`/`r2` is a one-file change.
   */
  STORAGE_DRIVER: z.enum(["local"]).default("local"),
  /** Where the `local` driver writes files. Defaults to <repo>/uploads. */
  UPLOAD_DIR: z.string().optional(),
});

const clientSchema = z.object({
  NEXT_PUBLIC_APP_NAME: z.string().default("REGEAR"),
  NEXT_PUBLIC_APP_URL: z
    .string()
    .url()
    .default("http://localhost:3000"),
});

// NEXT_PUBLIC_* vars must be referenced explicitly so Next.js can inline them
// into the client bundle at build time.
const clientRaw = {
  NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME,
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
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
  ...(isServer ? parse(serverSchema, process.env, "server") : ({} as z.infer<typeof serverSchema>)),
  ...parse(clientSchema, clientRaw, "client"),
};

export type Env = typeof env;
