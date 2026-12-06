export type SequenceAction = "view_profile" | "send_invitation" | "send_invitation_plain" | "send_message" | "withdraw_invitation" | "send_email" | "send_whatsapp";
export type SequenceStep = { a: SequenceAction; d: number; m: string; personalized?: Record<string, { subject: string; body: string }>; nextDelay?: number; yesDelay?: number; noDelay?: number; conditionOnly?: boolean; condition?: "always" | "connected" | "not_connected" | "no_reply" | "replied" | undefined; yes?: number | undefined; no?: number | undefined; b?: string | undefined; test?: import("./sequence-extras").StepTest | undefined; do?: import("./sequence-extras").StepExtra | undefined; newThread?: boolean | undefined; position?: { x: number; y: number } | undefined };

export function nextTarget(steps: SequenceStep[], index: number, branch: "yes" | "no") {
  const value = steps[index]?.[branch];
  return value && value > index + 1 && value <= steps.length + 1 ? value : index + 2;
}

// Materialize implicit edges before changing indices, including the end sentinel.
export function insertSequenceStep(steps: SequenceStep[], source: number | null, branch: "yes" | "no", action: SequenceAction): SequenceStep[] {
  const at = source === null ? steps.length : source + 1;
  const remap = (target: number) => target > at ? target + 1 : target;
  const originalTarget = source === null ? steps.length + 1 : nextTarget(steps, source, branch);
  const next: SequenceStep[] = steps.map((step, i) => ({ ...step, position: undefined, yes: source === null && nextTarget(steps, i, "yes") === steps.length + 1 ? at + 1 : remap(nextTarget(steps, i, "yes")), no: source === null && nextTarget(steps, i, "no") === steps.length + 1 ? at + 1 : remap(nextTarget(steps, i, "no")) }));
  const sourceStep = source === null ? undefined : steps[source];
  const pendingDelay = sourceStep?.condition && sourceStep.condition !== "always" ? sourceStep[branch === "yes" ? "yesDelay" : "noDelay"] : sourceStep?.nextDelay;
  next.splice(at, 0, { a: action, d: pendingDelay ?? (steps.length ? 1 : 0), m: ["send_message", "send_invitation", "send_email", "send_whatsapp"].includes(action) ? "Hi {{first_name}}, " : "", condition: "always", yes: remap(originalTarget) });
  const parent = source === null ? undefined : next[source];
  if (source !== null && parent) next[source] = { ...parent, [branch]: at + 1 };
  return next;
}

export function removeSequenceStep(steps: SequenceStep[], index: number): SequenceStep[] {
  const bypass = nextTarget(steps, index, "yes");
  const remap = (target: number) => { const resolved = target === index + 1 ? bypass : target; return resolved > index + 1 ? resolved - 1 : resolved; };
  return steps.flatMap((step, i) => i === index ? [] : [{ ...step, position: undefined, yes: remap(nextTarget(steps, i, "yes")), no: remap(nextTarget(steps, i, "no")) }]);
}

export function reachableSequenceSteps(steps: SequenceStep[]) {
  const seen = new Set<number>();
  const visit = (index: number) => { if (index >= steps.length || seen.has(index)) return; seen.add(index); visit(nextTarget(steps, index, "yes") - 1); if (steps[index]?.condition && steps[index].condition !== "always") visit(nextTarget(steps, index, "no") - 1); };
  if (steps.length) visit(0);
  return seen;
}