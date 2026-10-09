import { describe, expect, it } from "vitest";
import { branchTarget, conditionMatches, isConnectedProfile, isSendingWindow, personalizeMessage, profileSlug } from "@/lib/linkedin-rules";

describe("LinkedIn outreach rules", () => {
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
});