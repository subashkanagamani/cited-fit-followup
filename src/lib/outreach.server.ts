import { loadUnipile } from './unipile.server';
export async function authorizedAccount(id:string,userId:string,send=false){
 const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');const {data:account,error}=await db.from('unipile_accounts').select('*').eq('id',id).maybeSingle();if(error)throw error;if(!account)throw new Error('Account not found');
 if(account.user_id!==userId){const {data:grant}=await db.from('outreach_account_access').select('can_send').eq('account_id',id).eq('user_id',userId).maybeSingle();if(!grant||(send&&!grant.can_send))throw new Error('Account owner permission required');}
 if(send&&(account.paused||account.status!=='ok'))throw new Error('Account is paused or disconnected');const up=await loadUnipile();if(!up)throw new Error('LinkedIn automation is not enabled yet');return {db,account,up};
}
