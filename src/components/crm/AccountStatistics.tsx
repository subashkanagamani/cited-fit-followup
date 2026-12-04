import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Download } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { format } from "date-fns";
import { all } from "@/lib/outreach-board";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { periodChange } from '@/lib/ux-rules';
import { WithdrawInvitations } from '@/components/crm/WithdrawInvitations';

const DAY = 86_400_000;
type Range = "today" | "yesterday" | "7" | "30" | "90" | "custom";
const RANGES: [Range, string][] = [["today", "Today"], ["yesterday", "Yesterday"], ["7", "7 days"], ["30", "30 days"], ["90", "90 days"], ["custom", "Pick dates"]];
const METRICS = [
  { key: "invites", label: "Requests sent", color: "var(--chart-1)" },
  { key: "accepted", label: "Requests accepted", color: "var(--chart-2)" },
  { key: "messages", label: "Messages sent", color: "var(--chart-3)" },
  { key: "replied", label: "Replies received", color: "var(--chart-4)" },
  { key: "emails", label: "Emails sent", color: "var(--chart-5)" },
  { key: "views", label: "Profiles viewed", color: "var(--primary)" },
] as const;
type Key = (typeof METRICS)[number]["key"];

const startOfDay = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };

function windowFor(range: Range, from: string, to: string) {
  const today = startOfDay(new Date());
  if (range === "today") return { start: today, end: new Date(today.getTime() + DAY) };
  if (range === "yesterday") return { start: new Date(today.getTime() - DAY), end: today };
  if (range === "custom" && from && to) { const s = startOfDay(new Date(from)); const e = new Date(startOfDay(new Date(to)).getTime() + DAY); return e > s ? { start: s, end: e } : { start: s, end: new Date(s.getTime() + DAY) }; }
  const n = range === "custom" ? 7 : Number(range);
  return { start: new Date(today.getTime() - (n - 1) * DAY), end: new Date(today.getTime() + DAY) };
}

export function AccountStatistics() {
  const [range, setRange] = useState<Range>("7");
  const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const [campaign, setCampaign] = useState("all");
  const { start, end } = windowFor(range, from, to);
  const prevStart = new Date(start.getTime() - (end.getTime() - start.getTime()));

  const { data: campaigns = [] } = useQuery({ queryKey: ["stats-campaigns"], queryFn: async () => (await supabase.from("linkedin_campaigns").select("id,name").order("created_at", { ascending: false })).data ?? [] });
  const { data, isPending } = useQuery({
    queryKey: ["account-stats", prevStart.toISOString(), end.toISOString(), campaign],
    queryFn: async () => {
      const lo = prevStart.toISOString(), hi = end.toISOString();
      // Read every row page by page: a single request stops at 1,000 and would undercount busy periods.
      const one = campaign !== "all";
      const [e, a, r, m] = await Promise.all([
        all<{ kind: string; created_at: string }>((x, y) => { const q = supabase.from("outreach_action_events").select("kind,created_at").in("status", ["sent", "uncertain"]).gte("created_at", lo).lt("created_at", hi); return (one ? q.eq("campaign_id", campaign) : q).order("id").range(x, y); }),
        all<{ connected_at: string | null }>((x, y) => { const q = supabase.from("linkedin_enrollments").select("connected_at").gte("connected_at", lo).lt("connected_at", hi); return (one ? q.eq("campaign_id", campaign) : q).order("id").range(x, y); }),
        all<{ replied_at: string | null }>((x, y) => { const q = supabase.from("linkedin_enrollments").select("replied_at").gte("replied_at", lo).lt("replied_at", hi); return (one ? q.eq("campaign_id", campaign) : q).order("id").range(x, y); }),
        one ? [] : all<{ sent_at: string | null }>((x, y) => supabase.from("campaign_recipients").select("sent_at").eq("channel", "email").gte("sent_at", lo).lt("sent_at", hi).order("id").range(x, y)),
      ]);
      const rows: { key: Key; at: string }[] = [];
      for (const x of e) { const key = x.kind === "view" ? "views" : x.kind === "invite" ? "invites" : x.kind === "message" ? "messages" : null; if (key) rows.push({ key, at: x.created_at }); }
      for (const x of a) if (x.connected_at) rows.push({ key: "accepted", at: x.connected_at });
      for (const x of r) if (x.replied_at) rows.push({ key: "replied", at: x.replied_at });
      for (const x of m) if (x.sent_at) rows.push({ key: "emails", at: x.sent_at });
      return rows;
    },
  });

  const { totals, prev, days } = useMemo(() => {
    const zero = () => Object.fromEntries(METRICS.map((m) => [m.key, 0])) as Record<Key, number>;
    const totals = zero(), prev = zero();
    const count = Math.round((end.getTime() - start.getTime()) / DAY);
    const days = Array.from({ length: count }, (_, i) => ({ date: format(new Date(start.getTime() + i * DAY), "d MMM"), ...zero() }));
    for (const r of data ?? []) {
      const t = new Date(r.at).getTime();
      if (t >= start.getTime()) { totals[r.key]++; const i = Math.floor((t - start.getTime()) / DAY); if (days[i]) days[i][r.key]++; }
      else prev[r.key]++;
    }
    return { totals, prev, days };
  }, [data, start.getTime(), end.getTime()]);

  const periodDays = Math.round((end.getTime() - start.getTime()) / DAY);
  const exportCsv = () => {
    const csv = [["Date", ...METRICS.map((m) => m.label)].join(","), ...days.map((d) => [d.date, ...METRICS.map((m) => d[m.key])].join(","))].join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = `account-statistics-${format(start, "yyyy-MM-dd")}.csv`; a.click();
  };

  return (
    <section className="surface min-w-0 p-6">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto text-base font-semibold">Activity by day</h2>
        <div className="flex flex-wrap overflow-hidden rounded-md border">
          {RANGES.map(([v, l]) => <button key={v} type="button" onClick={() => setRange(v)} className={`border-r px-3 py-1.5 text-xs last:border-r-0 ${range === v ? "bg-accent font-medium text-primary" : "hover:bg-muted"}`}>{l}</button>)}
        </div>
        <Select value={campaign} onValueChange={setCampaign}>
          <SelectTrigger className="h-8 w-48 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">All campaigns</SelectItem>{campaigns.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
        </Select>
        <Button size="sm" variant="outline" onClick={exportCsv}><Download />Export</Button>
      </div>
      {range === "custom" && <div className="mt-3 flex flex-wrap items-center gap-2 text-xs"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-8 w-40" />to<Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-8 w-40" /></div>}
      <div className="mt-5 grid grid-cols-2 gap-4 rounded-lg border p-4 sm:grid-cols-3 xl:grid-cols-6">
        {METRICS.map((m) => {
          const cur = totals[m.key], p = prev[m.key];
          const pct = periodChange(cur, p);
          return <div key={m.key} className="min-w-0"><p className="truncate text-xs text-muted-foreground">{m.label}</p><div className="mt-1 flex items-center gap-2"><span className="font-display text-2xl font-semibold tabular-nums">{isPending ? "—" : cur}</span>{!isPending && pct !== null && <span title={`${p} in the previous ${periodDays} ${periodDays === 1 ? "day" : "days"}`} className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${pct > 0 ? "bg-success/10 text-success" : pct < 0 ? "bg-destructive/10 text-destructive" : "bg-muted text-muted-foreground"}`}>{pct > 0 ? <ArrowUp className="size-3" /> : pct < 0 ? <ArrowDown className="size-3" /> : null}{Math.abs(pct)}%</span>}</div>{!isPending && <p className="mt-1 truncate text-[10px] text-muted-foreground">{pct === null ? `${p} in previous ${periodDays}d` : `vs previous ${periodDays} ${periodDays === 1 ? "day" : "days"}`}</p>}</div>;
        })}
      </div>
      <WithdrawInvitations />
      <div className="mt-6 h-72">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={days} barGap={2}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="date" tick={{ fill: "var(--muted-foreground)", fontSize: 10 }} minTickGap={20} />
            <YAxis allowDecimals={false} tick={{ fill: "var(--muted-foreground)", fontSize: 10 }} width={28} />
            <Tooltip cursor={{ fill: "var(--muted)" }} contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", fontSize: 12 }} />
            <Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} />
            {METRICS.map((m) => <Bar key={m.key} dataKey={m.key} name={m.label} fill={m.color} radius={[3, 3, 0, 0]} maxBarSize={10} />)}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
