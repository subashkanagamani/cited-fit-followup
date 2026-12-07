// Minimal IMAP client (server only) for one job: has this person written to the mailbox since a date?
// Used to stop sequences on reply for mailboxes connected with an app password (Gmail, Outlook, any IMAP).
import { openConn, type Conn } from "./smtp.server";

export type ImapConfig = { host: string; port: number; username: string; password: string };

const quote = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const imapDate = (d: Date) => `${d.getUTCDate()}-${MONTHS[d.getUTCMonth()]}-${d.getUTCFullYear()}`;

async function session<T>(cfg: ImapConfig, body: (run: (command: string) => Promise<string>) => Promise<T>): Promise<T> {
  const c: Conn = await openConn(cfg.host, cfg.port, true);
  let n = 0, buf = "";
  const until = async (done: (b: string) => boolean) => { while (!done(buf)) buf += await c.read(); const out = buf; buf = ""; return out; };
  try {
    const greet = await until(b => b.includes("\r\n"));
    if (!/^\* (OK|PREAUTH)/i.test(greet)) throw new Error("The mail server didn't accept the IMAP connection");
    const run = async (command: string) => {
      const tag = `a${++n}`;
      await c.write(`${tag} ${command}\r\n`);
      const out = await until(b => new RegExp(`(^|\\r\\n)${tag} (OK|NO|BAD)[^\\r\\n]*\\r\\n`).test(b));
      const status = new RegExp(`(^|\\r\\n)${tag} (OK|NO|BAD)([^\\r\\n]*)`).exec(out);
      if (status?.[2] !== "OK") throw new Error(`Mail server said: ${(status?.[3] ?? "").trim() || "command failed"}`);
      return out;
    };
    await run(`LOGIN ${quote(cfg.username)} ${quote(cfg.password)}`);
    const result = await body(run);
    try { await c.write(`a${++n} LOGOUT\r\n`); } catch { /* closing anyway */ }
    return result;
  } finally { c.close(); }
}

/** Log in and open the inbox (checks the details when connecting). */
export async function imapVerify(cfg: ImapConfig) { await session(cfg, run => run("EXAMINE INBOX")); }

/** True when the inbox has a message from `from` on or after `since`. */
export async function imapHasMessageFrom(cfg: ImapConfig, from: string, since: string) {
  return session(cfg, async run => {
    await run("EXAMINE INBOX");
    const out = await run(`SEARCH SINCE ${imapDate(new Date(since))} FROM ${quote(from)}`);
    const ids = /\* SEARCH([\d ]*)/i.exec(out)?.[1]?.trim() ?? "";
    return ids.length > 0;
  });
}
