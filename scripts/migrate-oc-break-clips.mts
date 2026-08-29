import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const legacy = await prisma.regearSubmission.findMany({
    where: {
      ocBreakVideoUrl: { not: null },
      ocBreakClips: { none: {} },
    },
    select: { id: true, ocBreakVideoUrl: true },
  });
  console.log("legacy to migrate:", legacy.length);
  for (const row of legacy) {
    if (!row.ocBreakVideoUrl) continue;
    await prisma.submissionOcBreakClip.create({
      data: {
        submissionId: row.id,
        url: row.ocBreakVideoUrl,
        sortOrder: 0,
      },
    });
  }
  console.log("done");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
