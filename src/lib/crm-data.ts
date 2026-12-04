import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { TableName } from "./crm-config";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = any;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = (t: string) => supabase.from(t as any) as any;

export function useRows(table: TableName | "activities" | "notes" | "profiles", order = "created_at", options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: [table], staleTime: 60000, ...options,
    queryFn: async () => {
      // One request returns at most 1,000 rows, so read page by page; feeds only need the newest page.
      const cap = table === "activities" || table === "notes" ? 1000 : 20000;
      const rows: Row[] = [];
      for (let from = 0; from < cap; from += 1000) {
        const { data, error } = await db(table).select("*").order(order, { ascending: false }).order("id").range(from, from + 999);
        if (error) throw error;
        rows.push(...(data ?? []));
        if (!data || data.length < 1000) break;
      }
      return rows;
    },
  });
}

export async function logActivity(entity_type: string, entity_id: string, kind: string, summary: string) {
  await db("activities").insert({ entity_type, entity_id, kind, summary });
}

// Adds/removes a contact from lists so its membership matches `listIds`.
async function syncContactLists(contactId: string, listIds: string[]) {
  const { data: lists, error } = await db("contact_lists").select("id, contact_ids");
  if (error) throw error;
  for (const l of (lists ?? []) as { id: string; contact_ids: string[] }[]) {
    const has = (l.contact_ids ?? []).includes(contactId);
    const want = listIds.includes(l.id);
    if (has === want) continue;
    const next = want ? [...(l.contact_ids ?? []), contactId] : l.contact_ids.filter((c) => c !== contactId);
    const r = await db("contact_lists").update({ contact_ids: next }).eq("id", l.id);
    if (r.error) throw new Error(`Saved, but couldn't update a list: ${r.error.message}`);
  }
}

// Takes deleted contact ids out of every list so counts stay true.
async function dropFromLists(ids: string[]) {
  const { data: lists, error } = await db("contact_lists").select("id, contact_ids");
  if (error) throw error;
  for (const l of (lists ?? []) as { id: string; contact_ids: string[] }[]) {
    const cur = l.contact_ids ?? [];
    const next = cur.filter((c) => !ids.includes(c));
    if (next.length === cur.length) continue;
    const r = await db("contact_lists").update({ contact_ids: next }).eq("id", l.id);
    if (r.error) throw new Error(`Deleted, but couldn't update a list: ${r.error.message}`);
  }
}

export function useSave(table: TableName | "notes", logAs?: string, nameKey = "name") {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (values: Row | Omit<Row, "id">) => {
      const { id, created_at, updated_at, owner_id, _list_ids, ...rest } = values as Row;
      void created_at; void updated_at; void owner_id;
      let data: Row;
      if (id) {
        const r = await db(table).update(rest).eq("id", id).select().single();
        if (r.error) throw r.error;
        data = r.data;
        if (logAs) await logActivity(logAs, id, `${logAs}_updated`, `Updated ${logAs} ${data[nameKey] ?? ""}`);
      } else {
        const r = await db(table).insert(rest).select().single();
        if (r.error) throw r.error;
        data = r.data;
        if (logAs) await logActivity(logAs, data.id, `${logAs}_created`, `Created ${logAs} ${data[nameKey] ?? ""}`);
      }
      if (table === "contacts" && Array.isArray(_list_ids)) await syncContactLists(data.id, _list_ids as string[]);
      return data as Row;
    },
    onSuccess: () => {
      qc.invalidateQueries();
      toast.success("Saved");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useBulkInsert(table: TableName) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (rows: Record<string, unknown>[]) => {
      for (let i = 0; i < rows.length; i += 200) {
        const { error } = await db(table).insert(rows.slice(i, i + 200));
        if (error) throw error;
      }
      return rows.length;
    },
    onSuccess: (n) => { qc.invalidateQueries(); toast.success(`Imported ${n} rows`); },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useRemove(table: TableName | "notes") {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error, count } = await db(table).delete({ count: "exact" }).eq("id", id);
      if (error) throw error;
      if (count === 0) throw new Error("You don't have permission to delete this.");
      if (table === "contacts") await dropFromLists([id]);
    },
    onSuccess: () => { qc.invalidateQueries(); toast.success("Deleted"); },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useBulkRemove(table: TableName) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (ids: string[]) => {
      let deleted = 0;
      for (let i = 0; i < ids.length; i += 200) {
        const { error, count } = await db(table).delete({ count: "exact" }).in("id", ids.slice(i, i + 200));
        if (error) throw error;
        deleted += count ?? 0;
      }
      if (table === "contacts" && deleted) {
        const alive = new Set<string>();
        for (let i = 0; i < ids.length; i += 200) {
          const r = await db(table).select("id").in("id", ids.slice(i, i + 200));
          if (r.error) throw r.error;
          for (const row of (r.data ?? []) as { id: string }[]) alive.add(row.id);
        }
        await dropFromLists(ids.filter((id) => !alive.has(id)));
      }
      return { deleted, skipped: ids.length - deleted };
    },
    onSuccess: ({ deleted, skipped }) => {
      qc.invalidateQueries();
      toast.success(`Deleted ${deleted}`);
      if (skipped) toast.error(`${skipped} couldn't be deleted — you can only delete records you created.`);
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export const fullName = (c?: Row) => (c ? [c.first_name, c.last_name].filter(Boolean).join(" ") : "");
export const refLabel = (r?: Row) => (r ? r.name ?? fullName(r) ?? r.title : "");
export const money = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n || 0);

export function matchSegment(c: Row, field: string, op: string, value: string) {
  const v = c[field];
  if (field === "tags") return (v ?? []).some((t: string) => t.toLowerCase() === value.toLowerCase());
  if (op === "gt") return Number(v) > Number(value);
  if (op === "lt") return Number(v) < Number(value);
  const s = String(v ?? "").toLowerCase();
  return op === "contains" ? s.includes(value.toLowerCase()) : s === value.toLowerCase();
}
