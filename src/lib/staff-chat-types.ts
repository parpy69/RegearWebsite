export const STAFF_CHAT_LIMIT = 80;
export const STAFF_CHAT_MAX_LEN = 400;

export type StaffChatMessageDto = {
  id: string;
  body: string;
  createdAt: string;
  authorId: string;
  authorName: string;
  authorRole: string;
};
