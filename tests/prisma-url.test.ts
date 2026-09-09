import { describe, expect, it } from "vitest";
import { resolveDatabaseUrl } from "../src/lib/prisma-url";

describe("resolveDatabaseUrl", () => {
  it("prefers DATABASE_URL_UNPOOLED over a pooler DATABASE_URL", () => {
    expect(
      resolveDatabaseUrl({
        DATABASE_URL:
          "postgresql://u:p@ep-x-pooler.ap-southeast-2.aws.neon.tech/db?sslmode=require",
        DATABASE_URL_UNPOOLED:
          "postgresql://u:p@ep-x.ap-southeast-2.aws.neon.tech/db?sslmode=require",
      }),
    ).toBe(
      "postgresql://u:p@ep-x.ap-southeast-2.aws.neon.tech/db?sslmode=require",
    );
  });

  it("strips Neon -pooler host when no unpooled env is set", () => {
    const resolved = resolveDatabaseUrl({
      DATABASE_URL:
        "postgresql://u:p@ep-cool-name-pooler.ap-southeast-2.aws.neon.tech/db?sslmode=require&pgbouncer=true",
    });
    expect(resolved).toContain("ep-cool-name.ap-southeast-2.aws.neon.tech");
    expect(resolved).not.toContain("-pooler");
    expect(resolved).not.toContain("pgbouncer=true");
  });

  it("leaves a local / direct URL alone", () => {
    const local = "postgresql://postgres:postgres@localhost:5432/regear";
    expect(resolveDatabaseUrl({ DATABASE_URL: local })).toBe(local);
  });

  it("does not treat VERCEL=1 as a reason to force pgbouncer", () => {
    const direct =
      "postgresql://u:p@ep-cool.ap-southeast-2.aws.neon.tech/db?sslmode=require";
    expect(resolveDatabaseUrl({ DATABASE_URL: direct, VERCEL: "1" })).toBe(
      direct,
    );
  });
});
