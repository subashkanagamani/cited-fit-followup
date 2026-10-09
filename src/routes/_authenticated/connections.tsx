import { createFileRoute } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Copy } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/crm/PageHeader";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useMyRole, useSession } from "@/hooks/useAuth";
import { getIntegrationStatus, removeIntegration, saveIntegration } from "@/lib/integrations.functions";

export const Route = createFileRoute("/_authenticated/connections")({
  head: () => ({ meta: [{ title: "Connections — RevoLogic" }] }),
  component: ConnectionsPage,
});

type Provider = "ses" | "whatsapp" | "linkedin" | "unipile";

function CopyLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      <div className="flex gap-2">
        <Input readOnly value={value} className="font-mono text-xs" />
        <Button type="button" size="icon" variant="outline" aria-label={`Copy ${label}`} onClick={() => { navigator.clipboard.writeText(value); toast.success("Copied"); }}><Copy className="size-4" /></Button>
      </div>

      <ProviderCard
        provider="unipile" title="LinkedIn automation — Unipile" canEdit={canEdit} connected={!!up}
        description="Lets sequences send connection requests, view profiles, withdraw requests and send messages automatically. In your Unipile dashboard, copy the API key and your DSN (looks like api8.unipile.com:13851)."
        summary={up && <p className="text-sm">Connected to <b>{up["dsn"]}</b>. Teammates link their LinkedIn accounts on the LinkedIn page.</p>}
        fields={[
          { key: "dsn", label: "DSN", placeholder: "api8.unipile.com:13851", defaultValue: up?.["dsn"] ?? "" },
          { key: "api_key", label: "API key", secret: true },
        ]}
      />
    </div>
  );
}

function ProviderCard({ provider, title, description, connected, summary, fields, extra, canEdit }: {
  provider: Provider; title: string; description: string; connected: boolean; summary?: ReactNode;
  fields: { key: string; label: string; secret?: boolean; placeholder?: string; defaultValue?: string }[]; extra?: ReactNode; canEdit: boolean;
}) {
  const qc = useQueryClient();
  const save = useServerFn(saveIntegration);
  const remove = useServerFn(removeIntegration);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(fields.map((f) => [f.key, f.defaultValue ?? ""])));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await save({ data: { provider, ...values } as never });
      toast.success(`${title} connected`);
      setEditing(false);
      qc.invalidateQueries();
    } catch (err) {
      toast.error((err as Error).message);
    } finally { setBusy(false); }
  };

  return (
    <Card className="shadow-soft">
      <CardHeader className="flex-row items-start justify-between gap-4">
        <div>
          <CardTitle className="flex items-center gap-2 text-lg">{title}{connected && <Badge className="gap-1"><CheckCircle2 className="size-3" />Connected</Badge>}</CardTitle>
          <CardDescription className="mt-1">{description}</CardDescription>
        </div>
        {canEdit && !editing && <Button variant="outline" onClick={() => setEditing(true)}>{connected ? "Update" : "Connect"}</Button>}
      </CardHeader>
      <CardContent className="space-y-4">
        {connected && summary}
        {extra}
        {editing && (
          <form onSubmit={submit} className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2">
            {fields.map((f) => (
              <div key={f.key} className="space-y-1.5">
                <Label>{f.label}</Label>
                <Input type={f.secret ? "password" : "text"} autoComplete="off" placeholder={f.placeholder} value={values[f.key] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))} required={f.key !== "from_name"} />
              </div>
            ))}
            <div className="flex gap-2 sm:col-span-2">
              <Button disabled={busy}>{busy ? "Checking…" : "Check & save"}</Button>
              <Button type="button" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
              {connected && <Button type="button" variant="ghost" className="ml-auto text-destructive" onClick={async () => { await remove({ data: { provider } }); setEditing(false); qc.invalidateQueries(); }}>Disconnect</Button>}
            </div>
          </form>
        )}
        {!canEdit && !connected && <p className="text-sm text-muted-foreground">Ask the workspace owner or an admin to connect this.</p>}
      </CardContent>
    </Card>
  );
}

function ConnectionsPage() {
  const { user } = useSession();
  const { data: role } = useMyRole(user?.id);
  const canEdit = role === "owner" || role === "admin";
  const status = useServerFn(getIntegrationStatus);
  const { data } = useQuery({ queryKey: ["integrations"], queryFn: () => status() });
  if (!data) return <p className="text-muted-foreground">Loading…</p>;
  const ses = data.ses?.config, wa = data.whatsapp?.config, li = data.linkedin?.config, up = data.unipile?.config;

  return (
    <div className="space-y-6">
      <PageHeader title="Connections" description="Connect the accounts your campaigns send from. Secret keys are stored encrypted and never shown again." />

      <ProviderCard
        provider="ses" title="Email — Amazon SES" canEdit={canEdit} connected={!!ses}
        description="Sends your email campaigns. In the AWS console, verify your sending address or domain in SES, then create an access key for a user allowed to send through SES."
        summary={ses && <p className="text-sm">Sending as <b>{ses["from_email"]}</b> in {ses["region"]} · {String(ses["production"]) === "true" ? "production access" : "sandbox (only verified recipients)"} · daily limit {ses["daily_quota"]}</p>}
        fields={[
          { key: "region", label: "AWS region", placeholder: "ap-south-1", defaultValue: ses?.["region"] ?? "" },
          { key: "from_email", label: "From email (verified in SES)", placeholder: "hello@yourdomain.com", defaultValue: ses?.["from_email"] ?? "" },
          { key: "from_name", label: "From name", placeholder: "RevoLogic", defaultValue: ses?.["from_name"] ?? "" },
          { key: "access_key_id", label: "Access key ID", secret: true },
          { key: "secret_access_key", label: "Secret access key", secret: true },
        ]}
      />

      <ProviderCard
        provider="whatsapp" title="WhatsApp Business (Meta)" canEdit={canEdit} connected={!!wa}
        description="Sends approved template messages. In Meta for Developers → your app → WhatsApp → API setup, copy the phone number ID and business account ID, create a permanent system-user access token, and copy the app secret from App settings → Basic."
        summary={wa && <p className="text-sm">Sending from <b>{wa["display_phone"]}</b> ({wa["verified_name"]})</p>}
        extra={wa && (
          <div className="grid gap-3 rounded-lg bg-muted p-4 sm:grid-cols-2">
            <p className="text-sm sm:col-span-2">For delivery and reply tracking, open WhatsApp → Configuration in your Meta app, paste these two values, then subscribe to the <b>messages</b> field.</p>
            <CopyLine label="Callback URL" value={data.urls.whatsappWebhook} />
            <CopyLine label="Verify token" value={wa["verify_token"] ?? ""} />
          </div>
        )}
        fields={[
          { key: "phone_number_id", label: "Phone number ID", defaultValue: wa?.["phone_number_id"] ?? "" },
          { key: "business_account_id", label: "WhatsApp business account ID", defaultValue: wa?.["business_account_id"] ?? "" },
          { key: "access_token", label: "Permanent access token", secret: true },
          { key: "app_secret", label: "App secret", secret: true },
        ]}
      />

      <ProviderCard
        provider="linkedin" title="LinkedIn app" canEdit={canEdit} connected={!!li}
        description="Lets each teammate connect their own LinkedIn account and publish posts. Create an app at linkedin.com/developers, add the products 'Sign In with LinkedIn using OpenID Connect' and 'Share on LinkedIn', and add the redirect URL below under Auth."
        summary={li && <p className="text-sm">App client ID <code>{li["client_id"]}</code>. Teammates connect their accounts on the LinkedIn page.</p>}
        extra={<CopyLine label="Authorized redirect URL" value={data.urls.linkedinRedirect} />}
        fields={[
          { key: "client_id", label: "Client ID", defaultValue: li?.["client_id"] ?? "" },
          { key: "client_secret", label: "Client secret", secret: true },
        ]}
      />

      <ProviderCard
        provider="unipile" title="LinkedIn automation — Unipile" canEdit={canEdit} connected={!!up}
        description="Lets sequences send connection requests, view profiles, withdraw requests and send messages automatically. In your Unipile dashboard, copy the API key and your DSN (looks like api8.unipile.com:13851)."
        summary={up && <p className="text-sm">Connected to <b>{up["dsn"]}</b>. Teammates link their LinkedIn accounts on the LinkedIn page.</p>}
        fields={[
          { key: "dsn", label: "DSN", placeholder: "api8.unipile.com:13851", defaultValue: up?.["dsn"] ?? "" },
          { key: "api_key", label: "API key", secret: true },
        ]}
      />
    </div>
  );
}
