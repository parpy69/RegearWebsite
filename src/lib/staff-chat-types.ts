export const STAFF_CHAT_LIMIT = 80;
export const STAFF_CHAT_MAX_LEN = 400;

/** ACL URLs produced by `uploadMediaViaBlob(..., "screenshots")` / `saveScreenshot`. */
export const STAFF_CHAT_IMAGE_URL_RE =
  /^\/api\/uploads\/screenshots\/[A-Za-z0-9._-]+$/;

export function isStaffChatImageUrl(url: string): boolean {
  return STAFF_CHAT_IMAGE_URL_RE.test(url);
}

export type StaffMentionKey = "OFFICER" | "ADMIN" | "OWNER" | "EVERYONE";

export type StaffPerson = {
  id: string;
  name: string;
  role: string;
};

export type StaffChatMessageDto = {
  id: string;
  body: string;
  createdAt: string;
  authorId: string;
  authorName: string;
  authorRole: string;
  mentions: StaffMentionKey[];
  mentionedUserIds: string[];
  imageUrl: string | null;
  editedAt: string | null;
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

export function parseMentionedUserIds(
  body: string,
  staff: StaffPerson[],
): string[] {
  const lower = body.toLowerCase();
  const ids: string[] = [];
  const sorted = [...staff].sort((a, b) => b.name.length - a.name.length);
  for (const s of sorted) {
    const needle = `@${s.name.toLowerCase()}`;
    let from = 0;
    while (from < lower.length) {
      const i = lower.indexOf(needle, from);
      if (i < 0) break;
      const before = i === 0 ? " " : lower[i - 1];
      if (before && !/\s/.test(before)) {
        from = i + 1;
        continue;
      }
      const end = i + needle.length;
      const next = lower[end];
      if (!next || /[^a-z0-9_]/.test(next)) {
        ids.push(s.id);
        break;
      }
      from = i + 1;
    }
  }
  return [...new Set(ids)];
}

export function mentionPingsRole(
  mentions: StaffMentionKey[],
  role: string,
): boolean {
  if (mentions.includes("EVERYONE")) return true;
  return mentions.includes(role as StaffMentionKey);
}

export function messagePingsYou(
  msg: {
    authorId: string;
    mentions?: StaffMentionKey[];
    mentionedUserIds?: string[];
  },
  selfId: string,
  selfRole: string,
): boolean {
  if (msg.authorId === selfId) return false;
  if (mentionPingsRole(msg.mentions ?? [], selfRole)) return true;
  return (msg.mentionedUserIds ?? []).includes(selfId);
}

export function isKnownMentionToken(
  token: string,
  staffNames: string[] = [],
): boolean {
  if (ALIAS[token.toLowerCase()] != null) return true;
  const t = token.toLowerCase();
  return staffNames.some((n) => n.toLowerCase() === t);
}

/** Longest-first tokens for highlighting @role and @IGN. */
export function mentionHighlightTokens(staff: StaffPerson[]): string[] {
  const tokens = new Set<string>([
    ...Object.keys(ALIAS),
    ...STAFF_MENTION_OPTIONS.map((o) => o.token),
    ...staff.map((s) => s.name),
  ]);
  return [...tokens].sort((a, b) => b.length - a.length);
}

export function splitMentionBody(
  body: string,
  tokens: string[],
): { text: string; mention: boolean }[] {
  const out: { text: string; mention: boolean }[] = [];
  const lower = body.toLowerCase();
  let i = 0;
  while (i < body.length) {
    if (body[i] !== "@") {
      let j = i + 1;
      while (j < body.length && body[j] !== "@") j++;
      out.push({ text: body.slice(i, j), mention: false });
      i = j;
      continue;
    }
    const rest = lower.slice(i + 1);
    const hit = tokens.find((t) => rest.startsWith(t.toLowerCase()));
    if (!hit) {
      out.push({ text: "@", mention: false });
      i += 1;
      continue;
    }
    const end = i + 1 + hit.length;
    const next = body[end];
    if (next && /[A-Za-z0-9_]/.test(next) && !hit.includes(" ")) {
      out.push({ text: "@", mention: false });
      i += 1;
      continue;
    }
    out.push({ text: body.slice(i, end), mention: true });
    i = end;
  }
  return out;
}
