import { describe, expect, it } from "vitest";
import { campaignLeadStatusCounts, classifyCampaignLead } from "@/lib/campaign-status";
import type { SequenceStep } from "@/lib/sequence-graph";

const lead = { contact_id: "lead", status: "active", connected_at: null, replied_at: null };
const task = (step_order: number, status = "pending", action = "view_profile", condition = "always") => ({ contact_id: "lead", step_order, status, action, condition });
const steps: SequenceStep[] = [
  { a: "send_invitation_plain", d: 0, m: "" },
  { a: "view_profile", d: 0, m: "", conditionOnly: true, condition: "connected", noDelay: 14 },
  { a: "send_message", d: 0, m: "Hello" },
];

describe("campaign lead statuses", () => {
  it("counts untouched leads as queued", () => {
    expect(classifyCampaignLead(lead, [task(1), task(2), task(3)], steps)).toBe("queued");
  });
  it("keeps unaccepted invitations waiting and accepted leads continuing", () => {
    const tasks = [task(1, "done", "send_invitation_plain"), task(2, "pending", "view_profile", "connected"), task(3, "pending", "send_message")];
    expect(classifyCampaignLead(lead, tasks, steps)).toBe("waiting");
    expect(classifyCampaignLead({ ...lead, connected_at: "2026-10-14" }, tasks, steps)).toBe("continuing");
  });
  it("keeps scheduled actions continuing", () => {
    expect(classifyCampaignLead(lead, [task(1, "done"), task(3, "pending", "send_message")], steps)).toBe("continuing");
  });
  it("recognizes paused leads and campaigns", () => {
    expect(classifyCampaignLead({ ...lead, status: "paused" }, [task(1)], steps)).toBe("waiting");
    expect(classifyCampaignLead(lead, [task(1)], steps, true)).toBe("waiting");
  });
  it("finishes terminal sequences but ignores untaken branches", () => {
    expect(classifyCampaignLead(lead, [task(1, "failed"), task(2, "skipped")], steps)).toBe("finished");
    expect(classifyCampaignLead(lead, [task(1, "done"), task(2, "not_taken"), task(3)], steps)).toBe("continuing");
    expect(classifyCampaignLead({ ...lead, status: "stopped" }, [task(1)], steps)).toBe("finished");
  });
  it("honors stop-on-reply", () => {
    const replied = { ...lead, replied_at: "2026-10-14", status: "replied" };
    expect(classifyCampaignLead(replied, [task(1, "done"), task(3)], steps)).toBe("finished");
    expect(classifyCampaignLead(replied, [task(1, "done"), task(3)], steps, false, false)).toBe("continuing");
  });
  it("puts reply checks in waiting", () => {
    const replySteps: SequenceStep[] = [{ a: "send_invitation_plain", d: 0, m: "" }, { a: "view_profile", d: 0, m: "", conditionOnly: true, condition: "replied" }];
    expect(classifyCampaignLead(lead, [task(1, "done"), task(2)], replySteps)).toBe("waiting");
  });
  it("counts each enrolled lead once and ignores orphan tasks", () => {
    expect(campaignLeadStatusCounts([lead, lead, { ...lead, contact_id: "second", status: "completed" }], [task(1), { ...task(1, "done"), contact_id: "orphan" }], steps)).toEqual({ finished: 1, waiting: 0, continuing: 0, queued: 1 });
  });
});