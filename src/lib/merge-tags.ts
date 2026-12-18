/**
 * Contact fields an email campaign can personalise with, written in the email as
 * {{field}} or {{field|text to show when the contact has no value}} (e.g. {{first_name|there}}).
 * One definition used by the editor, the preview, test sends and real sends, so all four agree.
 */
export const MERGE_FIELDS = [
  { key: "first_name", label: "First name", sample: "Priya" },
  { key: "last_name", label: "Last name", sample: "Sharma" },
  { key: "company", label: "Company", sample: "Acme Pvt Ltd" },
  { key: "job_title", label: "Job title", sample: "Marketing Head" },
  { key: "city", label: "City", sample: "Chennai" },
  { key: "email", label: "Email", sample: "priya@acme.in" },
] as const;

export type MergeKey = (typeof MERGE_FIELDS)[number]["key"];
export const MERGE_LABEL: Record<string, string> = Object.fromEntries(MERGE_FIELDS.map((f) => [f.key, f.label]));

const KEYS = MERGE_FIELDS.map((f) => f.key).join("|");
/** Matches {{key}} and {{key|default}}. Group 1 is the key, group 2 the default (may be undefined). */
export const MERGE_RE = () => new RegExp(`\\{\\{\\s*(${KEYS})\\s*(?:\\|([^{}]*?))?\\s*\\}\\}`, "g");

/**
 * Replaces every merge tag with the contact's value, or the tag's default when the value is empty.
 * `escapeValue` is applied to contact values only (pass an HTML escaper when filling HTML: defaults
 * written in the editor are already part of the HTML).
 */
export function fillMergeTags(text: string, values: Record<string, string | null | undefined>, escapeValue: (v: string) => string = (v) => v) {
  return text.replace(MERGE_RE(), (_m, key: string, fallback?: string) => {
    const v = String(values[key] ?? "").trim();
    return v ? escapeValue(v) : (fallback ?? "").trim();
  });
}
