import { PrismaClient } from "@prisma/client";
import { normalizeIgn } from "../src/lib/ign";

/**
 * One-shot: delete a user and everything they own (submissions cascade).
 *
 *   npx tsx scripts/delete-user.mts Parpy
 */
async function main() {
  const target = process.argv[2];
  if (!target) {
    console.error("Usage: tsx scripts/delete-user.mts <IGN>");
    process.exit(2);
  }

  const prisma = new PrismaClient();
  const norm = normalizeIgn(target);

  const user = await prisma.user.findUnique({ where: { normalizedIgn: norm } });
  if (!user) {
    console.log(`No user matches IGN "${target}".`);
    await prisma.$disconnect();
    return;
  }

  const subs = await prisma.regearSubmission.count({
    where: { submitterId: user.id },
  });

  // Submissions cascade-delete their items/screenshots via `onDelete: Cascade`.
  await prisma.regearSubmission.deleteMany({ where: { submitterId: user.id } });
  await prisma.user.delete({ where: { id: user.id } });

  console.log(
    `Deleted ${user.albionName} (${user.role}/${user.status}) and ${subs} submission(s).`,
  );
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error(e);
  process.exit(1);
});
