import { useState, type ReactNode } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, Copy, ExternalLink, Loader2, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FocusBar, Panel, useIntegrations } from "@/components/campaigns/CampaignUi";
import { saveIntegration } from "@/lib/integrations.functions";
import { completeWhatsappSignup, whatsappSignupConfig } from "@/lib/whatsapp-broadcast.functions";
import { pageHead } from "@/lib/page-head";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/whatsapp/connect")({
  head: () => pageHead("Connect WhatsApp Business", "Connect your WhatsApp Business number through Meta's official WhatsApp Business API."),
  component: ConnectWhatsapp,
});

function Step({ n, state, title, sub, children }: { n: number; state: "done" | "current" | "next"; title: string; sub: string; children?: ReactNode }) {
  return (
    <div className={cn("flex gap-4 px-5 py-4", state === "current" && "border-l-4 border-primary bg-accent/40 pl-4")}>
      <span className={cn("grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold", state === "done" ? "bg-success text-white" : state === "current" ? "bg-primary text-white" : "border text-muted-foreground")}>{state === "done" ? <Check className="size-4" strokeWidth={3} /> : n}</span>
      <div className="min-w-0 flex-1"><p className={cn("font-semibold", state === "next" && "text-muted-foreground")}>{title}</p><p className="text-sm text-muted-foreground">{sub}</p>{state === "current" && children && <div className="mt-3 space-y-3">{children}</div>}</div>
    </div>
  );
}

function CopyLine({ label, value }: { label: string; value: string }) {
  return <div className="space-y-1"><Label className="text-xs">{label}</Label><div className="flex gap-2"><Input readOnly value={value} className="font-mono text-xs" /><Button size="icon" variant="outline" aria-label={`Copy ${label}`} onClick={() => { navigator.clipboard.writeText(value); toast.success("Copied"); }}><Copy /></Button></div></div>;
}

function ConnectWhatsapp() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const save = useServerFn(saveIntegration);
  const { data: status } = useIntegrations();
  const wa = status?.whatsapp?.config;
  const [step, setStep] = useState(0);
  const [f, setF] = useState({ phone_number_id: "", business_account_id: "", access_token: "", app_secret: "" });
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState(false);
  const signupConfigFn = useServerFn(whatsappSignupConfig);
  const finishSignup = useServerFn(completeWhatsappSignup);
  const { data: signup } = useQuery({ queryKey: ["wa-signup-config"], queryFn: () => signupConfigFn(), staleTime: Infinity });
  const [signingUp, setSigningUp] = useState(false);
  const current = wa ? 3 : step;
  const state = (i: number) => (i < current ? "done" : i === current ? "current" : "next") as "done" | "current" | "next";
  const connect = async () => {
    setBusy(true);
    try { await save({ data: { provider: "whatsapp", ...f } }); toast.success("WhatsApp connected"); qc.invalidateQueries({ queryKey: ["integrations"] }); qc.invalidateQueries({ queryKey: ["wa-account"] }); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  // Meta Embedded Signup: the person logs in to Facebook, picks or creates their business, WhatsApp account
  // and number in Meta's own window; we get a one-time code plus the chosen ids and finish on the server.
  const oneClick = async () => {
    if (!signup) return;
    setSigningUp(true);
    try {
      const FB = await loadFacebookSdk(signup.appId);
      let ids: { phone_number_id?: string; waba_id?: string } = {};
      const onMessage = (ev: MessageEvent) => {
        if (!/facebook\.com$/.test(new URL(ev.origin).hostname)) return;
        try { const d = typeof ev.data === "string" ? JSON.parse(ev.data) : ev.data; if (d?.type === "WA_EMBEDDED_SIGNUP" && d.event === "FINISH") ids = d.data ?? {}; } catch { /* other messages */ }
      };
      window.addEventListener("message", onMessage);
      const code = await new Promise<string>((resolve, reject) => FB.login((r: { authResponse?: { code?: string } }) => r.authResponse?.code ? resolve(r.authResponse.code) : reject(new Error("The Facebook window was closed before finishing.")), { config_id: signup.configId, response_type: "code", override_default_response_type: true, extras: { setup: {}, featureType: "", sessionInfoVersion: "3" } }));
      await new Promise(r => setTimeout(r, 800));
      window.removeEventListener("message", onMessage);
      if (!ids.phone_number_id || !ids.waba_id) throw new Error("Meta didn't share which number you picked. Finish all the steps in the Facebook window and try again.");
      const r = await finishSignup({ data: { code, phoneNumberId: ids.phone_number_id, wabaId: ids.waba_id } });
      toast.success(`WhatsApp connected: ${r.number}`);
      qc.invalidateQueries({ queryKey: ["integrations"] }); qc.invalidateQueries({ queryKey: ["wa-account"] });
      navigate({ to: "/campaigns", search: { type: "whatsapp" } });
    } catch (e) { toast.error((e as Error).message); } finally { setSigningUp(false); }
  };
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <FocusBar back={{ to: "/settings", params: {} }} eyebrow="Settings / Channels" title="Connect WhatsApp Business"><Button variant="outline" asChild><Link to="/contact">Need help? Book a setup call</Link></Button></FocusBar>
      <div className="mx-auto grid w-full max-w-6xl flex-1 gap-6 p-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Panel className="overflow-hidden">
          <div className="flex items-start gap-3 border-b p-5"><span className="grid size-10 place-items-center rounded-xl bg-success-soft text-success"><MessageCircle className="size-5" /></span><div><p className="text-lg font-bold">Connect your WhatsApp Business number</p><p className="text-sm text-muted-foreground">Official WhatsApp Business API through Meta. About 10 minutes.</p></div></div>
          {!wa && <div className="space-y-3 border-b bg-success-soft/40 p-5">
            <p className="font-semibold">Connect in one click with Facebook</p>
            <p className="text-sm text-muted-foreground">Log in to Facebook, pick or create your business and WhatsApp account, and verify your number by SMS — all in Meta's own window. No developer app, tokens or webhooks to copy.</p>
            {signup ? <Button className="bg-[#1877F2] hover:bg-[#166FE5]" disabled={signingUp} onClick={oneClick}>{signingUp ? <Loader2 className="animate-spin" /> : <MessageCircle />}Continue with Facebook</Button>
              : <p className="rounded-lg border border-dashed bg-card p-3 text-sm text-muted-foreground">One-click connect isn't switched on for RevoLogic yet. Use the manual steps below, or book a setup call.</p>}
            {signup && <button type="button" className="text-sm font-medium text-primary hover:underline" onClick={() => setManual(v => !v)}>{manual ? "Hide manual setup" : "I already have a Meta developer app — connect manually"}</button>}
          </div>}
          <div className={cn("divide-y", !wa && signup && !manual && "hidden")}>
            <Step n={1} state={state(0)} title="Open your app in Meta for Developers" sub="Use a Meta (Facebook) Business account with the WhatsApp product added.">
              <Button variant="outline" asChild><a href="https://developers.facebook.com/apps" target="_blank" rel="noreferrer"><ExternalLink />Open Meta for Developers</a></Button>
              <div><Button onClick={() => setStep(1)}>I have my app open</Button></div>
            </Step>
            <Step n={2} state={state(1)} title="Add your phone number details" sub="WhatsApp → API setup: copy the phone number ID and WhatsApp business account ID.">
              <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1"><Label htmlFor="pn">Phone number ID</Label><Input id="pn" inputMode="numeric" value={f.phone_number_id} onChange={e => setF({ ...f, phone_number_id: e.target.value.trim() })} /></div><div className="space-y-1"><Label htmlFor="ba">WhatsApp business account ID</Label><Input id="ba" inputMode="numeric" value={f.business_account_id} onChange={e => setF({ ...f, business_account_id: e.target.value.trim() })} /></div></div>
              <p className="rounded-lg bg-warning-soft px-3 py-2 text-xs text-[#92400E]">Use a number that is not on the WhatsApp or WhatsApp Business app right now. If it is, delete that account first.</p>
              <Button disabled={!/^\d+$/.test(f.phone_number_id) || !/^\d+$/.test(f.business_account_id)} onClick={() => setStep(2)}>Continue</Button>
            </Step>
            <Step n={3} state={state(2)} title="Add your access token and app secret" sub="Create a permanent system-user token with whatsapp_business_messaging and whatsapp_business_management. The app secret is in App settings → Basic.">
              <div className="space-y-1"><Label htmlFor="tk">Permanent access token</Label><Input id="tk" type="password" value={f.access_token} onChange={e => setF({ ...f, access_token: e.target.value.trim() })} /></div>
              <div className="space-y-1"><Label htmlFor="as">App secret</Label><Input id="as" type="password" value={f.app_secret} onChange={e => setF({ ...f, app_secret: e.target.value.trim() })} /></div>
              <p className="text-xs text-muted-foreground">Stored encrypted. Only the server can read it.</p>
              <div className="flex gap-2"><Button variant="outline" onClick={() => setStep(1)}>Back</Button><Button disabled={busy || f.access_token.length < 20 || f.app_secret.length < 8} onClick={connect}>{busy && <Loader2 className="animate-spin" />}Verify and connect</Button></div>
            </Step>
            <Step n={4} state={wa ? "current" : "next"} title="Turn on delivery and reply tracking" sub="In your Meta app: WhatsApp → Configuration. Paste these two values, then subscribe to the messages field.">
              {wa?.["connected_via"] === "embedded_signup" && <p className="text-sm text-success">Connected through Facebook — delivery and reply tracking are already set up.</p>}{wa && wa["connected_via"] !== "embedded_signup" && <><CopyLine label="Callback URL" value={status?.urls.whatsappWebhook ?? ""} /><CopyLine label="Verify token" value={wa["verify_token"] ?? ""} /><div className="flex gap-2"><Button onClick={() => navigate({ to: "/whatsapp", search: { tab: "templates" } })}>Done — go to WhatsApp</Button></div></>}
            </Step>
          </div>
          {wa && <p className="border-t bg-success-soft px-5 py-3 text-sm text-success">Connected: {wa["display_phone"]} · {wa["verified_name"]}</p>}
        </Panel>
        <div className="space-y-4">
          <Panel className="p-5"><p className="font-bold">What you need</p><ul className="mt-3 space-y-2 text-sm">{["A Meta (Facebook) Business account", "A phone number that can get an SMS or call", "Your business website, for Meta's review"].map(s => <li key={s} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-success" />{s}</li>)}</ul></Panel>
          <Panel className="border-success/30 bg-success-soft/50 p-5"><p className="font-bold text-success">How WhatsApp campaigns work</p><ul className="mt-3 space-y-2 text-sm text-[#166534]">{["You can only message people who agreed to hear from you on WhatsApp.", "The first message must use a template that Meta approved.", "When someone replies, you can chat freely for 24 hours.", "Meta charges per template message. RevoLogic shows the estimate before you send."].map(s => <li key={s}>• {s}</li>)}</ul></Panel>
        </div>
      </div>
    </div>
  );
}

type FbSdk = { init(o: Record<string, unknown>): void; login(cb: (r: { authResponse?: { code?: string } }) => void, o: Record<string, unknown>): void };
let fbLoading: Promise<FbSdk> | null = null;
/** Loads Meta's JavaScript SDK once (needed for the Embedded Signup window). */
function loadFacebookSdk(appId: string): Promise<FbSdk> {
  const w = window as unknown as { FB?: FbSdk; fbAsyncInit?: () => void };
  if (w.FB) return Promise.resolve(w.FB);
  fbLoading ??= new Promise((resolve, reject) => {
    w.fbAsyncInit = () => { w.FB!.init({ appId, autoLogAppEvents: true, xfbml: false, version: "v21.0" }); resolve(w.FB!); };
    const script = document.createElement("script");
    script.src = "https://connect.facebook.net/en_US/sdk.js"; script.async = true; script.defer = true; script.crossOrigin = "anonymous";
    script.onerror = () => { fbLoading = null; reject(new Error("Couldn't load Facebook. Check that ad or tracker blockers allow facebook.net.")); };
    document.body.appendChild(script);
  });
  return fbLoading;
}
