import { prisma } from "@/lib/prisma";
import {
  STAFF_CHAT_LIMIT,
  parseMentions,
  type StaffChatMessageDto,
} from "@/lib/staff-chat-types";

export type { StaffChatMessageDto } from "@/lib/staff-chat-types";
export { STAFF_CHAT_LIMIT, STAFF_CHAT_MAX_LEN } from "@/lib/staff-chat-types";

export async function listStaffChat(limit = STAFF_CHAT_LIMIT): Promise<StaffChatMessageDto[]> {
  const rows = await prisma.staffChatMessage.findMany({
    orderBy: { createdAt: "desc" },
    take: limit,
    include: { author: { select: { albionName: true, role: true } } },
  });
  return rows.reverse().map((r) => ({
    id: r.id,
    body: r.body,
    createdAt: r.createdAt.toISOString(),
    authorId: r.authorId,
    authorName: r.author.albionName,
    authorRole: r.author.role,
    mentions: parseMentions(r.body),
  }));
}

export async function postStaffChat(
  authorId: string,
  body: string,
): Promise<StaffChatMessageDto> {
  const row = await prisma.staffChatMessage.create({
    data: { authorId, body },
    include: { author: { select: { albionName: true, role: true } } },
  });
  return {
    id: row.id,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
    authorId: row.authorId,
    authorName: row.author.albionName,
    authorRole: row.author.role,
    mentions: parseMentions(row.body),
  };
}
