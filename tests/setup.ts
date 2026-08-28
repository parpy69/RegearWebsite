/**
 * Vitest global setup — load .env into process.env so modules importing
 * `@/lib/env` don't blow up during test collection.
 */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

const envPath = path.resolve(process.cwd(), ".env");
if (existsSync(envPath)) {
  const content = readFileSync(envPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed
      .slice(eq + 1)
      .trim()
      .replace(/^['"]|['"]$/g, "");
    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

// Belt-and-braces defaults in case .env is absent (e.g. CI).
const defaults: Record<string, string> = {
  DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/regear?schema=public",
  AUTH_SECRET: "test-secret-must-be-at-least-16-characters",
  GUILD_TIMEZONE: "UTC",
};
for (const [key, value] of Object.entries(defaults)) {
  if (!(key in process.env) || !process.env[key]) {
    (process.env as Record<string, string>)[key] = value;
  }
}
