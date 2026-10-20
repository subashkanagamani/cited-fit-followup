import { createFileRoute } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useState } from 'react';
import { PublicShell } from '@/components/public/PublicShell';
import { pageHead } from '@/lib/page-head';
import { submitContactInquiry } from '@/lib/checklist.functions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
export const Route=createFileRoute('/contact')({head:()=>pageHead('Contact','Contact the RevoLogic team about your sales workspace, plans or integrations.'),component:Contact});
function Contact(){const send=useServerFn(submitContactInquiry);const [busy,setBusy]=useState(false);const [done,setDone]=useState(false);const [error,setError]=useState('');return <PublicShell><h1 className="text-4xl font-semibold">Contact RevoLogic</h1><div className="mt-8 max-w-xl">{done?<p role="status" className="border-l-4 border-success bg-success-soft p-5">Your enquiry has been received.</p>:<form className="space-y-5" onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);setBusy(true);setError('');try{await send({data:{name:String(f.get('name')),email:String(f.get('email')),message:String(f.get('message')),website:String(f.get('website')??'')}});setDone(true);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}}><div className="space-y-2"><Label htmlFor="contact-name">Name</Label><Input id="contact-name" name="name" required maxLength={200}/></div><div className="space-y-2"><Label htmlFor="contact-email">Email</Label><Input id="contact-email" name="email" type="email" required/></div><div className="space-y-2"><Label htmlFor="contact-message">Message</Label><Textarea id="contact-message" name="message" required minLength={10} maxLength={3000} rows={6}/></div><input name="website" tabIndex={-1} aria-hidden="true" className="hidden" autoComplete="off"/>{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}<Button disabled={busy}>Send enquiry</Button></form>}</div></PublicShell>}
