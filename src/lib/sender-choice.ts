// Picks the newsletter sender for a campaign from the workspace's verified domains and senders.
// Works with both the multi-sender config and the older single-sender one.
type Cfg = Record<string, unknown> | null | undefined;
type Sender = { id: string; email: string; name: string; reply_to?: string; is_default?: boolean };
type Domain = { domain: string; status: string };

export type ChosenSender = { email: string; name: string; replyTo: string; verified: boolean };

export function sendersOf(cfg: Cfg): (Sender & { verified: boolean })[] {
  if (!cfg) return [];
  const domains = (cfg["domains"] as Domain[] | undefined) ?? (cfg["domain"] ? [{ domain: String(cfg["domain"]), status: String(cfg["status"] ?? "") }] : []);
  const managed = cfg["mode"] === "managed";
  const list = (cfg["senders"] as Sender[] | undefined) ?? (cfg["from_email"] ? [{ id: "00000000-0000-4000-8000-000000000001", email: String(cfg["from_email"]), name: String(cfg["from_name"] ?? ""), is_default: true }] : []);
  return list.map(s => {
    const d = domains.find(x => x.domain === (s.email.split("@")[1] ?? "").toLowerCase());
    return { ...s, verified: !managed || d?.status === "verified" };
  });
}

/** The campaign's chosen sender when it is still valid, otherwise the workspace default. */
export function chooseSender(cfg: Cfg, wanted?: string | null): ChosenSender | null {
  const all = sendersOf(cfg);
  const pick = (wanted && all.find(s => s.email === wanted.toLowerCase())) || all.find(s => s.is_default) || all[0];
  if (!pick) return null;
  return { email: pick.email, name: pick.name, replyTo: pick.reply_to ?? "", verified: pick.verified };
}
