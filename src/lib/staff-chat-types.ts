export const STAFF_CHAT_LIMIT = 80;
export const STAFF_CHAT_MAX_LEN = 400;

export type StaffMentionKey = "OFFICER" | "ADMIN" | "OWNER" | "EVERYONE";

export type StaffChatMessageDto = {
  id: string;
  body: string;
  createdAt: string;
  authorId: string;
  authorName: string;
  authorRole: string;
  mentions: StaffMentionKey[];
};

export const STAFF_MENTION_OPTIONS: {
  key: StaffMentionKey;
  token: string;
  label: string;
  hint: string;
}[] = [
  { key: "OFFICER", token: "Officer", label: "Officer", hint: "All officers" },
  { key: "ADMIN", token: "Admin", label: "Admin", hint: "Admins" },
  { key: "OWNER", token: "Owner", label: "Owner", hint: "Owners" },
  { key: "EVERYONE", token: "everyone", label: "Everyone", hint: "All staff" },
];

const ALIAS: Record<string, StaffMentionKey> = {
  officer: "OFFICER",
  officers: "OFFICER",
  admin: "ADMIN",
  admins: "ADMIN",
  owner: "OWNER",
  owners: "OWNER",
  everyone: "EVERYONE",
  staff: "EVERYONE",
  all: "EVERYONE",
};

export function parseMentions(body: string): StaffMentionKey[] {
  const found = new Set<StaffMentionKey>();
  const re = /@([A-Za-z]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) {
    const key = ALIAS[m[1].toLowerCase()];
    if (key) found.add(key);
  }
  return [...found];
}

export function mentionPingsRole(
  mentions: StaffMentionKey[],
  role: string,
): boolean {
  if (mentions.includes("EVERYONE")) return true;
  return mentions.includes(role as StaffMentionKey);
}

export function isKnownMentionToken(token: string): boolean {
  return ALIAS[token.toLowerCase()] != null;
}
