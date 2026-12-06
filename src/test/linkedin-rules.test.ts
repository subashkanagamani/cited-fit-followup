import { describe, expect, it } from "vitest";
import { branchTarget, conditionMatches, invitationReadyAt, isInvitationLimitError, isConnectedProfile, isSendingWindow, orderLinkedinQueue, personalizeMessage, profileSlug, replyCampaign, stoppedByReply } from "@/lib/linkedin-rules";

describe("LinkedIn outreach rules", () => {
  const task = (id: string, campaign_id: string, action: string, sender_account_id = "account") => ({ id, campaign_id, action, sender_account_id });
  it("alternates invitations and views instead of completing each action batch", () => {
    const tasks = [task("v1", "A", "view_profile"), task("v2", "A", "view_profile"), task("i1", "A", "send_invitation"), task("i2", "A", "send_invitation_plain")];
    expect(orderLinkedinQueue(tasks, [{ account_id: "account", campaign_id: "A", kind: "view", created_at: "2026-10-21T07:00:00Z" }]).map(t => t.id)).toEqual(["i1", "v1", "i2", "v2"]);
  });
  it("shares turns across all active campaigns despite a large older backlog", () => {
    const tasks = [...Array.from({ length: 1000 }, (_, i) => task(`A${i}`, "A", "view_profile")), task("B", "B", "view_profile"), task("C", "C", "view_profile")];
    expect(orderLinkedinQueue(tasks, [{ account_id: "account", campaign_id: "A", kind: "view", created_at: "2026-10-21T07:00:00Z" }]).slice(0, 3).map(t => t.campaign_id)).toEqual(["B", "C", "A"]);
  });
  it("prioritizes accepted-connection messages and follow-ups within each campaign turn", () => {
    expect(orderLinkedinQueue([task("v", "A", "view_profile"), task("i", "A", "send_invitation"), task("m", "A", "send_message")], []).map(t => t.id)).toEqual(["m", "v", "i"]);
  });
  it("gives every campaign on an account both invitations and views, not one action type each", () => {
    // Two campaigns with both views and invitations waiting: each must get invitation turns.
    const tasks = [task("Av1", "A", "view_profile"), task("Av2", "A", "view_profile"), task("Ai1", "A", "send_invitation"), task("Ai2", "A", "send_invitation"),
      task("Bv1", "B", "view_profile"), task("Bv2", "B", "view_profile"), task("Bi1", "B", "send_invitation"), task("Bi2", "B", "send_invitation")];
    const order = orderLinkedinQueue(tasks, [{ account_id: "account", campaign_id: "B", kind: "invite", created_at: "2026-12-05T07:00:00Z" }, { account_id: "account", campaign_id: "A", kind: "view", created_at: "2026-12-05T07:05:00Z" }]);
    const firstFour = order.slice(0, 4).map(t => t.id);
    expect(firstFour.filter(id => id.startsWith("A")).some(id => id.includes("i"))).toBe(true);
    expect(firstFour.filter(id => id.startsWith("B")).some(id => id.includes("v"))).toBe(true);
  });
  it("keeps account rotation independent from other senders", () => {
    expect(orderLinkedinQueue([task("v", "A", "view_profile"), task("i", "A", "send_invitation")], [{ account_id: "other", campaign_id: "A", kind: "invite", created_at: "2026-10-21T07:00:00Z" }])[0]?.id).toBe("v");
  });
  it("requires a prior visit and only a two-minute minimum before an invitation", () => {
    expect(invitationReadyAt(Date.parse("2026-10-21T07:00:00Z"))).toBe(Date.parse("2026-10-21T07:02:00Z"));
  });
  const schedule = { timezone: "Asia/Kolkata", work_days: [1, 2, 3, 4, 5], start_hour: 9, end_hour: 17 };
  it("honors the account timezone, days, and exclusive closing hour", () => {
    expect(isSendingWindow(schedule, new Date("2026-10-09T04:00:00Z"))).toBe(true);
    expect(isSendingWindow(schedule, new Date("2026-10-09T11:30:00Z"))).toBe(false);
    expect(isSendingWindow(schedule, new Date("2026-10-10T04:00:00Z"))).toBe(false);
  });
  it("does not run before a scheduled launch or with an invalid timezone", () => {
    expect(isSendingWindow({ ...schedule, scheduled_start: "2026-10-12T00:00:00Z" }, new Date("2026-10-09T04:00:00Z"))).toBe(false);
    expect(isSendingWindow({ ...schedule, timezone: "invalid" })).toBe(false);
  });
  it("selects connection and reply branches", () => {
    expect(conditionMatches("connected", true, false)).toBe(true);
    expect(conditionMatches("not_connected", true, false)).toBe(false);
    expect(conditionMatches("no_reply", true, true)).toBe(false);
    expect(conditionMatches("invalid", false, false)).toBe(false);
  });
  it("routes only to forward branches or the end",()=>{expect(branchTarget(true,1,4,3,4)).toBe(3);expect(branchTarget(false,1,4,3,5)).toBe(5);expect(branchTarget(true,3,4,1)).toBe(4);expect(conditionMatches("replied",false,true)).toBe(true);});
  it("recognizes all supported first-degree relationship shapes", () => {
    expect(isConnectedProfile({ network_distance: "DISTANCE_1" })).toBe(true);
    expect(isConnectedProfile({ network_distance: "FIRST_DEGREE" })).toBe(true);
    expect(isConnectedProfile({ network_distance: "SECOND_DEGREE" })).toBe(false);
  });
  it("personalizes safely and only accepts genuine LinkedIn profile links", () => {
    expect(personalizeMessage("Hi {{first_name}}, {{job_title}} in {{city}}", { first_name: "Alex", city: "Oslo" })).toBe("Hi Alex,  in Oslo");
    expect(profileSlug("https://www.linkedin.com/in/alex-test/?x=1")).toBe("alex-test");
    expect(profileSlug("https://evil-linkedin.com/in/alex")).toBeNull();
  });
  it("pauses requests when LinkedIn reports the weekly invitation limit", () => {
    expect(isInvitationLimitError("send_invitation", "LinkedIn error 422: You have reached a temporary provider limit. Please try again later. (errors/cannot_resend_yet)")).toBe(true);
    expect(isInvitationLimitError("send_invitation_plain", "LinkedIn error 422: Cannot resend yet")).toBe(true);
    expect(isInvitationLimitError("send_invitation", "LinkedIn error 429: You've reached the weekly invitation limit")).toBe(true);
  });
  it("does not pause requests for other failures or other actions", () => {
    expect(isInvitationLimitError("send_invitation", "LinkedIn error 422: Recipient cannot be reached (errors/invalid_recipient)")).toBe(false);
    expect(isInvitationLimitError("send_invitation", "LinkedIn error 503: No client session")).toBe(false);
    expect(isInvitationLimitError("send_message", "LinkedIn error 422: Cannot resend yet")).toBe(false);
  });
});

describe("LinkedIn reply rules", () => {
  it("credits a reply to the campaign whose connection request reached the lead when no message was sent", () => {
    expect(replyCampaign("chat-1", [], [{ campaign_id: "B1" }, { campaign_id: "B1" }])).toBe("B1");
  });
  it("prefers the campaign whose message started the chat", () => {
    expect(replyCampaign("chat-2", [{ campaign_id: "A", provider_chat_id: "chat-1" }, { campaign_id: "B", provider_chat_id: "chat-2" }], [{ campaign_id: "A" }])).toBe("B");
  });
  it("credits no campaign when the outreach evidence is ambiguous", () => {
    expect(replyCampaign(undefined, [{ campaign_id: "A" }, { campaign_id: "B" }], [{ campaign_id: "A" }])).toBeNull();
    expect(replyCampaign(undefined, [], [{ campaign_id: "A" }, { campaign_id: "B" }])).toBeNull();
  });
  it("stops further steps for a lead who replied when the campaign stops on reply", () => {
    expect(stoppedByReply({ replied_at: "2026-12-02T05:54:00Z", status: "connected" }, true)).toBe(true);
    expect(stoppedByReply({ replied_at: null, status: "replied" }, true)).toBe(true);
    expect(stoppedByReply({ replied_at: "2026-12-02T05:54:00Z", status: "replied" }, false)).toBe(false);
    expect(stoppedByReply({ replied_at: null, status: "connected" }, true)).toBe(false);
  });
});
