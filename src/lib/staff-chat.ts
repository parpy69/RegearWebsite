import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  STAFF_CHAT_LIMIT,
  parseMentionedUserIds,
  parseMentions,
  type StaffChatMessageDto,
  type StaffPerson,
} from "@/lib/staff-chat-types";

export type { StaffChatMessageDto, StaffPerson } from "@/lib/staff-chat-types";
export { STAFF_CHAT_LIMIT, STAFF_CHAT_MAX_LEN } from "@/lib/staff-chat-types";

function toDto(
  r: {
    id: string;
    body: string;
    createdAt: Date;
    authorId: string;
    author: { albionName: string; role: string };
  },
  staff: StaffPerson[],
): StaffChatMessageDto {
  return {
    id: r.id,
    body: r.body,
    createdAt: r.createdAt.toISOString(),
    authorId: r.authorId,
    authorName: r.author.albionName,
    authorRole: r.author.role,
    mentions: parseMentions(r.body),
    mentionedUserIds: parseMentionedUserIds(r.body, staff),
  };
}

export async function listStaffRoster(): Promise<StaffPerson[]> {
  const rows = await prisma.user.findMany({
    where: {
      status: "ACTIVE",
      role: { in: [UserRole.OFFICER, UserRole.ADMIN, UserRole.OWNER] },
    },
    select: { id: true, albionName: true, role: true },
    orderBy: { albionName: "asc" },
    take: 80,
  });
  return rows.map((u) => ({
    id: u.id,
    name: u.albionName,
    role: u.role,
  }));
}

export async function listStaffChat(limit = STAFF_CHAT_LIMIT): Promise<{
  messages: StaffChatMessageDto[];
  staff: StaffPerson[];
}> {
  const staff = await listStaffRoster();
  const rows = await prisma.staffChatMessage.findMany({
    orderBy: { createdAt: "desc" },
    take: limit,
    include: { author: { select: { albionName: true, role: true } } },
  });
  return {
    staff,
    messages: rows.reverse().map((r) => toDto(r, staff)),
  };
}

export async function postStaffChat(
  authorId: string,
  body: string,
): Promise<StaffChatMessageDto> {
  const staff = await listStaffRoster();
  const row = await prisma.staffChatMessage.create({
    data: { authorId, body },
    include: { author: { select: { albionName: true, role: true } } },
  });
  return toDto(row, staff);
}
