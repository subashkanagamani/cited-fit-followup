export type TableName =
  | "contacts" | "companies" | "deals" | "tasks" | "contact_lists" | "segments"
  | "email_templates" | "email_campaigns" | "whatsapp_campaigns" | "linkedin_campaigns"
  | "automations" | "custom_fields" | "outreach_templates" | "outreach_searches" | "outreach_exclusions" | "outreach_score_rules" | "outreach_privacy_requests";

export type FieldType =
  | "text" | "textarea" | "number" | "select" | "date" | "datetime" | "email" | "url" | "bool" | "ref" | "tags";

export interface FieldDef {
  key: string;
  label: string;
  type: FieldType;
  options?: { value: string; label: string }[];
  ref?: "contacts" | "companies" | "deals" | "contact_lists" | "linkedin_campaigns";
  required?: boolean;
  list?: boolean; // show in table
  default?: unknown;
  help?: string;
  readOnly?: boolean; // shown in table, hidden in form
}

const opts = (...v: string[]) => v.map((x) => ({ value: x, label: x.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()) }));

export const DEAL_STAGES = opts("lead", "contacted", "meeting_scheduled", "proposal_sent", "negotiation", "won", "lost");
export const DEAL_STATUS = opts("open", "won", "lost", "on_hold");
export const LIFECYCLE = opts("subscriber", "lead", "marketing_qualified", "sales_qualified", "opportunity", "customer", "evangelist");
export const CONTACT_STATUS = opts("active", "inactive", "unsubscribed", "bounced");
export const SOURCES = opts("manual", "import", "website", "referral", "linkedin", "whatsapp", "email", "event");
export const TASK_TYPES = opts("call", "email", "meeting", "demo", "follow_up", "proposal", "other");
export const TASK_PRIORITY = opts("low", "medium", "high", "urgent");
export const TASK_STATUS = opts("pending", "in_progress", "completed", "cancelled");
export const CAMPAIGN_STATUS = opts("draft", "scheduled", "sent", "paused");
export const AUDIENCE = opts("all_contacts", "list");
export const TRIGGERS = opts("contact_created", "contact_updated", "deal_created", "deal_stage_changed", "deal_won");
export const ACTIONS = [
  { value: "create_task", label: "Create a follow-up task" },
  { value: "add_tag", label: "Add a tag to the contact" },
  { value: "set_lifecycle", label: "Set contact lifecycle stage" },
];
export const CF_TYPES = opts("TEXT", "TEXTAREA", "NUMBER", "EMAIL", "PHONE", "DATE", "BOOLEAN", "SINGLE_SELECT", "URL");
export const SEG_FIELDS = [
  { value: "lifecycle_stage", label: "Lifecycle stage" },
  { value: "status", label: "Status" },
  { value: "source", label: "Source" },
  { value: "country", label: "Country" },
  { value: "city", label: "City" },
  { value: "job_title", label: "Job title" },
  { value: "lead_score", label: "Lead score" },
  { value: "tags", label: "Tag" },
];
export const SEG_OPS = [
  { value: "equals", label: "equals" },
  { value: "contains", label: "contains" },
  { value: "gt", label: "greater than" },
  { value: "lt", label: "less than" },
];

export const labelOf = (list: { value: string; label: string }[], v: unknown) =>
  list.find((o) => o.value === v)?.label ?? String(v ?? "");

export const ENTITIES: Record<TableName, { title: string; singular: string; fields: FieldDef[]; searchKeys: string[]; logAs?: string }> = {
  outreach_templates: { title: "Saved templates", singular: "template", searchKeys: ["name"], fields: [{key:"name",label:"Name",type:"text",required:true,list:true},{key:"description",label:"Description",type:"textarea",list:true},{key:"steps",label:"Sequence steps",type:"tags",default:[],readOnly:true}] },
  outreach_searches: { title: "Saved searches", singular: "search", searchKeys: ["name","keywords","job_title","location"], fields: [{key:"name",label:"Name",type:"text",required:true,list:true},{key:"search_url",label:"LinkedIn search URL",type:"url",required:true},{key:"keywords",label:"Keywords",type:"text",list:true},{key:"job_title",label:"Title",type:"text",list:true},{key:"location",label:"Location",type:"text",list:true},{key:"company",label:"Company",type:"text"},{key:"connection_degree",label:"Connection degree",type:"select",options:opts("any","first","second","third"),default:"any"},{key:"list_id",label:"Destination list",type:"ref",ref:"contact_lists",list:true},{key:"max_results",label:"Import limit",type:"number",default:25}] },
  outreach_exclusions: { title: "Exclusions", singular: "exclusion", searchKeys: ["name","match_value","reason"], fields: [{key:"name",label:"Name",type:"text",required:true,list:true},{key:"match_field",label:"Match",type:"select",options:opts("email","domain","linkedin_url","company_id","tag"),default:"email",list:true},{key:"match_value",label:"Value",type:"text",required:true,list:true},{key:"reason",label:"Reason",type:"textarea",list:true}] },
  outreach_score_rules: { title: "Scoring rules", singular: "scoring rule", searchKeys: ["name","contains_value"], fields: [{key:"name",label:"Name",type:"text",required:true,list:true},{key:"field",label:"Field",type:"select",options:opts("job_title","country","city","headline","source","tags"),default:"job_title",list:true},{key:"contains_value",label:"Contains",type:"text",required:true,list:true},{key:"points",label:"Points",type:"number",default:10,list:true}] },
  outreach_privacy_requests: { title: "Privacy requests", singular: "request", searchKeys: ["name","notes"], fields: [{key:"name",label:"Request reference",type:"text",required:true,list:true},{key:"contact_id",label:"Contact",type:"ref",ref:"contacts",list:true},{key:"request_type",label:"Request",type:"select",options:opts("export","delete","consent_update"),default:"export",list:true},{key:"status",label:"Status",type:"select",options:opts("pending_verification","verified","completed","rejected"),default:"pending_verification",list:true},{key:"verified_at",label:"Identity verified",type:"datetime"},{key:"completed_at",label:"Completed",type:"datetime"},{key:"notes",label:"Notes",type:"textarea"}] },
  contacts: {
    title: "Contacts", singular: "contact", logAs: "contact",
    searchKeys: ["first_name", "last_name", "email", "mobile", "job_title", "headline"],
    fields: [
      { key: "first_name", label: "First name", type: "text", required: true, list: true },
      { key: "last_name", label: "Last name", type: "text", list: true },
      { key: "email", label: "Email", type: "email", list: true },
      { key: "mobile", label: "Mobile", type: "text", list: true },
      { key: "phone", label: "Phone", type: "text" },
      { key: "job_title", label: "Job title", type: "text" },
      { key: "company_id", label: "Company", type: "ref", ref: "companies", list: true },
      { key: "lifecycle_stage", label: "Lifecycle", type: "select", options: LIFECYCLE, default: "lead", list: true },
      { key: "status", label: "Status", type: "select", options: CONTACT_STATUS, default: "active" },
      { key: "source", label: "Source", type: "select", options: SOURCES, default: "manual" },
      { key: "lead_score", label: "Lead score", type: "number", default: 0, list: true },
      { key: "linkedin_url", label: "LinkedIn URL", type: "url" },
      { key: "headline", label: "LinkedIn headline", type: "text" },
      { key: "linkedin_status", label: "LinkedIn", type: "select", options: opts("none", "invited", "connected", "messaged", "replied", "withdrawn"), default: "none", list: true, readOnly: true },
      { key: "city", label: "City", type: "text" },
      { key: "state", label: "State", type: "text" },
      { key: "country", label: "Country", type: "text" },
      { key: "time_zone", label: "Time zone", type: "text" },
      { key: "tags", label: "Tags", type: "tags", default: [] },
      { key: "email_opt_in", label: "Email opt-in", type: "bool", default: true },
      { key: "whatsapp_opt_in", label: "WhatsApp opt-in", type: "bool", default: true },
      { key: "do_not_contact", label: "Do not contact", type: "bool", default: false, list: true },
      { key: "exclusion_reason", label: "Suppression reason", type: "text" },
      { key: "consent_source", label: "Consent source", type: "text" },
      { key: "consent_at", label: "Consent recorded", type: "datetime" },
      { key: "retention_until", label: "Retention review date", type: "date" },
    ],
  },
  companies: {
    title: "Companies", singular: "company", logAs: "company",
    searchKeys: ["name", "website", "industry", "city"],
    fields: [
      { key: "name", label: "Company name", type: "text", required: true, list: true },
      { key: "website", label: "Website", type: "url", list: true },
      { key: "industry", label: "Industry", type: "text", list: true },
      { key: "phone", label: "Phone", type: "text" },
      { key: "employees", label: "Employees", type: "number", list: true },
      { key: "city", label: "City", type: "text", list: true },
      { key: "country", label: "Country", type: "text" },
      { key: "linkedin_url", label: "LinkedIn URL", type: "url" },
      { key: "description", label: "Description", type: "textarea" },
    ],
  },
  deals: {
    title: "Deals", singular: "deal", logAs: "deal",
    searchKeys: ["name"],
    fields: [
      { key: "name", label: "Deal name", type: "text", required: true, list: true },
      { key: "amount", label: "Amount", type: "number", default: 0, list: true },
      { key: "stage", label: "Stage", type: "select", options: DEAL_STAGES, default: "lead", list: true },
      { key: "status", label: "Status", type: "select", options: DEAL_STATUS, default: "open", list: true },
      { key:"source_campaign_id",label:"Source campaign",type:"ref",ref:"linkedin_campaigns" },
      { key: "probability", label: "Probability %", type: "number", default: 10 },
      { key: "expected_close_date", label: "Expected close", type: "date", list: true },
      { key: "contact_id", label: "Contact", type: "ref", ref: "contacts", list: true },
      { key: "company_id", label: "Company", type: "ref", ref: "companies" },
      { key: "description", label: "Description", type: "textarea" },
    ],
  },
  tasks: {
    title: "Tasks", singular: "task", logAs: "task",
    searchKeys: ["title", "description"],
    fields: [
      { key: "title", label: "Title", type: "text", required: true, list: true },
      { key: "task_type", label: "Type", type: "select", options: TASK_TYPES, default: "follow_up", list: true },
      { key: "priority", label: "Priority", type: "select", options: TASK_PRIORITY, default: "medium", list: true },
      { key: "status", label: "Status", type: "select", options: TASK_STATUS, default: "pending", list: true },
      { key: "due_at", label: "Due", type: "datetime", list: true },
      { key: "contact_id", label: "Contact", type: "ref", ref: "contacts", list: true },
      { key: "deal_id", label: "Deal", type: "ref", ref: "deals" },
      { key: "description", label: "Description", type: "textarea" },
    ],
  },
  contact_lists: {
    title: "Lists", singular: "list",
    searchKeys: ["name"],
    fields: [
      { key: "name", label: "List name", type: "text", required: true, list: true },
      { key: "description", label: "Description", type: "textarea", list: true },
    ],
  },
  segments: {
    title: "Smart lists", singular: "smart list",
    searchKeys: ["name"],
    fields: [
      { key: "name", label: "Segment name", type: "text", required: true, list: true },
      { key: "rule_field", label: "Field", type: "select", options: SEG_FIELDS, default: "lifecycle_stage", list: true },
      { key: "rule_op", label: "Condition", type: "select", options: SEG_OPS, default: "equals", list: true },
      { key: "rule_value", label: "Value", type: "text", required: true, list: true },
      { key: "description", label: "Description", type: "textarea" },
    ],
  },
  email_templates: {
    title: "Email templates", singular: "template",
    searchKeys: ["name", "subject"],
    fields: [
      { key: "name", label: "Template name", type: "text", required: true, list: true },
      { key: "subject", label: "Subject", type: "text", list: true },
      { key: "body", label: "Body", type: "textarea", help: "Simple email text. Use {{first_name}} to personalise, or click Design for the drag-and-drop builder." },
    ],
  },
  email_campaigns: {
    title: "Email newsletters", singular: "newsletter",
    searchKeys: ["name", "subject"],
    fields: [
      { key: "name", label: "Campaign name", type: "text", required: true, list: true },
      { key: "subject", label: "Subject", type: "text", list: true },
      { key: "audience_type", label: "Audience", type: "select", options: AUDIENCE, default: "all_contacts" },
      { key: "list_id", label: "List", type: "ref", ref: "contact_lists" },
      { key: "from_name", label: "From name", type: "text", help: "Leave empty to use the name from Settings → Connections." },
      { key: "status", label: "Status", type: "select", options: CAMPAIGN_STATUS, default: "draft", list: true, readOnly: true },
      { key: "recipients", label: "Recipients", type: "number", default: 0, list: true, readOnly: true },
      { key: "failed", label: "Failed", type: "number", default: 0, list: true, readOnly: true },
      { key: "opens", label: "Opens", type: "number", default: 0, list: true, readOnly: true },
      { key: "clicks", label: "Clicks", type: "number", default: 0, list: true, readOnly: true },
      { key: "body", label: "Body", type: "textarea", help: "Simple email text. Use {{first_name}} to personalise, or click Design for the drag-and-drop builder." },
    ],
  },
  whatsapp_campaigns: {
    title: "WhatsApp campaigns", singular: "WhatsApp campaign",
    searchKeys: ["name", "message"],
    fields: [
      { key: "name", label: "Campaign name", type: "text", required: true, list: true },
      { key: "audience_type", label: "Audience", type: "select", options: AUDIENCE, default: "all_contacts" },
      { key: "list_id", label: "List", type: "ref", ref: "contact_lists" },
      { key: "template_name", label: "Approved template name", type: "text", required: true, list: true, help: "Pick from the approved templates shown above the table." },
      { key: "template_language", label: "Template language", type: "text", default: "en_US" },
      { key: "status", label: "Status", type: "select", options: CAMPAIGN_STATUS, default: "draft", list: true, readOnly: true },
      { key: "recipients", label: "Recipients", type: "number", default: 0, list: true, readOnly: true },
      { key: "failed", label: "Failed", type: "number", default: 0, list: true, readOnly: true },
      { key: "delivered", label: "Delivered", type: "number", default: 0, list: true, readOnly: true },
      { key: "replies", label: "Replies", type: "number", default: 0, list: true, readOnly: true },
      { key: "message", label: "Notes (optional)", type: "textarea", help: "If the template has a {{1}} variable, it's filled with the contact's first name." },
    ],
  },
  linkedin_campaigns: {
    title: "LinkedIn sequences", singular: "sequence",
    searchKeys: ["name", "message"],
    fields: [
      { key: "name", label: "Sequence name", type: "text", required: true, list: true },
      { key: "list_id", label: "List", type: "ref", ref: "contact_lists", list: true, required: true },
      { key: "steps", label: "Steps, in order", type: "tags", default: ["view_profile", "send_invitation", "send_message"], help: "Any of: view_profile, send_invitation (with note), send_invitation_plain (no note), send_message, withdraw_invitation" },
      { key: "automated", label: "Run automatically (via Unipile)", type: "bool", default: false, help: "On: steps run on their own from your connected LinkedIn account. Off: they become manual tasks." },
      { key: "step_gap_days", label: "Days between steps", type: "number", default: 2 },
      { key: "status", label: "Status", type: "select", options: CAMPAIGN_STATUS, default: "draft", list: true, readOnly: true },
      { key: "requests_sent", label: "Requests sent", type: "number", default: 0, list: true, readOnly: true },
      { key: "connected", label: "Connected", type: "number", default: 0, list: true, readOnly: true },
      { key: "replies", label: "Replies", type: "number", default: 0, list: true, readOnly: true },
      { key: "message", label: "Message text", type: "textarea", help: "Used for invitation notes and messages. {{first_name}} is replaced." },
    ],
  },
  automations: {
    title: "Automations", singular: "automation",
    searchKeys: ["name", "description"],
    fields: [
      { key: "name", label: "Name", type: "text", required: true, list: true },
      { key: "trigger_type", label: "When", type: "select", options: TRIGGERS, default: "contact_created", list: true },
      { key: "action_type", label: "Then", type: "select", options: ACTIONS, default: "create_task", list: true },
      { key: "action_value", label: "Value", type: "text", list: true, help: "Task title, tag name, or lifecycle stage (e.g. customer)." },
      { key: "is_active", label: "Active", type: "bool", default: false, list: true },
      { key: "run_count", label: "Runs", type: "number", default: 0, list: true, readOnly: true },
      { key: "description", label: "Description", type: "textarea" },
    ],
  },
  custom_fields: {
    title: "Custom fields", singular: "custom field",
    searchKeys: ["label", "field_key"],
    fields: [
      { key: "label", label: "Label", type: "text", required: true, list: true },
      { key: "field_key", label: "Key", type: "text", required: true, list: true, help: "Lowercase, no spaces, e.g. budget" },
      { key: "field_type", label: "Type", type: "select", options: CF_TYPES, default: "TEXT", list: true },
      { key: "options", label: "Options (for select)", type: "tags", default: [] },
    ],
  },
};
