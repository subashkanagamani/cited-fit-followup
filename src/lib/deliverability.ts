export interface DeliverabilityIssue {
  severity: "high" | "medium" | "low";
  message: string;
}

export interface DeliverabilityReport {
  score: number;
  issues: DeliverabilityIssue[];
}

const SPAM_WORDS = [
  "free", "guarantee", "guaranteed", "no obligation", "risk-free", "act now", "limited time",
  "urgent", "winner", "congratulations", "cash bonus", "100%", "click here", "buy now",
  "offer expires", "make money", "earn money", "double your", "miracle", "amazing deal",
  "lowest price", "credit card", "no cost", "free trial", "$$$", "get rich", "work from home",
  "no hidden fees", "once in a lifetime", "what are you waiting for", "exclusive deal",
];

const SHORTENERS = ["bit.ly", "tinyurl", "goo.gl", "t.co/", "ow.ly", "is.gd", "buff.ly"];

const stripTags = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

/** Score an email's deliverability risk before sending. Pure and deterministic. */
export function checkDeliverability(subject: string, body: string, options?: { marketing?: boolean }): DeliverabilityReport {
  const issues: DeliverabilityIssue[] = [];
  const text = stripTags(body);
  const lowerSubject = subject.toLowerCase();
  const lowerText = text.toLowerCase();

  if (!subject.trim()) issues.push({ severity: "high", message: "Subject line is empty" });
  else if (subject.length > 78) issues.push({ severity: "low", message: "Subject line is longer than 78 characters and may be cut off" });

  const capsWords = subject.split(/\s+/).filter((word) => word.length >= 4 && word === word.toUpperCase() && /[A-Z]/.test(word));
  if (capsWords.length) issues.push({ severity: "medium", message: `Avoid ALL-CAPS words in the subject (${capsWords.slice(0, 3).join(", ")})` });

  const subjectSpam = SPAM_WORDS.filter((word) => lowerSubject.includes(word));
  if (subjectSpam.length) issues.push({ severity: "high", message: `Spam-trigger words in the subject: ${subjectSpam.slice(0, 4).join(", ")}` });

  const bodySpam = SPAM_WORDS.filter((word) => lowerText.includes(word));
  if (bodySpam.length >= 3) issues.push({ severity: "medium", message: `Several spam-trigger phrases in the body: ${bodySpam.slice(0, 4).join(", ")}` });
  else if (bodySpam.length) issues.push({ severity: "low", message: `Spam-trigger phrase in the body: ${bodySpam.slice(0, 3).join(", ")}` });

  const exclamations = (subject + " " + text).split("!").length - 1;
  if (exclamations > 3) issues.push({ severity: "medium", message: "Too many exclamation marks" });

  const links = body.match(/href=/gi)?.length ?? 0;
  if (links > 5) issues.push({ severity: "medium", message: `${links} links is a lot for one email — keep it under 5` });

  if (SHORTENERS.some((short) => body.toLowerCase().includes(short))) issues.push({ severity: "high", message: "Link shorteners (bit.ly etc.) hurt deliverability — use full links" });

  if (text.length < 20 && /<img/i.test(body)) issues.push({ severity: "high", message: "Image-only emails are often flagged — add real text" });
  else if (text.length < 20) issues.push({ severity: "medium", message: "The email body is very short" });

  if (options?.marketing && !/unsubscribe/i.test(body)) issues.push({ severity: "high", message: "Marketing emails must include an unsubscribe link" });

  const penalty = issues.reduce((sum, issue) => sum + (issue.severity === "high" ? 25 : issue.severity === "medium" ? 12 : 5), 0);
  return { score: Math.max(0, 100 - penalty), issues };
}
