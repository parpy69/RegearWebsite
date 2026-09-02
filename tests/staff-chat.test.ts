import { describe, expect, it } from "vitest";
import {
  mentionPingsRole,
  messagePingsYou,
  parseMentionedUserIds,
  parseMentions,
  splitMentionBody,
  isStaffChatImageUrl,
} from "@/lib/staff-chat-types";

describe("staff chat mentions", () => {
  it("parses @Officer / @officers", () => {
    expect(parseMentions("hey @Officer check tally")).toEqual(["OFFICER"]);
    expect(parseMentions("@officers @admin")).toEqual(["OFFICER", "ADMIN"]);
  });

  it("pings the matching role", () => {
    expect(mentionPingsRole(["OFFICER"], "OFFICER")).toBe(true);
    expect(mentionPingsRole(["OFFICER"], "ADMIN")).toBe(false);
    expect(mentionPingsRole(["EVERYONE"], "ADMIN")).toBe(true);
  });

  it("parses @IGN user mentions", () => {
    const staff = [
      { id: "1", name: "Skadi", role: "ADMIN" },
      { id: "2", name: "Low HP", role: "OFFICER" },
    ];
    expect(parseMentionedUserIds("yo @Skadi", staff)).toEqual(["1"]);
    expect(parseMentionedUserIds("@Low HP drop chests", staff)).toEqual(["2"]);
    expect(parseMentionedUserIds("@Ska", staff)).toEqual([]);
  });

  it("pings the named user not other staff", () => {
    expect(
      messagePingsYou(
        {
          authorId: "admin",
          mentions: [],
          mentionedUserIds: ["off1"],
        },
        "off1",
        "OFFICER",
      ),
    ).toBe(true);
    expect(
      messagePingsYou(
        {
          authorId: "admin",
          mentions: [],
          mentionedUserIds: ["off1"],
        },
        "off2",
        "OFFICER",
      ),
    ).toBe(false);
  });

  it("highlights @names with spaces", () => {
    const parts = splitMentionBody("hey @Low HP go", ["Low HP", "Officer"]);
    expect(parts).toEqual([
      { text: "hey ", mention: false },
      { text: "@Low HP", mention: true },
      { text: " go", mention: false },
    ]);
  });

  it("accepts screenshot ACL urls for chat images", () => {
    expect(isStaffChatImageUrl("/api/uploads/screenshots/abcdef0123456789.png")).toBe(
      true,
    );
    expect(isStaffChatImageUrl("https://evil.com/x.png")).toBe(false);
    expect(isStaffChatImageUrl("/api/uploads/videos/abcdef0123456789.mp4")).toBe(
      false,
    );
  });
});
