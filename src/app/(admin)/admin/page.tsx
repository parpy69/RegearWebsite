import type { Metadata } from "next";
import Link from "next/link";
import { UserRole } from "@prisma/client";
import { requireMinRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/ui/container";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = { title: "Admin" };
export const dynamic = "force-dynamic";

export default async function AdminHome() {
  await requireMinRole(UserRole.ADMIN);

  const [total, admins, officers, members] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { role: UserRole.ADMIN } }),
    prisma.user.count({ where: { role: UserRole.OFFICER } }),
    prisma.user.count({ where: { role: UserRole.MEMBER } }),
  ]);

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Admin"
        title="System overview"
        description="Manage users, roles, and (soon) the item database."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Users" value={total} />
        <Stat label="Admins" value={admins} tone="success" />
        <Stat label="Officers" value={officers} tone="primary" />
        <Stat label="Members" value={members} tone="muted" />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Actions</CardTitle>
          <CardDescription>Available management surfaces.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-2">
          <ActionLink href="/admin/users" label="Manage users & roles" />
          <ActionLink href="/officer" label="Officer queue" />
        </CardContent>
      </Card>
    </div>
  );
}

function Stat({
  label,
  value,
  tone = "muted",
}: {
  label: string;
  value: number;
  tone?: "muted" | "primary" | "success";
}) {
  return (
    <Card>
      <CardContent className="flex items-center justify-between">
        <div>
          <p className="text-xs uppercase tracking-widest text-muted-foreground">
            {label}
          </p>
          <p className="font-display text-2xl font-bold">{value}</p>
        </div>
        <Badge tone={tone}>{label}</Badge>
      </CardContent>
    </Card>
  );
}

function ActionLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="flex items-center justify-between rounded-md border border-border bg-surface/60 px-3 py-2 text-sm hover:bg-surface-raised/70"
    >
      <span>{label}</span>
      <span aria-hidden className="text-primary">
        →
      </span>
    </Link>
  );
}
