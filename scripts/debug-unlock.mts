import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const locked = await prisma.regearThread.findMany({
    where: { isLocked: true },
    take: 5,
  });
  console.log("locked threads:", locked);

  if (locked[0]) {
    const u = await prisma.regearThread.update({
      where: { id: locked[0].id },
      data: { isLocked: false, lockedAt: null, lockedById: null },
    });
    console.log("unlocked ok:", { id: u.id, isLocked: u.isLocked });
  }

  const skadi = await prisma.user.findFirst({
    where: { normalizedIgn: "skadi" },
    select: { id: true, albionName: true, role: true },
  });
  console.log("skadi:", skadi);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
