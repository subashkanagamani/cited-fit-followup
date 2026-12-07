// Minimal SMTP client (server only). Works on the hosting runtime (TCP sockets)
// and in local development (Node sockets). Supports implicit TLS (465) and STARTTLS (587).

export type SmtpConfig = { host: string; port: number; secure: boolean; username: string; password: string };

export type Conn = { write(s: string): Promise<void>; read(): Promise<string>; upgrade(): Promise<void>; close(): void };

export async function openConn(host: string, port: number, implicitTls: boolean): Promise<Conn> {
  const enc = new TextEncoder(), dec = new TextDecoder();
  // Hosting runtime: cloudflare:sockets
  try {
    const mod = "cloudflare:sockets";
    const { connect } = (await import(/* @vite-ignore */ mod)) as { connect: (a: { hostname: string; port: number }, o: { secureTransport: string; allowHalfOpen: boolean }) => CfSocket };
    type CfSocket = { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array>; startTls(): CfSocket; close(): void; opened: Promise<unknown> };
    let sock = connect({ hostname: host, port }, { secureTransport: implicitTls ? "on" : "starttls", allowHalfOpen: false });
    await sock.opened;
    let reader = sock.readable.getReader(), writer = sock.writable.getWriter();
    return {
      async write(s) { await writer.write(enc.encode(s)); },
      async read() { const { value, done } = await reader.read(); if (done) throw new Error("Mail server closed the connection"); return dec.decode(value); },
      async upgrade() { reader.releaseLock(); writer.releaseLock(); sock = sock.startTls(); reader = sock.readable.getReader(); writer = sock.writable.getWriter(); },
      close() { try { sock.close(); } catch { /* closed */ } },
    };
  } catch (e) {
    if (!/cloudflare:sockets|Cannot find|not supported|ERR_UNSUPPORTED|Failed to (load|resolve)|Unknown|protocol/i.test(String(e))) throw e;
  }
  // Local development: Node sockets
  const net = await import("node:net");
  const tls = await import("node:tls");
  type S = import("node:net").Socket;
  let sock: S = implicitTls ? tls.connect({ host, port, servername: host }) : net.connect({ host, port });
  const queue: string[] = []; let waiter: ((s: string) => void) | null = null; let failure: Error | null = null;
  const attach = (s: S) => {
    s.on("data", (d: Buffer) => { const t = d.toString("utf8"); if (waiter) { const w = waiter; waiter = null; w(t); } else queue.push(t); });
    s.on("error", (err: Error) => { failure = err; if (waiter) { const w = waiter; waiter = null; w(""); } });
  };
  attach(sock);
  return {
    async write(s) { await new Promise<void>((res, rej) => sock.write(s, (err) => (err ? rej(err) : res()))); },
    async read() {
      if (queue.length) return queue.shift()!;
      const t = await new Promise<string>((res) => { waiter = res; setTimeout(() => { if (waiter === res) { waiter = null; res(""); failure ??= new Error("Mail server timed out"); } }, 20000); });
      if (failure) throw failure;
      return t;
    },
    async upgrade() {
      sock.removeAllListeners("data");
      sock = await new Promise<S>((res, rej) => { const t = tls.connect({ socket: sock, servername: host }, () => res(t)); t.once("error", rej); });
      attach(sock);
    },
    close() { sock.destroy(); },
  };
}

async function reply(c: Conn) {
  let buf = "";
  for (;;) {
    buf += await c.read();
    const lines = buf.split("\r\n").filter(Boolean);
    const last = lines[lines.length - 1] ?? "";
    if (buf.endsWith("\r\n") && /^\d{3} /.test(last)) return { code: Number(last.slice(0, 3)), text: buf };
  }
}
async function cmd(c: Conn, line: string, ok: number[]) {
  await c.write(line + "\r\n");
  const r = await reply(c);
  if (!ok.includes(r.code)) throw new Error(`Mail server said: ${r.text.trim().split("\r\n").pop()}`);
  return r;
}

const b64 = (s: string) => btoa(Array.from(new TextEncoder().encode(s), (b) => String.fromCharCode(b)).join(""));
const hdr = (v: string) => (/^[\x20-\x7E]*$/.test(v) ? v : `=?UTF-8?B?${b64(v)}?=`);

export function buildMime(o: { from: string; fromName?: string; to: string; subject: string; html: string; messageId: string; inReplyTo?: string | null }) {
  const boundary = `b_${crypto.randomUUID()}`;
  const text = o.html.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ");
  const wrap = (s: string) => b64(s).replace(/.{1,76}/g, "$&\r\n");
  return [
    `From: ${o.fromName ? `${hdr(o.fromName)} <${o.from}>` : o.from}`,
    `To: ${o.to}`,
    `Subject: ${hdr(o.subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: ${o.messageId}`,
    ...(o.inReplyTo ? [`In-Reply-To: ${o.inReplyTo}`, `References: ${o.inReplyTo}`] : []),
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`, 'Content-Type: text/plain; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", wrap(text),
    `--${boundary}`, 'Content-Type: text/html; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", wrap(o.html),
    `--${boundary}--`, "",
  ].join("\r\n");
}

/** Log in only (used to verify details when connecting). */
export async function smtpVerify(cfg: SmtpConfig) { await smtpSession(cfg, async () => {}); }

export async function smtpSend(cfg: SmtpConfig, from: string, to: string, mime: string) {
  await smtpSession(cfg, async (c) => {
    await cmd(c, `MAIL FROM:<${from}>`, [250]);
    await cmd(c, `RCPT TO:<${to}>`, [250, 251]);
    await cmd(c, "DATA", [354]);
    await cmd(c, mime.replace(/\r\n\./g, "\r\n..") + "\r\n.", [250]);
  });
}

async function smtpSession(cfg: SmtpConfig, body: (c: Conn) => Promise<void>) {
  const implicit = cfg.secure || cfg.port === 465;
  const c = await openConn(cfg.host, cfg.port, implicit);
  try {
    const greet = await reply(c);
    if (greet.code !== 220) throw new Error(`Mail server said: ${greet.text.trim()}`);
    let ehlo = await cmd(c, "EHLO revologic.app", [250]);
    if (!implicit) {
      if (!/STARTTLS/i.test(ehlo.text)) throw new Error("This mail server doesn't offer a secure connection on this port. Try port 465.");
      await cmd(c, "STARTTLS", [220]);
      await c.upgrade();
      ehlo = await cmd(c, "EHLO revologic.app", [250]);
    }
    if (/AUTH[^\r\n]*PLAIN/i.test(ehlo.text)) {
      await cmd(c, `AUTH PLAIN ${b64(`\0${cfg.username}\0${cfg.password}`)}`, [235]).catch((e) => { throw new Error(`Login failed — check the email and app password. ${(e as Error).message}`); });
    } else {
      await cmd(c, "AUTH LOGIN", [334]);
      await cmd(c, b64(cfg.username), [334]);
      await cmd(c, b64(cfg.password), [235]).catch((e) => { throw new Error(`Login failed — check the email and app password. ${(e as Error).message}`); });
    }
    await body(c);
    await c.write("QUIT\r\n").catch(() => {});
  } finally { c.close(); }
}
