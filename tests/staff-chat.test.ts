import { describe, expect, it } from "vitest";
import { mentionPingsRole, parseMentions } from "@/lib/staff-chat-types";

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
});
