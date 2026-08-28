import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  // Emergency: production build doesn't know OWNER yet. Keep DB readable.
  const updated = await prisma.user.updateMany({
    where: { normalizedIgn: "skadi" },
    data: { role: "ADMIN" },
  });
  console.log("Skadi → ADMIN:", updated);

  // Relock the Aug 28 DPS thread we unlocked while debugging (optional restore)
  // leave unlocked — user was trying to unlock anyway
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
