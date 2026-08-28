import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { jsonOk, withMinRole } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withMinRole(UserRole.ADMIN, async () => {
  const users = await prisma.user.findMany({
    orderBy: [{ status: "asc" }, { role: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      albionName: true,
      role: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      lastLoginAt: true,
    },
  });
  return jsonOk({ users });
});
