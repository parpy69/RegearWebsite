import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const updated = await prisma.user.updateMany({
    where: { normalizedIgn: "skadi" },
    data: { role: "OWNER" },
  });
  console.log("promoted Skadi → OWNER:", updated);
  const rows = await prisma.user.findMany({
    select: { albionName: true, role: true },
    orderBy: { albionName: "asc" },
  });
  console.log(rows);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
