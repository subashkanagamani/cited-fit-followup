import { useMemo } from "react";
import type { FieldDef, FieldType } from "@/lib/crm-config";
import { useRows } from "@/lib/crm-data";

const MAP: Record<string, FieldType> = {
  TEXT: "text", TEXTAREA: "text", NUMBER: "number", EMAIL: "email", PHONE: "text",
  DATE: "date", BOOLEAN: "bool", SINGLE_SELECT: "select", URL: "url",
};

export function useCustomFieldDefs(): FieldDef[] {
  const { data = [] } = useRows("custom_fields");
  return useMemo(
    () => data.filter((f) => f.entity_type === "contact").map((f) => ({
      key: f.field_key, label: f.label, type: MAP[f.field_type] ?? "text",
      options: (f.options ?? []).map((o: string) => ({ value: o, label: o })),
    })),
    [data],
  );
}
