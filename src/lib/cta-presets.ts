import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  normalizeParties,
  slotIds,
  type CompParty,
  type CtaPresetSummary,
} from "@/lib/cta-comp";
import { CtaError } from "@/lib/cta-events";

function toJson(parties: CompParty[]): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(parties)) as Prisma.InputJsonValue;
}

export async function listCtaPresets(): Promise<CtaPresetSummary[]> {
  const rows = await prisma.ctaPreset.findMany({ orderBy: { name: "asc" } });
  return rows.map((row) => {
    const parties = normalizeParties(row.parties);
    return {
      id: row.id,
      name: row.name,
      partyCount: parties.length,
      slotCount: slotIds(parties).size,
      updatedAt: row.updatedAt.toISOString(),
    };
  });
}

export async function getCtaPresetParties(id: string): Promise<CompParty[]> {
  const row = await prisma.ctaPreset.findUnique({
    where: { id },
    select: { parties: true },
  });
  if (!row) throw new CtaError(404, "Preset not found.");
  return normalizeParties(row.parties);
}

/** Same name → overwrite, so re-saving "ZvZ" updates it in place. */
export async function saveCtaPreset(
  name: string,
  parties: unknown,
  userId: string,
): Promise<string> {
  const clean = normalizeParties(parties);
  if (clean.length === 0)
    throw new CtaError(400, "A preset needs at least one party.");
  const existing = await prisma.ctaPreset.findFirst({
    where: { name: { equals: name, mode: "insensitive" } },
    select: { id: true },
  });
  if (existing) {
    await prisma.ctaPreset.update({
      where: { id: existing.id },
      data: { parties: toJson(clean) },
    });
    return existing.id;
  }
  const row = await prisma.ctaPreset.create({
    data: { name, parties: toJson(clean), createdById: userId },
    select: { id: true },
  });
  return row.id;
}

export async function renameCtaPreset(id: string, name: string): Promise<void> {
  const clash = await prisma.ctaPreset.findFirst({
    where: { name: { equals: name, mode: "insensitive" }, NOT: { id } },
    select: { id: true },
  });
  if (clash)
    throw new CtaError(409, `A preset called "${name}" already exists.`);
  const res = await prisma.ctaPreset.updateMany({
    where: { id },
    data: { name },
  });
  if (res.count === 0) throw new CtaError(404, "Preset not found.");
}

export async function deleteCtaPreset(id: string): Promise<void> {
  await prisma.ctaPreset.deleteMany({ where: { id } });
}
