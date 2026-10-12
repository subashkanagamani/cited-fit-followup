const record = (value: unknown): Record<string, unknown> => value && typeof value === "object" ? value as Record<string, unknown> : {};

export function inboxIdentity(chat: Record<string, unknown>, attendees: unknown = chat["attendees"]) {
  const people = (Array.isArray(attendees) ? attendees : []).map(record).filter(person => person["is_self"] !== true && person["is_self"] !== 1);
  const names = people.map(person => person["name"] || [person["first_name"], person["last_name"]].filter(Boolean).join(" ")).filter(Boolean);
  const person = people[0] ?? {};
  const photo = person["picture_url"] || person["avatar_url"] || person["profile_picture_url"] || person["picture"] || chat["picture_url"] || chat["avatar_url"] || chat["picture"];
  return {
    name: String(chat["name"] || names.join(", ") || chat["subject"] || ""),
    picture: typeof photo === "string" && /^https:\/\//i.test(photo) ? photo : null,
  };
}