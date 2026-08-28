import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { jsonOk, withMinRole } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withMinRole(UserRole.ADMIN, async () => {
  const users = await prisma.user.findMany({
    orderBy: [{ role: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      email: true,
      name: true,
      albionName: true,
      role: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  return jsonOk({ users });
});
