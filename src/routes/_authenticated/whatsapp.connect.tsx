import { useEffect, useState, type ReactNode } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, ChevronDown, Copy, ExternalLink, Loader2, Smartphone, SquarePlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FocusBar, useIntegrations } from "@/components/campaigns/CampaignUi";
import { saveIntegration } from "@/lib/integrations.functions";
import { completeWhatsappSignup, whatsappPlatformSetup, whatsappSignupConfig } from "@/lib/whatsapp-broadcast.functions";
import { useWorkspace } from "@/lib/workspace";
import { pageHead } from "@/lib/page-head";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/whatsapp/connect")({
  head: () => pageHead("Connect WhatsApp Business", "Connect your WhatsApp Business number through Meta's official WhatsApp Business API."),
  component: ConnectWhatsapp,
});

const CODES = [["91", "India +91"], ["971", "UAE +971"], ["1", "US / Canada +1"], ["44", "UK +44"], ["65", "Singapore +65"], ["61", "Australia +61"], ["966", "Saudi Arabia +966"], ["60", "Malaysia +60"], ["62", "Indonesia +62"], ["27", "South Africa +27"]] as const;
type Phase = "details" | "meta" | "provisioning" | "done";

function ConnectWhatsapp() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: status } = useIntegrations();
  const wa = status?.whatsapp?.config;
  const { data: workspace } = useWorkspace();
  const signupConfigFn = useServerFn(whatsappSignupConfig);
  const setupFn = useServerFn(whatsappPlatformSetup);
  const finishSignup = useServerFn(completeWhatsappSignup);
  const { data: signup, isLoading: signupLoading } = useQuery({ queryKey: ["wa-signup-config"], queryFn: () => signupConfigFn(), staleTime: Infinity });
  const { data: platform } = useQuery({ queryKey: ["wa-platform-setup"], queryFn: () => setupFn(), staleTime: Infinity });

  const [phase, setPhase] = useState<Phase>("details");
  const [mode, setMode] = useState<"new" | "coexistence">("new");
  const [f, setF] = useState({ name: "", website: "", email: "", code: "91", phone: "", display: "" });
  const [result, setResult] = useState<{ number: string; name: string } | null>(null);
  const [manual, setManual] = useState(false);
  useEffect(() => { if (workspace) setF(v => ({ ...v, name: v.name || workspace.company_name || "", website: v.website || workspace.website || "", display: v.display || workspace.company_name || "" })); }, [workspace]);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF(v => ({ ...v, [k]: e.target.value }));
  const detailsOk = f.name.trim().length > 1 && /^https?:\/\/.+\..+/.test(f.website.trim()) && /^\d{6,14}$/.test(f.phone.replace(/\D/g, ""));

  // Meta Embedded Signup (what Gallabox and other Meta partners use): the person signs in to Facebook, picks or
  // creates their business and WhatsApp account and verifies the number in Meta's own window; RevoLogic gets a
  // one-time code plus the chosen ids and finishes everything else on the server.
  const connect = async () => {
    if (!signup) return;
    setPhase("meta");
    try {
      const FB = await loadFacebookSdk(signup.appId);
      let ids: { phone_number_id?: string; waba_id?: string } = {};
      let cancelled = "";
      const onMessage = (ev: MessageEvent) => {
        try {
          if (!/facebook\.com$/.test(new URL(ev.origin).hostname)) return;
          const d = typeof ev.data === "string" ? JSON.parse(ev.data) : ev.data;
          if (d?.type !== "WA_EMBEDDED_SIGNUP") return;
          if (String(d.event).startsWith("FINISH")) ids = d.data ?? {};
          if (d.event === "CANCEL") cancelled = d.data?.current_step ? `You left at “${String(d.data.current_step).replace(/_/g, " ").toLowerCase()}”.` : "The window was closed.";
          if (d.event === "ERROR") cancelled = d.data?.error_message ?? "Meta reported an error.";
        } catch { /* other messages */ }
      };
      window.addEventListener("message", onMessage);
      const digits = f.phone.replace(/\D/g, "");
      const extras = {
        sessionInfoVersion: "3",
        featureType: mode === "coexistence" ? "whatsapp_business_app_onboarding" : "",
        setup: {
          business: { name: f.name.trim(), email: f.email.trim() || undefined, website: f.website.trim(), phone: { code: Number(f.code), number: digits }, timezone: "UTC+05:30" },
          phone: { displayName: f.display.trim() || f.name.trim(), category: "PROF_SERVICES", description: "" },
        },
      };
      const code = await new Promise<string>((resolve, reject) => FB.login((r: { authResponse?: { code?: string } }) => r.authResponse?.code ? resolve(r.authResponse.code) : reject(new Error("closed")), { config_id: signup.configId, response_type: "code", override_default_response_type: true, extras }));
      await new Promise(r => setTimeout(r, 800));
      window.removeEventListener("message", onMessage);
      if (!ids.phone_number_id || !ids.waba_id) throw new Error(cancelled || "Meta didn't share which number you picked. Finish every step in the Facebook window, then try again.");
      setPhase("provisioning");
      const r = await finishSignup({ data: { code, phoneNumberId: ids.phone_number_id, wabaId: ids.waba_id, coexistence: mode === "coexistence" } });
      setResult(r);
      setPhase("done");
      await Promise.all([qc.invalidateQueries({ queryKey: ["integrations"] }), qc.invalidateQueries({ queryKey: ["wa-account"] })]);
    } catch (e) {
      const msg = (e as Error).message;
      toast.error(msg === "closed" ? "The Facebook window was closed before finishing." : msg);
      setPhase("details");
    }
  };

  const steps: [Phase, string][] = [["details", "Business details"], ["meta", "Connect with Meta"], ["done", "Done"]];
  const at = phase === "provisioning" ? 1 : steps.findIndex(s => s[0] === phase);
  const connected = !!wa && phase !== "done";

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <FocusBar back={{ to: wa ? "/whatsapp" : "/settings", params: {} }} eyebrow="Settings / Channels" title="Connect WhatsApp Business"><Button variant="outline" asChild><Link to="/contact">Need help? Book a setup call</Link></Button></FocusBar>
      <div className="mx-auto w-full max-w-2xl flex-1 space-y-6 p-6">
        {connected ? <Card>
          <div className="space-y-1 p-6"><p className="flex items-center gap-2 text-lg font-semibold"><span className="grid size-6 place-items-center rounded-full bg-success text-white"><Check className="size-4" strokeWidth={3} /></span>WhatsApp is connected</p><p className="text-sm text-muted-foreground">{wa["display_phone"]} · {wa["verified_name"]}{wa["connected_via"] === "embedded_signup" ? " · connected through Meta" : " · connected with your own Meta app"}</p></div>
          <div className="flex flex-wrap gap-2 border-t px-6 py-4"><Button asChild><Link to="/whatsapp">Open WhatsApp settings</Link></Button><Button variant="outline" asChild><Link to="/inbox">Go to Inbox</Link></Button></div>
        </Card> : <>
          <ol className="flex items-center gap-2 text-sm" aria-label="Progress">{steps.map(([k, l], i) => <li key={k} className="flex items-center gap-2"><span className={cn("grid size-6 place-items-center rounded-full text-xs font-semibold", i < at || phase === "done" ? "bg-success text-white" : i === at ? "bg-primary text-primary-foreground" : "border text-muted-foreground")}>{i < at || phase === "done" ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}</span><span className={cn(i === at ? "font-medium" : "text-muted-foreground")}>{l}</span>{i < steps.length - 1 && <span className="mx-1 h-px w-8 bg-border" />}</li>)}</ol>

          {phase === "done" && result ? <Card>
            <div className="space-y-1 p-6"><p className="flex items-center gap-2 text-lg font-semibold"><span className="grid size-6 place-items-center rounded-full bg-success text-white"><Check className="size-4" strokeWidth={3} /></span>Connected: {result.number}</p><p className="text-sm text-muted-foreground">{result.name}. Messages and delivery updates now arrive in RevoLogic automatically.{mode === "coexistence" ? " Your WhatsApp Business app keeps working; its contacts and recent chats are being imported." : ""}</p></div>
            <div className="space-y-2 border-t px-6 py-4 text-sm"><p className="font-medium">Next</p>
              <Link to="/whatsapp" search={{ tab: "templates" }} className="flex items-center justify-between rounded-lg border px-4 py-3 hover:bg-accent/50"><span>Create your first template — start from the library</span><ExternalLink className="size-4 text-muted-foreground" /></Link>
              <Link to="/whatsapp" search={{ tab: "automation" }} className="flex items-center justify-between rounded-lg border px-4 py-3 hover:bg-accent/50"><span>Turn on the welcome message and AI assistant</span><ExternalLink className="size-4 text-muted-foreground" /></Link>
              <Link to="/whatsapp" search={{ tab: "profile" }} className="flex items-center justify-between rounded-lg border px-4 py-3 hover:bg-accent/50"><span>Complete your WhatsApp business profile</span><ExternalLink className="size-4 text-muted-foreground" /></Link>
            </div>
          </Card>

          : phase === "meta" || phase === "provisioning" ? <Card><div className="flex flex-col items-center gap-3 p-10 text-center"><Loader2 className="size-8 animate-spin text-primary" />
            {phase === "meta" ? <><p className="font-semibold">Finish in Meta’s window</p><p className="max-w-sm text-sm text-muted-foreground">Sign in with your Facebook Business account, choose or create your WhatsApp Business account, and verify the number with the code Meta sends by SMS or call.</p></>
              : <><p className="font-semibold">Setting up your number…</p><p className="max-w-sm text-sm text-muted-foreground">Connecting it to RevoLogic and switching on message and delivery tracking. This usually takes under a minute — please keep this page open.</p></>}
          </div></Card>

          : <Card>
            <div className="border-b p-6"><p className="text-lg font-semibold">Your business</p><p className="text-sm text-muted-foreground">Meta reviews these details, so match your business documents. They’re filled into Meta’s window for you.</p></div>
            <div className="grid gap-4 p-6 sm:grid-cols-2">
              <Field label="Business name" id="wa-name"><Input id="wa-name" value={f.name} onChange={set("name")} maxLength={120} /></Field>
              <Field label="Website" id="wa-site"><Input id="wa-site" type="url" placeholder="https://" value={f.website} onChange={set("website")} /></Field>
              <Field label="Business email" id="wa-email" hint="Optional"><Input id="wa-email" type="email" value={f.email} onChange={set("email")} /></Field>
              <Field label="Display name" id="wa-display" hint="Shown to customers in WhatsApp"><Input id="wa-display" value={f.display} onChange={set("display")} maxLength={80} /></Field>
              <Field label="WhatsApp number to connect" id="wa-phone" className="sm:col-span-2"><div className="flex gap-2"><Select value={f.code} onValueChange={v => setF(x => ({ ...x, code: v }))}><SelectTrigger className="w-40" aria-label="Country code"><SelectValue /></SelectTrigger><SelectContent>{CODES.map(([c, l]) => <SelectItem key={c} value={c}>{l}</SelectItem>)}</SelectContent></Select><Input id="wa-phone" inputMode="tel" placeholder="98765 43210" value={f.phone} onChange={set("phone")} /></div></Field>
            </div>
            <div className="space-y-2 border-t p-6">
              <p className="text-sm font-medium">How will you use this number?</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Choice active={mode === "new"} onClick={() => setMode("new")} icon={<SquarePlus className="size-4" />} title="Only in RevoLogic" text="A number not on WhatsApp now, or one you’ll move fully to the API." />
                <Choice active={mode === "coexistence"} onClick={() => setMode("coexistence")} icon={<Smartphone className="size-4" />} title="Keep the WhatsApp Business app too" text="Co-existence: use the phone app and RevoLogic on the same number." />
              </div>
              <p className="text-xs text-muted-foreground">{mode === "new" ? "If this number is on WhatsApp or the WhatsApp Business app today, delete that account first. Landlines and VoIP numbers can’t verify by SMS — choose a voice call in Meta’s window." : "The number must have been active on the WhatsApp Business app (latest version) for at least 7 days. Your app contacts and recent chats are imported, and messages you send from the app show in the Inbox."}</p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/30 px-6 py-4">
              <p className="text-xs text-muted-foreground">You’ll need a Facebook account that manages your business.</p>
              {signup ? <Button className="bg-[#1877F2] text-white hover:bg-[#166FE5]" disabled={!detailsOk} onClick={() => void connect()}><FacebookMark />Continue with Facebook</Button>
                : <Button disabled>{signupLoading ? <Loader2 className="animate-spin" /> : <FacebookMark />}Continue with Facebook</Button>}
            </div>
            {!signupLoading && !signup && <p className="border-t px-6 py-3 text-sm text-muted-foreground">Connecting with Facebook is being switched on for RevoLogic. Until then, <Link to="/contact" className="font-medium text-primary hover:underline">book a setup call</Link> and we’ll connect it with you, or use your own Meta app below.</p>}
          </Card>}

          {phase === "details" && <section className="space-y-1 text-sm text-muted-foreground">
            <p className="font-medium text-foreground">Before you start</p>
            <ul className="list-disc space-y-1 pl-5"><li>A Facebook Business (Meta Business Manager) account, or create one in Meta’s window.</li><li>A number that isn’t already on the WhatsApp API with another provider.</li><li>Business verification isn’t needed to connect, but without it Meta keeps your daily sending limit low.</li></ul>
          </section>}
        </>}

        {platform && !signup && <PlatformChecklist s={platform} />}

        {!connected && phase === "details" && <section className="rounded-xl border">
          <button type="button" className="flex w-full items-center justify-between px-5 py-3 text-left text-sm font-medium" aria-expanded={manual} onClick={() => setManual(v => !v)}>Advanced: connect with your own Meta developer app<ChevronDown className={cn("size-4 transition-transform", manual && "rotate-180")} /></button>
          {manual && <ManualConnect />}
        </section>}
      </div>
    </div>
  );
}

function Card({ children }: { children: ReactNode }) { return <section className="overflow-hidden rounded-xl border bg-card">{children}</section>; }
function Field({ label, id, hint, className, children }: { label: string; id: string; hint?: string; className?: string; children: ReactNode }) {
  return <div className={cn("space-y-1.5", className)}><Label htmlFor={id}>{label}{hint && <span className="ml-1.5 font-normal text-muted-foreground">{hint}</span>}</Label>{children}</div>;
}
function Choice({ active, onClick, icon, title, text }: { active: boolean; onClick: () => void; icon: ReactNode; title: string; text: string }) {
  return <button type="button" aria-pressed={active} onClick={onClick} className={cn("rounded-xl border p-4 text-left transition-colors", active ? "border-primary bg-accent/50 ring-1 ring-primary" : "hover:bg-accent/30")}><span className="flex items-center gap-2 text-sm font-medium">{icon}{title}</span><span className="mt-1 block text-xs text-muted-foreground">{text}</span></button>;
}
function FacebookMark() { return <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden="true"><path d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.69 4.53-4.69 1.31 0 2.68.24 2.68.24v2.97h-1.51c-1.49 0-1.95.93-1.95 1.88v2.26h3.33l-.53 3.49h-2.8V24C19.61 23.1 24 18.1 24 12.07Z" /></svg>; }
function CopyLine({ label, value }: { label: string; value: string }) {
  return <div className="space-y-1"><Label className="text-xs">{label}</Label><div className="flex gap-2"><Input readOnly value={value} className="font-mono text-xs" /><Button size="icon" variant="outline" aria-label={`Copy ${label}`} onClick={() => { void navigator.clipboard.writeText(value); toast.success("Copied"); }}><Copy /></Button></div></div>;
}

/** Only platform administrators see this: what RevoLogic's own Meta app needs before customers get one-click connect. */
function PlatformChecklist({ s }: { s: { appId: boolean; configId: boolean; appSecret: boolean; verifyToken: boolean; webhookUrl: string; domain: string } }) {
  const item = (ok: boolean, text: ReactNode) => <li className="flex gap-2"><span className={cn("mt-0.5 grid size-4 shrink-0 place-items-center rounded-full", ok ? "bg-success text-white" : "border")}>{ok && <Check className="size-3" strokeWidth={3} />}</span><span>{text}</span></li>;
  return <section className="space-y-4 rounded-xl border border-dashed p-5 text-sm">
    <div><p className="font-semibold">Platform setup (only admins see this)</p><p className="text-muted-foreground">One-click connect runs on RevoLogic’s own Meta app, as Gallabox does. Finish these once and every customer gets “Continue with Facebook”.</p></div>
    <ol className="list-decimal space-y-1.5 pl-5">
      <li>In Meta for Developers, create a <b>Business</b> app owned by RevoLogic’s verified Meta Business account and add the <b>WhatsApp</b> product.</li>
      <li>Become a <b>Tech Provider</b> (WhatsApp → Partner solutions) and get <b>Advanced access</b> to whatsapp_business_management and whatsapp_business_messaging through App Review.</li>
      <li>Facebook Login for Business → Configurations → create one for <b>WhatsApp Embedded Signup</b>; copy its Configuration ID. Add <b>{s.domain}</b> to the allowed domains for the JavaScript SDK.</li>
      <li>WhatsApp → Configuration → Webhook: use the values below and subscribe to <b>messages</b>, plus <b>smb_message_echoes</b>, <b>history</b> and <b>smb_app_state_sync</b> for co-existence.</li>
      <li>Add the secrets in Lovable (Cloud → Secrets), then reload this page.</li>
    </ol>
    <div className="grid gap-3"><CopyLine label="Webhook callback URL" value={s.webhookUrl} /></div>
    <ul className="space-y-1.5">{item(s.appId, <>Secret <code>META_APP_ID</code> — the app’s ID</>)}{item(s.appSecret, <>Secret <code>META_APP_SECRET</code> — App settings → Basic</>)}{item(s.configId, <>Secret <code>META_ES_CONFIG_ID</code> — the Embedded Signup configuration ID</>)}{item(s.verifyToken, <>Secret <code>META_WEBHOOK_VERIFY_TOKEN</code> — any long random text; paste the same value as the webhook’s verify token</>)}</ul>
  </section>;
}

/** The do-it-yourself route, for businesses that already run their own Meta developer app. */
function ManualConnect() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const save = useServerFn(saveIntegration);
  const { data: status } = useIntegrations();
  const [f, setF] = useState({ phone_number_id: "", business_account_id: "", access_token: "", app_secret: "" });
  const [busy, setBusy] = useState(false);
  const ok = /^\d+$/.test(f.phone_number_id) && /^\d+$/.test(f.business_account_id) && f.access_token.length >= 20 && f.app_secret.length >= 8;
  const wa = status?.whatsapp?.config;
  return <div className="space-y-4 border-t p-5 text-sm">
    <p className="text-muted-foreground">From your app in <a href="https://developers.facebook.com/apps" target="_blank" rel="noreferrer" className="font-medium text-primary hover:underline">Meta for Developers</a>: WhatsApp → API setup for the two IDs, a permanent system-user token with whatsapp_business_messaging and whatsapp_business_management, and the app secret from App settings → Basic. Stored encrypted; only the server can read it.</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Phone number ID" id="m-pn"><Input id="m-pn" inputMode="numeric" value={f.phone_number_id} onChange={e => setF({ ...f, phone_number_id: e.target.value.trim() })} /></Field>
      <Field label="WhatsApp business account ID" id="m-ba"><Input id="m-ba" inputMode="numeric" value={f.business_account_id} onChange={e => setF({ ...f, business_account_id: e.target.value.trim() })} /></Field>
      <Field label="Permanent access token" id="m-tk"><Input id="m-tk" type="password" value={f.access_token} onChange={e => setF({ ...f, access_token: e.target.value.trim() })} /></Field>
      <Field label="App secret" id="m-as"><Input id="m-as" type="password" value={f.app_secret} onChange={e => setF({ ...f, app_secret: e.target.value.trim() })} /></Field>
    </div>
    <div className="flex justify-end"><Button disabled={!ok || busy} onClick={async () => { setBusy(true); try { await save({ data: { provider: "whatsapp", ...f } }); toast.success("WhatsApp connected — add the webhook below"); await qc.invalidateQueries({ queryKey: ["integrations"] }); qc.invalidateQueries({ queryKey: ["wa-account"] }); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } }}>{busy && <Loader2 className="animate-spin" />}Verify and connect</Button></div>
    {wa && wa["connected_via"] !== "embedded_signup" && <div className="space-y-3 border-t pt-4"><p className="font-medium">Last step: in your Meta app, WhatsApp → Configuration, paste these and subscribe to the messages field.</p><CopyLine label="Callback URL" value={status?.urls.whatsappWebhook ?? ""} /><CopyLine label="Verify token" value={wa["verify_token"] ?? ""} /><Button onClick={() => navigate({ to: "/whatsapp" })}>Done</Button></div>}
  </div>;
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
