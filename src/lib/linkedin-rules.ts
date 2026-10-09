export const DAY_MS = 86_400_000;
export type SequenceCondition = "always" | "connected" | "not_connected" | "no_reply" | "replied";
export type SendingSchedule = { timezone: string; work_days: number[]; start_hour: number; end_hour: number; scheduled_start?: string | null };

export function isSendingWindow(schedule: SendingSchedule, now = new Date()) {
  if (schedule.scheduled_start && now.getTime() < new Date(schedule.scheduled_start).getTime()) return false;
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: schedule.timezone, weekday: "short", hour: "numeric", hourCycle: "h23" }).formatToParts(now);
    const weekday = parts.find((p) => p.type === "weekday")?.value;
    const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(weekday ?? "");
    const hour = Number(parts.find((p) => p.type === "hour")?.value);
    return schedule.work_days.includes(day) && hour >= schedule.start_hour && hour < schedule.end_hour;
  } catch { return false; }
}

export function conditionMatches(condition: string, connected: boolean, replied: boolean) {
  if (condition === "connected") return connected;
  if (condition === "not_connected") return !connected;
  if (condition === "no_reply") return !replied;
  if (condition === "replied") return replied;
  return condition === "always";
}

export function personalizeMessage(text: string, contact: Record<string, unknown> | null) {
  return text.replace(/\{\{\s*(first_name|last_name|job_title|city|country|email)\s*\}\}/g, (_match, key: string) => String(contact?.[key] ?? ""));
}

export function isConnectedProfile(profile: Record<string, unknown>) {
  return ["FIRST_DEGREE", "DISTANCE_1", 1].includes(profile["network_distance"] as string | number) || profile["is_relationship"] === true;
}

export function profileSlug(url: string) {
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== "linkedin.com" && !parsed.hostname.endsWith(".linkedin.com")) return null;
    const match = /^\/in\/([^/?#]+)/i.exec(parsed.pathname);
    return match?.[1] ? decodeURIComponent(match[1]) : null;
  } catch { return null; }
}
export function branchTarget(matched:boolean,step:number,total:number,yes?:number|null,no?:number|null){
 const target=matched?yes:no;
 return target&&target>step&&target<=total+1?target:step+1;
}
