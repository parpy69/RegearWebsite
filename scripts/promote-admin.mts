import { PrismaClient } from "@prisma/client";
import { normalizeIgn } from "../src/lib/ign";

/**
 * One-shot: promote a user to ADMIN + ACTIVE by IGN.
 *
 *   npx tsx scripts/promote-admin.mts Skadi
 */
async function main() {
  const target = process.argv[2];
  if (!target) {
    console.error("Usage: tsx scripts/promote-admin.mts <IGN>");
    process.exit(2);
  }

  const prisma = new PrismaClient();
  const norm = normalizeIgn(target);

  const before = await prisma.user.findUnique({ where: { normalizedIgn: norm } });
  if (!before) {
    console.error(`No user found for IGN "${target}" (normalized: "${norm}")`);
    await prisma.$disconnect();
    process.exit(1);
  }

  const after = await prisma.user.update({
    where: { normalizedIgn: norm },
    data: { role: "ADMIN", status: "ACTIVE" },
    select: { id: true, albionName: true, role: true, status: true },
  });

  console.log(
    `Before: ${before.albionName} → role=${before.role}, status=${before.status}`,
  );
  console.log(
    `After:  ${after.albionName} → role=${after.role}, status=${after.status}`,
  );
  console.log(
    "\nDone. Sign out + sign back in so the JWT reflects the new role/status.",
  );
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error(e);
  process.exit(1);
});
