/**
 * Neon pooled (`*-pooler*`) hosts go through PgBouncer transaction mode.
 * Prisma `$transaction` needs a real Postgres session — pooled URLs throw
 * and the UI shows "Internal server error". Prefer an unpooled URL; if we
 * only have a pooler host, strip `-pooler` so we talk to the compute directly.
 *
 * Never force `pgbouncer=true` just because we're on Vercel — that flag
 * on a direct host also breaks transactions.
 */

const UNPOOLED_ENV_KEYS = [
  "DATABASE_URL_UNPOOLED",
  "DIRECT_URL",
  "POSTGRES_URL_NON_POOLING",
  "DATABASE_URL_NON_POOLING",
] as const;

type EnvMap = Record<string, string | undefined>;

function firstEnv(
  keys: readonly string[],
  env: EnvMap,
): string | undefined {
  for (const key of keys) {
    const value = env[key]?.trim();
    if (value) return value;
  }
  return undefined;
}

function looksPooled(url: string): boolean {
  return url.includes("-pooler") || /(?:^|[?&])pgbouncer=true(?:&|$)/.test(url);
}

/** Neon: `ep-foo-pooler.region.aws.neon.tech` → `ep-foo.region.aws.neon.tech`. */
function stripNeonPoolerHost(urlStr: string): string {
  try {
    const url = new URL(urlStr);
    url.hostname = url.hostname.replace("-pooler", "");
    url.searchParams.delete("pgbouncer");
    if (!url.searchParams.has("connection_limit")) {
      url.searchParams.set("connection_limit", "5");
    }
    return url.toString();
  } catch {
    return urlStr;
  }
}

export function resolveDatabaseUrl(env: EnvMap = process.env): string | undefined {
  const explicitUnpooled = firstEnv(UNPOOLED_ENV_KEYS, env);
  if (explicitUnpooled) return explicitUnpooled;

  const raw = env.DATABASE_URL?.trim();
  if (!raw) return undefined;
  if (looksPooled(raw)) return stripNeonPoolerHost(raw);
  return raw;
}
