import { requireActiveSession } from "@/lib/auth";
import { Container } from "@/components/ui/container";

/**
 * Layout for authenticated member routes. Server-side auth enforcement:
 *   - Signed-out requests → /login.
 *   - Signed-in but non-ACTIVE (PENDING/SUSPENDED/etc.) → /verify.
 *
 * This is the last-line defence in addition to the edge middleware — the
 * page itself never renders anything for a user that shouldn't see it.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireActiveSession();
  return <Container className="py-10">{children}</Container>;
}
