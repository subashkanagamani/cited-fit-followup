import { expect, it } from "vitest";
import { checkDeliverability } from "@/lib/deliverability";

it("gives a clean email a perfect score", () => {
  const report = checkDeliverability("Quick idea for Acme", "<p>Hi Priya, noticed your team is hiring SDRs. Thought this might help.</p>");
  expect(report.score).toBe(100);
  expect(report.issues).toHaveLength(0);
});

it("flags spam-trigger words in the subject", () => {
  const report = checkDeliverability("FREE guaranteed offer — act now!", "<p>Body text that is long enough to be fine.</p>");
  expect(report.issues.some((i) => i.severity === "high" && i.message.includes("Spam-trigger"))).toBe(true);
  expect(report.score).toBeLessThan(70);
});

it("requires an unsubscribe link for marketing emails", () => {
  const missing = checkDeliverability("Newsletter", "<p>Our monthly update with plenty of news for you.</p>", { marketing: true });
  expect(missing.issues.some((i) => i.message.includes("unsubscribe"))).toBe(true);
  const withLink = checkDeliverability("Newsletter", '<p>Update</p><a href="https://x.test/unsubscribe">Unsubscribe</a>', { marketing: true });
  expect(withLink.issues.some((i) => i.message.includes("unsubscribe"))).toBe(false);
});

it("flags link shorteners and image-only emails", () => {
  const report = checkDeliverability("Hi", '<p><img src="https://x.test/a.png"></p><a href="https://bit.ly/abc">x</a>');
  expect(report.issues.some((i) => i.message.includes("shortener"))).toBe(true);
  expect(report.issues.some((i) => i.message.includes("Image-only"))).toBe(true);
});

it("flags all-caps subjects and too many links", () => {
  const caps = checkDeliverability("AMAZING NEWS for you", "<p>Body text that is long enough to be fine.</p>");
  expect(caps.issues.some((i) => i.message.includes("ALL-CAPS"))).toBe(true);
  const manyLinks = checkDeliverability("Hi", `<p>Text</p>${'<a href="https://x.test">l</a>'.repeat(6)}`);
  expect(manyLinks.issues.some((i) => i.message.includes("links"))).toBe(true);
});
