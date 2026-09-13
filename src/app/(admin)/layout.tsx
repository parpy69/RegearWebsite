import { UserRole } from "@prisma/client";
import { requireMinRole } from "@/lib/auth";
import { Container } from "@/components/ui/container";

/**
 * Shared shell for /admin/* routes.
 * Role gates live on each page (Users / Requests = OFFICER+;
 * membership approve stays ADMIN+).
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireMinRole(UserRole.OFFICER);
  return <Container className="py-10">{children}</Container>;
}
