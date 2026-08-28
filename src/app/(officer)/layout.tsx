import { UserRole } from "@prisma/client";
import { requireMinRole } from "@/lib/auth";
import { Container } from "@/components/ui/container";

/** Layout for officer-only routes. Enforces role server-side. */
export default async function OfficerLayout({ children }: { children: React.ReactNode }) {
  await requireMinRole(UserRole.OFFICER);
  return <Container className="py-10">{children}</Container>;
}
