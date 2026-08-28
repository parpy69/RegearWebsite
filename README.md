# REGEAR

Guild-run ZVZ death regear management for Albion Online. Members submit their
deaths (screenshot + lost items), officers see aggregated item totals so the
crafting queue is always up to date.

This repository currently ships the **project foundation only** — no live
features are wired up yet.

## Stack

- Next.js 15 (App Router) + React 19 + TypeScript
- Tailwind CSS 3 with a dark, Albion-inspired theme
- PostgreSQL via Prisma 6 (`@prisma/client`)
- `zod` for runtime env validation
- `lucide-react` icons, `clsx` + `tailwind-merge` for class composition

## Getting started

Requires **Node 20+** and a reachable PostgreSQL instance.

```bash
# 1. install dependencies (this also runs `prisma generate`)
npm install

# 2. copy the env template and fill in DATABASE_URL etc.
cp .env.example .env.local

# 3. push the placeholder schema to your DB
npm run db:push

# 4. start dev
npm run dev
```

App runs on `http://localhost:3000`. Health check: `GET /api/health`.

## Scripts

| Command              | What it does                                            |
| -------------------- | ------------------------------------------------------- |
| `npm run dev`        | Start Next.js dev server                                |
| `npm run build`      | `prisma generate` + `next build`                        |
| `npm run start`      | Serve the production build                              |
| `npm run typecheck`  | Type-only compile pass (`tsc --noEmit`)                 |
| `npm run lint`       | Next / ESLint                                           |
| `npm run test`       | Vitest unit tests (perms matrix, JWT, bcrypt, guards)   |
| `npm run test:smoke` | E2E auth smoke against a running dev server + real DB   |
| `npm run test:regear`| E2E regear-thread smoke against a running dev server    |
| `npm run db:push`    | Apply the Prisma schema to your DB (no migrate)         |
| `npm run db:migrate` | Create + apply a migration                              |
| `npm run db:seed`    | Explicit category seeder (`prisma/seed.ts`)             |
| `npm run db:studio`  | Open Prisma Studio                                      |

## Authentication & roles

- Email + password (bcrypt, cost 10). Session is a signed JWT (`jose`, HS256)
  stored in an `HttpOnly`, `SameSite=Lax` cookie named `regear_session`.
- Three roles: `MEMBER < OFFICER < ADMIN`. Officer inherits Member perms;
  Admin inherits everything.
- **Two-layer enforcement**:
  1. Edge middleware (`src/middleware.ts`) — coarse gating: unauthenticated
     users get redirected to `/login`, insufficient role goes to `/forbidden`.
     Uses the role baked into the JWT (fast, no DB hit).
  2. Server-side (`src/lib/auth.ts` + `src/lib/api.ts`) — every protected
     route handler and layout re-reads the user from the DB via
     `requireSession` / `requireMinRole` / `requirePermission`. This is the
     **authoritative** check and can't be bypassed by tampering with cookies.
- Permission matrix lives in `src/lib/permissions.ts` (single source of
  truth). Use `can(role, perm)` in views to hide UI, but always pair it with
  a server guard.

### Bootstrapping the first admin

- The **first** user to register on an empty database is promoted to `ADMIN`.
- Alternatively, set `INITIAL_ADMIN_EMAIL` in `.env` and whichever account
  registers with that email becomes admin.
- After that, admins manage roles from `/admin/users`.

### Routes

| Route                             | Access                     |
| --------------------------------- | -------------------------- |
| `/`, `/login`, `/register`        | Public                     |
| `/dashboard`, `/submit`           | Any signed-in user         |
| `/regear`                         | Any signed-in user         |
| `/regear/<slug>`                  | Any signed-in — 307→today  |
| `/regear/<slug>/<YYYY-MM-DD>`     | Any signed-in user         |
| `/officer/*`                      | OFFICER, ADMIN             |
| `/admin/*`                        | ADMIN                      |
| `POST /api/auth/register`         | Public — creates MEMBER    |
| `POST /api/auth/login`            | Public                     |
| `POST /api/auth/logout`           | Any                        |
| `GET /api/auth/me`                | Any (returns `user: null`) |
| `GET /api/admin/users`            | ADMIN                      |
| `PATCH /api/admin/users/:id/role` | ADMIN                      |

## Regear categories & daily threads

Seven fixed categories drive the whole app: **Tank, DPS, Healer, Support,
Runho BS, Rookie BS, Akorthus BS**. Each `(category, calendar day in
GUILD_TIMEZONE)` pair maps to exactly one `RegearThread` row.

- Guild "today" is computed server-side from `GUILD_TIMEZONE` (IANA tz, e.g.
  `Europe/London`), NOT the user's browser clock. See `src/lib/date.ts`.
- The homepage `/regear` renders 7 cards linking to today's canonical URL for
  each category.
- `/regear/<slug>` is a 307 to `/regear/<slug>/<today>` — issued by
  `src/middleware.ts` at the edge so we get a real HTTP redirect, not a
  `<meta refresh>` fallback.
- `getOrCreateThread(slug, date)` in `src/lib/threads.ts` is idempotent via
  Prisma upsert on the composite unique index `(categoryId, date)`. Concurrent
  callers can't race; historical threads are never overwritten (upsert body
  is empty).
- Categories are seeded lazily on first access (`ensureCategoriesSeeded()`)
  or explicitly via `npm run db:seed`.

## Layout

```
src/
├── app/                        # Next.js App Router
│   ├── (auth)/                 # /login, /register (public)
│   ├── (app)/                  # signed-in members — /dashboard, /submit, ...
│   ├── (officer)/              # OFFICER+ — /officer/*
│   ├── (admin)/                # ADMIN — /admin/*, /admin/users
│   ├── api/
│   │   ├── auth/               # login, logout, register, me
│   │   ├── admin/users/        # list + role change
│   │   └── health/             # DB probe
│   ├── forbidden/              # 403 landing
│   ├── error.tsx / loading.tsx / not-found.tsx
│   ├── layout.tsx              # root layout (fonts, header, footer)
│   └── page.tsx                # public landing
├── components/
│   ├── auth/                   # LoginForm, RegisterForm, SignOutButton
│   ├── admin/                  # UserRoleSelect
│   ├── layout/                 # SiteHeader, SiteFooter, Brand, nav
│   └── ui/                     # Button, Card, Input, Badge, Spinner, Icon…
├── lib/
│   ├── auth.ts                 # getSession, requireSession/Role/Permission
│   ├── api.ts                  # withApi / withAuth / withMinRole wrappers
│   ├── env.ts                  # zod-validated env
│   ├── nav.ts                  # nav item definitions
│   ├── password.ts             # bcryptjs hash/verify
│   ├── permissions.ts          # role/permission matrix + ownership helpers
│   ├── prisma.ts               # PrismaClient singleton
│   ├── session.ts              # JWT sign/verify + cookie options
│   └── utils.ts                # cn(), formatters
└── middleware.ts               # edge coarse-grained route guard
prisma/
└── schema.prisma               # User, Item, Submission, SubmissionItem
tests/                          # vitest unit tests
scripts/smoke-auth.mts          # e2e auth smoke script
```

## What's next

Coming in later steps:

- `/submit` flow — pick a category, upload screenshot, list lost items;
  attach submission to that day's `RegearThread`.
- `/officer` queue: approve / reject / mark regeared, filter by category & day.
- Item-total aggregation across pending submissions in a thread.
- Item catalog seeded from Albion's public item data.
- Optional: Discord OAuth as an alt login method.
