import { requireSession } from "@/lib/auth";
import { Container } from "@/components/ui/container";

/**
 * Layout for authenticated member routes. Server-side auth enforcement: any
 * unauthenticated request is redirected to /login before the child renders,
 * regardless of what the middleware allowed through.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireSession();
  return <Container className="py-10">{children}</Container>;
}
