import { describe, expect, it } from "vitest";
import { inboxIdentity } from "../lib/inbox-identity";
describe("inbox identity", () => {
  it("uses the lead photo, not the sender", () => {
    expect(inboxIdentity({ attendees: [{ name: "Me", is_self: true }, { name: "Lead", picture_url: "https://example.com/lead.jpg" }] })).toEqual({ name: "Lead", picture: "https://example.com/lead.jpg" });
  });
  it("supports avatar URLs", () => {
    expect(inboxIdentity({}, [{ name: "Lead", avatar_url: "https://example.com/a.jpg" }]).picture).toBe("https://example.com/a.jpg");
  });
  it("rejects unsafe URLs and preserves missing photos", () => {
    expect(inboxIdentity({ picture: "javascript:alert(1)" }).picture).toBeNull();
    expect(inboxIdentity({}).picture).toBeNull();
  });
});