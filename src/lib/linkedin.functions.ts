import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const AccountInput = z.object({ accountId: z.string().uuid(), cursor: z.string().max(3000).optional() });

export const linkedinInbox = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => AccountInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: account } = await db.from("unipile_accounts").select("unipile_account_id").eq("id", data.accountId).eq("user_id", context.userId).maybeSingle();
    if (!account) throw new Error("Choose one of your own LinkedIn accounts");
    const { loadUnipile } = await import("./unipile.server");
    const up = await loadUnipile();
    if (!up) throw new Error("Unipile is not connected");
    const result = await up.call(`/chats?account_id=${encodeURIComponent(account.unipile_account_id)}&limit=30${data.cursor ? `&cursor=${encodeURIComponent(data.cursor)}` : ""}`);
    return { items: ((result["items"] ?? []) as Record<string, unknown>[]).map((chat) => ({ id: String(chat["id"] ?? ""), name: String(chat["name"] ?? chat["subject"] ?? ""), unread_count: Number(chat["unread_count"] ?? 0) })), cursor: (result["cursor"] ?? null) as string | null };
  });

const ChatInput = AccountInput.extend({ chatId: z.string().min(1).max(500) });
export const linkedinMessages = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => ChatInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: account } = await db.from("unipile_accounts").select("unipile_account_id").eq("id", data.accountId).eq("user_id", context.userId).maybeSingle();
    if (!account) throw new Error("Choose one of your own LinkedIn accounts");
    const { loadUnipile } = await import("./unipile.server");
    const up = await loadUnipile();
    if (!up) throw new Error("Unipile is not connected");
    const chat = await up.call(`/chats/${encodeURIComponent(data.chatId)}`);
    if (chat["account_id"] !== account.unipile_account_id) throw new Error("This conversation belongs to another account");
    const result = await up.call(`/chats/${encodeURIComponent(data.chatId)}/messages?limit=50${data.cursor ? `&cursor=${encodeURIComponent(data.cursor)}` : ""}`);
    return { items: ((result["items"] ?? []) as Record<string, unknown>[]).map((message) => ({ id: String(message["id"] ?? ""), text: String(message["text"] ?? ""), timestamp: String(message["timestamp"] ?? ""), is_sender: !!message["is_sender"] })), cursor: (result["cursor"] ?? null) as string | null };
  });

export const replyLinkedinMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => ChatInput.extend({ text: z.string().trim().min(1).max(4000) }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: account } = await db.from("unipile_accounts").select("*").eq("id", data.accountId).eq("user_id", context.userId).maybeSingle();
    if (!account) throw new Error("Choose one of your own LinkedIn accounts");
    if (account.paused || account.status !== "ok") throw new Error("Your LinkedIn account is paused or needs reconnecting");
    const { loadUnipile } = await import("./unipile.server");
    const up = await loadUnipile();
    if (!up) throw new Error("Unipile is not connected");
    const chat = await up.call(`/chats/${encodeURIComponent(data.chatId)}`);
    if (chat["account_id"] !== account.unipile_account_id) throw new Error("This conversation belongs to another account");
    const fd = new FormData(); fd.append("text", data.text);
    await up.call(`/chats/${encodeURIComponent(data.chatId)}/messages`, { method: "POST", body: fd });
    return { ok: true };
  });

export const saveLinkedinAccountControls = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid(), paused: z.boolean(), min_interval_minutes: z.number().int().min(5).max(120) }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: manager } = await context.supabase.rpc("is_manager", { _user_id: context.userId });
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    let query = db.from("unipile_accounts").update({ paused: data.paused, min_interval_minutes: data.min_interval_minutes }).eq("id", data.id);
    if (!manager) query = query.eq("user_id", context.userId);
    const { data: result, error } = await query.select("id").maybeSingle();
    if (error) throw new Error(error.message);
    if (!result) throw new Error("You can only change your own account");
    return { ok: true };
  });

export const refreshLinkedinAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: manager } = await context.supabase.rpc("is_manager", { _user_id: context.userId });
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    let query = db.from("unipile_accounts").select("*").eq("id", data.id);
    if (!manager) query = query.eq("user_id", context.userId);
    const { data: account } = await query.maybeSingle();
    if (!account) throw new Error("Account not found");
    const { loadUnipile } = await import("./unipile.server");
    const up = await loadUnipile();
    if (!up) throw new Error("Unipile is not connected");
    const result = await up.call(`/accounts/${encodeURIComponent(account.unipile_account_id)}`);
    const sources = (result["sources"] ?? []) as { status?: string }[];
    const healthy = sources.length > 0 && sources.every((source) => source.status === "OK");
    await db.from("unipile_accounts").update({ status: healthy ? "ok" : "needs_attention", last_checked_at: new Date().toISOString(), last_error: healthy ? null : "LinkedIn connection needs attention. Reconnect the account." }).eq("id", account.id);
    return { healthy };
  });

export const launchLinkedinCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid(), senderId: z.string().uuid().nullable() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: campaign, error } = await context.supabase.from("linkedin_campaigns").select("automated").eq("id", data.id).single();
    if (error || !campaign) throw new Error("Campaign not found");
    if (campaign.automated) {
      const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
      const { data: account } = await db.from("unipile_accounts").select("id, paused, status").eq("id", data.senderId ?? "").eq("user_id", context.userId).maybeSingle();
      if (!account || account.paused || account.status !== "ok") throw new Error("Choose your own active LinkedIn account");
    }
    const { data: added, error: launchError } = await context.supabase.rpc("launch_linkedin_campaign", { _campaign: data.id, ...(data.senderId ? { _sender: data.senderId } : {}) });
    if (launchError) throw new Error(launchError.message);
    return { added: added ?? 0 };
  });