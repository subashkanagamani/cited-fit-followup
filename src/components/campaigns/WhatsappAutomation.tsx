import { useState } from "react";
import { Copy, Download, QrCode } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SettingsSection } from "@/components/crm/SettingsLayout";
import { chatLink } from "@/lib/whatsapp-automation";

/** Click-to-chat link and QR code that collect WhatsApp opt-ins (people message you first). */
export function WhatsappOptinTools({ phone }: { phone: string }) {
  const [text, setText] = useState("Hi! I'd like to know more.");
  const [showQr, setShowQr] = useState(false);
  const link = chatLink(phone, text);
  const qr = `https://api.qrserver.com/v1/create-qr-code/?size=600x600&margin=12&data=${encodeURIComponent(link)}`;
  const snippet = `<a href="${link}" target="_blank" rel="noopener" style="position:fixed;right:20px;bottom:20px;background:#25D366;color:#fff;padding:12px 18px;border-radius:999px;font:600 15px sans-serif;text-decoration:none;box-shadow:0 4px 14px rgba(0,0,0,.2)">Chat on WhatsApp</a>`;
  const copy = (value: string, what: string) => { void navigator.clipboard.writeText(value).then(() => toast.success(`${what} copied`)); };
  if (!phone) return null;
  return (
    <SettingsSection title="Click-to-chat link and QR code" description="Share on your website, emails, LinkedIn or print. People who message you first can be answered right away.">
      <div className="space-y-3 py-4">
      <label className="block space-y-1 text-sm"><span className="text-muted-foreground">Prefilled message</span><Input maxLength={200} value={text} onChange={e => setText(e.target.value)} /></label>
      <div className="flex gap-2"><Input readOnly value={link} className="font-mono text-xs" aria-label="Click-to-chat link" /><Button variant="outline" onClick={() => copy(link, "Link")}><Copy />Copy</Button></div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => setShowQr(v => !v)}><QrCode />{showQr ? "Hide QR code" : "Show QR code"}</Button>
        <Button variant="outline" size="sm" onClick={() => copy(snippet, "Website button code")}><Copy />Copy website button</Button>
      </div>
      {showQr && <div className="flex flex-wrap items-end gap-3"><img src={qr} alt="QR code that opens a WhatsApp chat with your number" className="size-44 rounded-lg border bg-white p-1" /><Button variant="outline" size="sm" asChild><a href={qr} target="_blank" rel="noreferrer" download="whatsapp-qr.png"><Download />Download</a></Button></div>}
      </div>
    </SettingsSection>
  );
}
