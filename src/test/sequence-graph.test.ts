import { describe, it, expect } from "vitest";
import { insertSequenceStep, nextTarget, removeSequenceStep, reachableSequenceSteps, type SequenceStep } from "@/lib/sequence-graph";

const step = (overrides: Partial<SequenceStep> = {}): SequenceStep => ({ a: "view_profile", m: "", d: 0, ...overrides });
describe("sequence graph targets", () => {
  it("adds independent Yes and No paths without moving the other end", () => {
    const initial = [step({ condition: "connected", yes: 2, no: 2 })];
    const yes = insertSequenceStep(initial, 0, "yes", "send_message");
    expect(yes[0]?.yes).toBe(2);
    expect(yes[0]?.no).toBe(3);
    const both = insertSequenceStep(yes, 0, "no", "withdraw_invitation");
    expect(both[0]?.yes).toBe(3);
    expect(both[0]?.no).toBe(2);
    expect(nextTarget(both, 1, "yes")).toBe(4);
    expect(reachableSequenceSteps(both).size).toBe(3);
  });
  it("appends steps and extends terminal paths", () => {
    const steps = insertSequenceStep([step()], null, "yes", "send_message");
    expect(nextTarget(steps, 0, "yes")).toBe(2);
    expect(nextTarget(steps, 1, "yes")).toBe(3);
  });
  it("preserves jumps and bypasses removed steps", () => {
    const steps = [step({ yes: 3, no: 4, condition: "connected" }), step({ yes: 4 }), step({ yes: 4 })];
    const removed = removeSequenceStep(steps, 1);
    expect(removed[0]?.yes).toBe(2);
    expect(removed[0]?.no).toBe(3);
    const bypass = removeSequenceStep([step({ yes: 2 }), step({ yes: 4 }), step()], 1);
    expect(bypass[0]?.yes).toBe(3);
  });
  it("flags unreachable steps and rejects backward targets", () => {
    expect(reachableSequenceSteps([step({ yes: 3 }), step()]).size).toBe(1);
    expect(nextTarget([step({ yes: 1 }), step()], 0, "yes")).toBe(2);
  });
});