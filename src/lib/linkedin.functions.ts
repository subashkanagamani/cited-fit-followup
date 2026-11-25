import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { inboxIdentity } from "./inbox-identity";

const AccountInput = z.object({ accountId: z.string().uuid(), cursor: z.string().max(3000).optional() });

export const linkedinInbox = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => AccountInput.parse(input))
  .handler(async ({ data, context }) => {
    const {authorizedAccount}=await import("./outreach.server");
    const {db,account,up}=await authorizedAccount(data.accountId,context.userId);
    const result = await up.call(`/chats?account_id=${encodeURIComponent(account.unipile_account_id)}&limit=30${data.cursor ? `&cursor=${encodeURIComponent(data.cursor)}` : ""}`);
    const {data:metadata,error}=await db.from("outreach_conversations").select("*").eq("account_id",account.id);if(error)throw error;
    const rawChats = (result["items"] ?? []) as Record<string, unknown>[];
    const pending = rawChats.filter(chat => {
      const meta = metadata?.find(item => item.chat_id === chat["id"]);
      return !inboxIdentity(chat).picture && !meta?.picture;
    });
    // Resolve chat attendees, not full profiles: this does not perform LinkedIn profile views.
    const resolved: { account_id: string; chat_id: string; name: string; picture: string | null; owner_id: string }[] = [];
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(5, pending.length) }, async () => {
      while (next < pending.length) {
        const chat = pending[next++];
        if (!chat?.["id"]) continue;
        try {
          const attendees = await up.call(`/chats/${encodeURIComponent(String(chat["id"]))}/attendees`);
          const identity = inboxIdentity(chat, attendees["items"]);
          if (identity.name) chat["name"] = identity.name;
          if (identity.picture) chat["picture"] = identity.picture;
          if (identity.picture) resolved.push({ account_id: account.id, chat_id: String(chat["id"]), name: identity.name || "LinkedIn conversation", picture: identity.picture, owner_id: account.user_id });
        } catch (error) { console.error("Inbox attendee lookup failed", error instanceof Error ? error.message : "Unknown error"); }
      }
    }));
    if (resolved.length) {
      const { error: cacheError } = await db.from("outreach_conversations").upsert(resolved, { onConflict: "account_id,chat_id" });
      if (cacheError) console.error("Inbox photo cache failed", cacheError.message);
    }
    return { items: ((result["items"] ?? []) as Record<string, unknown>[]).map((chat) => {const meta=metadata?.find(m=>m.chat_id===chat["id"]); const identity = inboxIdentity(chat); const lastMessage = (chat["last_message"] ?? null) as Record<string, unknown> | null; return { id: String(chat["id"] ?? ""), name: identity.name || meta?.name || "LinkedIn conversation", picture: identity.picture || meta?.picture || null, unread_count: Number(chat["unread_count"] ?? 0),labels:meta?.labels??[],classification:meta?.classification??"unclassified",sentiment:meta?.sentiment??"unknown",sentiment_reason:meta?.sentiment_reason??null,assignee_id:meta?.assignee_id??null,remind_at:meta?.remind_at??null,contact_id:meta?.contact_id??null,preview_text:lastMessage?String(lastMessage["text"]??""):"",preview_at:lastMessage?String(lastMessage["timestamp"]??""):"",preview_mine:lastMessage?!!lastMessage["is_sender"]:false };}), cursor: (result["cursor"] ?? null) as string | null };
  });

const ChatInput = AccountInput.extend({ chatId: z.string().min(1).max(500) });
export const linkedinMessages = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => ChatInput.parse(input))
  .handler(async ({ data, context }) => {
    const {authorizedAccount}=await import("./outreach.server");
    const {db,account,up}=await authorizedAccount(data.accountId,context.userId);
    const chat = await up.call(`/chats/${encodeURIComponent(data.chatId)}`);
    if (chat["account_id"] !== account.unipile_account_id) throw new Error("This conversation belongs to another account");
    const result = await up.call(`/chats/${encodeURIComponent(data.chatId)}/messages?limit=50${data.cursor ? `&cursor=${encodeURIComponent(data.cursor)}` : ""}`);
    const attendees=await up.call(`/chats/${encodeURIComponent(data.chatId)}/attendees`);
    const people=((attendees["items"]??[]) as Record<string,unknown>[]).filter(a=>!a["is_self"]);
    const identity = inboxIdentity(chat, people);
    const name = identity.name || "LinkedIn conversation";
    const {error:metaError}=await db.from("outreach_conversations").upsert({account_id:account.id,chat_id:data.chatId,name,...(identity.picture ? {picture:identity.picture} : {}),owner_id:account.user_id},{onConflict:"account_id,chat_id"});if(metaError)throw metaError;
    return { items: ((result["items"] ?? []) as Record<string, unknown>[]).map((message) => ({ id: String(message["id"] ?? ""), text: String(message["text"] ?? ""), timestamp: String(message["timestamp"] ?? ""), is_sender: !!message["is_sender"] })), cursor: (result["cursor"] ?? null) as string | null, name, picture: identity.picture };
  });

export const replyLinkedinMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => ChatInput.extend({ text: z.string().trim().min(1).max(4000) }).parse(input))
  .handler(async ({ data, context }) => {
    const {authorizedAccount}=await import("./outreach.server");
    const {db,account,up}=await authorizedAccount(data.accountId,context.userId,true);
    const chat = await up.call(`/chats/${encodeURIComponent(data.chatId)}`);
    if (chat["account_id"] !== account.unipile_account_id) throw new Error("This conversation belongs to another account");
    const {data:meta}=await db.from("outreach_conversations").select("contact_id").eq("account_id",account.id).eq("chat_id",data.chatId).maybeSingle();
    const { reserveCost } = await import('./cost-controls.server');
    await reserveCost({ workspace: account.workspace_id, category: 'linkedin', key: `linkedin-reply:${crypto.randomUUID()}` });
    const {data:event,error:reserveError}=await db.rpc("outreach_reserve_action",{_account:account.id,_kind:"message",...(meta?.contact_id?{_contact:meta.contact_id}:{})});if(reserveError)throw reserveError;
    const fd = new FormData(); fd.append("text", data.text);
    try{await up.call(`/chats/${encodeURIComponent(data.chatId)}/messages`, { method: "POST", body: fd });await db.from("outreach_action_events").update({status:"sent"}).eq("id",event);}
    catch(e){await db.from("outreach_action_events").update({status:"uncertain",error:(e as Error).message}).eq("id",event);throw e;}
    return { ok: true };
  });

export const saveLinkedinAccountControls = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid(), paused: z.boolean(), min_interval_minutes: z.number().int().min(2).max(120) }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: manager } = await context.supabase.rpc("is_manager", { _user_id: context.userId });
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    let query = db.from("unipile_accounts").update({ paused: data.paused, min_interval_minutes: data.min_interval_minutes }).eq("id", data.id);
    if (!manager) query = query.eq("user_id", context.userId);
    else { const { data: ws } = await context.supabase.rpc("current_workspace_id"); if (!ws) throw new Error("No workspace"); query = query.eq("workspace_id", ws as string); }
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
    else { const { data: ws } = await context.supabase.rpc("current_workspace_id"); if (!ws) throw new Error("No workspace"); query = query.eq("workspace_id", ws as string); }
    const { data: account } = await query.maybeSingle();
    if (!account) throw new Error("Account not found");
    const { loadUnipile } = await import("./unipile.server");
    const up = await loadUnipile();
    if (!up) throw new Error("LinkedIn automation is not enabled yet");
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