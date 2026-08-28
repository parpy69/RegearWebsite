import { UserRole } from "@prisma/client";
import { requireMinRole } from "@/lib/auth";
import { Container } from "@/components/ui/container";

/** Layout for admin-only routes. Enforces role server-side. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireMinRole(UserRole.ADMIN);
  return <Container className="py-10">{children}</Container>;
}
