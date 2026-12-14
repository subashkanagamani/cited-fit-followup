import { loadUnipile } from './unipile.server';
export async function authorizedAccount(id:string,userId:string,send=false){
 const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');const {data:account,error}=await db.from('unipile_accounts').select('*').eq('id',id).maybeSingle();if(error)throw error;if(!account)throw new Error('Account not found');
 if(account.user_id!==userId){const {data:grant}=await db.from('outreach_account_access').select('can_send').eq('account_id',id).eq('user_id',userId).maybeSingle();if(!grant||(send&&!grant.can_send))throw new Error('Account owner permission required');}
 if(send&&(account.paused||account.status!=='ok'))throw new Error('Account is paused or disconnected');const up=await loadUnipile();if(!up)throw new Error('LinkedIn automation is not enabled yet');return {db,account,up};
}

/**
 * Manual actions (an Inbox reply, a message, a like or comment, withdrawing an invitation) are typed by a person, so they
 * skip the automation limits: no spacing wait, no daily or weekly cap. They are still recorded as account actions, so the
 * campaign runner counts them and leaves room, and they never push back the campaign's next automated action.
 * A contact who is suppressed (do not contact, unsubscribed) still can't be messaged.
 */
export async function recordManualAction(db:any,account:{id:string;user_id:string;workspace_id:string},kind:'message'|'invite'|'view',contactId?:string|null):Promise<string>{
 if(contactId){const {data:allowed,error}=await db.rpc('outreach_contact_allowed',{_contact:contactId});if(error)throw error;if(!allowed)throw new Error('Contact is suppressed');}
 const {data,error}=await db.from('outreach_action_events').insert({account_id:account.id,contact_id:contactId??null,kind,owner_id:account.user_id,workspace_id:account.workspace_id,status:'reserved'}).select('id').single();
 if(error)throw error;return data.id as string;
}
