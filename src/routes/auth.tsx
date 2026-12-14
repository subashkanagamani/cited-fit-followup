import { AppLogo } from "@/components/crm/AppLogo";
import { usePlatformSettings } from "@/lib/plan-catalog";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { useSession } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ArrowRight, ShieldCheck } from "lucide-react";

export const Route = createFileRoute("/auth")({
  validateSearch: z.object({ redirect: z.string().optional() }),
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Sign in — RevoLogic CRM" },
      { name: "description", content: "Sign in to your RevoLogic sales workspace." },
      { property: "og:title", content: "Sign in — RevoLogic CRM" },
      { property: "og:description", content: "Sign in to your RevoLogic sales workspace." },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const { redirect: back } = Route.useSearch();
  const safeTarget = back && back.startsWith("/") && !back.startsWith("//") && !back.includes("\\") ? back : "/home";
  const [storedTarget,setStoredTarget]=useState<string|null>(null);
  const target=storedTarget??safeTarget;
  const navigate = useNavigate();
  const { session } = useSession();
  const [mode, setMode] = useState<"in" | "up">("in");
  const { data: platform } = usePlatformSettings();
  const signupsClosed = platform?.signups_open === false && !/^\/invite\//.test(target);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  useEffect(()=>{const saved=sessionStorage.getItem('auth-destination');if(saved?.startsWith('/')&&!saved.startsWith('//')&&!saved.includes('\\'))setStoredTarget(saved);},[]);
  useEffect(() => { if (session) {sessionStorage.removeItem('auth-destination');navigate({ to: target, replace: true });} }, [session, target, navigate]);
  // A failed Google sign-in comes back as #error=…&error_description=…; say what happened and offer email instead.
  const [oauthError, setOauthError] = useState<string | null>(null);
  useEffect(() => {
    const p = new URLSearchParams(window.location.hash.slice(1));
    if (!p.get('error')) return;
    const why = p.get('error_description') ?? '';
    setOauthError(/consent|server_error/i.test(why) || p.get('error') === 'server_error' ? "Google sign-in is temporarily unavailable. Sign in with your email and password below — if you've only used Google before, use “Forgot password?” to set one." : `Google sign-in didn't finish: ${why || p.get('error')}. Try again or sign in with email.`);
    history.replaceState(null, '', window.location.pathname + window.location.search);
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    if (forgot) {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
      if (error) toast.error(error.message); else setResetSent(true);
      setBusy(false); return;
    }
    if (mode === "in") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) toast.error(error.message);
    } else {
      if (signupsClosed) { toast.error("New sign-ups are paused right now. Please try again later or contact us."); setBusy(false); return; }
      const inviteToken = target.match(/^\/invite\/([a-f0-9]+)$/)?.[1];
      const { data, error } = await supabase.auth.signUp({ /* new owners land on onboarding */
        email, password, options: { data: { full_name: name, ...(inviteToken ? { invite_token: inviteToken } : {}) }, emailRedirectTo: window.location.origin },
      });
      if (error) toast.error(error.message);
      else if (!data.session) toast.success("Check your email to confirm your account.");
      else if (!inviteToken) navigate({ to: "/onboarding", replace: true });
    }
    setBusy(false);
  };

  const google = async () => {
    sessionStorage.setItem("auth-destination",safeTarget);
    const r = await lovable.auth.signInWithOAuth("google", { redirect_uri: window.location.origin + "/auth" });
    if (r.error) toast.error(r.error.message ?? "Google sign-in failed");
  };

  return (
    <div className="relative flex min-h-screen flex-col bg-background">
      <header className="flex items-center justify-between border-b bg-card px-6 py-5 sm:px-10">
        <div className="flex items-center gap-3 font-display text-xl font-semibold"><AppLogo /></div>
        <span className="hidden items-center gap-2 text-xs text-muted-foreground sm:flex"><ShieldCheck className="size-4 text-success" />Your private workspace</span>
      </header>
      <main className="flex flex-1 items-center justify-center px-5 py-12">
        <div className="w-full max-w-md">
          <div className="mb-8 text-center"><AppLogo className="mx-auto mb-5" /><h1 className="text-3xl font-semibold">{mode === "in" ? "Welcome back" : "Create your account"}</h1><p className="mt-3 text-sm text-muted-foreground">{mode === "in" ? "Sign in to your RevoLogic workspace." : "Your own workspace. Your next opportunity."}</p></div>
          <div className="rounded-lg border bg-card p-6 shadow-soft sm:p-8">
            {oauthError && <p role="alert" className="mb-3 rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm text-[#92400E]">{oauthError}</p>}
            <Button variant="outline" className="w-full" onClick={google}><span className="font-display text-base text-primary">G</span>Continue with Google</Button>
            <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />or with email<span className="h-px flex-1 bg-border" /></div>
            <form onSubmit={submit} className="space-y-5">
              {mode === "up" && <div className="space-y-2"><Label htmlFor="auth-name">Full name</Label><Input id="auth-name" autoComplete="name" placeholder="Your full name" value={name} onChange={(e) => setName(e.target.value)} required /></div>}
              <div className="space-y-2"><Label htmlFor="auth-email">Email address</Label><Input id="auth-email" autoComplete="email" type="email" placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
              {!forgot && <div className="space-y-2"><Label htmlFor="auth-password">Password</Label><Input id="auth-password" autoComplete={mode === "in" ? "current-password" : "new-password"} type="password" placeholder="Enter your password" minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} required /></div>}
              {resetSent && <p role="status" className="text-sm text-success">If an account exists, a recovery link will arrive in your email.</p>}
              <Button className="w-full" disabled={busy}>{busy ? "Please wait…" : forgot ? "Send recovery link" : mode === "in" ? "Sign in" : "Create account"}<ArrowRight /></Button>
              {mode === 'in' && <Button type="button" variant="link" onClick={() => { setForgot(!forgot); setResetSent(false); }}>{forgot ? 'Back to password sign in' : 'Forgot password?'}</Button>}
            </form>
          </div>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-1 text-sm text-muted-foreground"><span>{mode === "in" ? "New to RevoLogic?" : "Already have an account?"}</span>{mode === "in" && signupsClosed ? <span className="px-1">Sign-ups are paused right now.</span> : <Button variant="link" className="h-auto px-1 py-0" onClick={() => {setMode(mode === "in" ? "up" : "in");setForgot(false);}}>{mode === "in" ? "Create an account" : "Sign in"}</Button>}</div>
        </div>
      </main>
      <footer className="px-6 pb-6 text-center text-xs text-muted-foreground">RevoLogic · Your sales workspace</footer>
    </div>
  );
}
