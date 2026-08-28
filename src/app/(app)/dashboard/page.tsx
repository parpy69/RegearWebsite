import type { Metadata } from "next";
import Link from "next/link";
import { UserRole } from "@prisma/client";
import { requireActiveSession } from "@/lib/auth";
import { permissionsFor, hasAtLeastRole } from "@/lib/permissions";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui/container";

export const metadata: Metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

const roleTone: Record<UserRole, "muted" | "primary" | "success" | "warning"> = {
  MEMBER: "muted",
  OFFICER: "primary",
  ADMIN: "success",
  OWNER: "warning",
};

export default async function DashboardPage() {
  const { user, expiresAt } = await requireActiveSession();
  const permissions = permissionsFor(user.role);
  const isOfficer = hasAtLeastRole(user.role, UserRole.OFFICER);
  const isAdmin = hasAtLeastRole(user.role, UserRole.ADMIN);

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow={`Signed in as ${user.role.toLowerCase()}`}
        title={`Welcome, ${user.albionName}`}
        description="Here's your regear dashboard. Feature slices ship in follow-up steps."
      />

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Identity</CardTitle>
            <CardDescription>What we associate submissions with.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Albion" value={user.albionName} mono />
            <Row
              label="Role"
              value={
                <Badge tone={roleTone[user.role]}>{user.role}</Badge>
              }
            />
            <Row
              label="Status"
              value={
                <Badge tone="success">{user.status}</Badge>
              }
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Quick actions</CardTitle>
            <CardDescription>Where you can go from here.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <QuickLink href="/regear" label="Browse regear threads" />
            <QuickLink href="/submit" label="Submit a death" disabled note="Coming soon" />
            {isOfficer ? (
              <QuickLink href="/officer" label="Officer queue" />
            ) : null}
            {isAdmin ? <QuickLink href="/admin/users" label="Manage users" /> : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Session</CardTitle>
            <CardDescription>Cookie-based JWT session.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Expires" value={expiresAt.toLocaleString()} />
            <Row label="Permissions" value={String(permissions.length)} />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Your permissions</CardTitle>
          <CardDescription>
            Effective permissions for the <span className="text-primary">{user.role}</span>{" "}
            role. Enforcement lives on the server, not in the UI.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="grid grid-cols-1 gap-2 font-mono text-xs sm:grid-cols-2 lg:grid-cols-3">
            {permissions
              .slice()
              .sort()
              .map((p) => (
                <li
                  key={p}
                  className="rounded-md border border-border bg-surface/60 px-2.5 py-1.5 text-muted-foreground"
                >
                  {p}
                </li>
              ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}

function Row({
  label,
  value,
  mono,
}: {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-xs uppercase tracking-widest text-muted-foreground">
        {label}
      </span>
      <span
        className={
          mono
            ? "truncate font-mono text-xs text-foreground"
            : "text-sm text-foreground"
        }
      >
        {value}
      </span>
    </div>
  );
}

function QuickLink({
  href,
  label,
  disabled,
  note,
}: {
  href: string;
  label: string;
  disabled?: boolean;
  note?: string;
}) {
  const inner = (
    <div
      className={[
        "flex items-center justify-between rounded-md border border-border bg-surface/60 px-3 py-2 text-sm transition-colors",
        disabled ? "opacity-60" : "hover:bg-surface-raised/70",
      ].join(" ")}
    >
      <span>{label}</span>
      {note ? (
        <span className="text-[0.65rem] uppercase tracking-widest text-muted-foreground/70">
          {note}
        </span>
      ) : (
        <span aria-hidden className="text-primary">
          →
        </span>
      )}
    </div>
  );
  if (disabled) return inner;
  return <Link href={href}>{inner}</Link>;
}
