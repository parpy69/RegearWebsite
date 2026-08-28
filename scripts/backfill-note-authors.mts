import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  // Existing notes only had reviewedBy — seed note author from that for
  // rows that already have a note but no note author yet.
  const result = await prisma.$executeRaw`
    UPDATE "RegearSubmission"
    SET "reviewNoteById" = "reviewedById"
    WHERE "reviewNote" IS NOT NULL
      AND "reviewNoteById" IS NULL
      AND "reviewedById" IS NOT NULL
  `;
  console.log("backfilled reviewNoteById rows:", result);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
