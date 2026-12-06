import "@xyflow/react/dist/style.css";
import { useEffect, useMemo, useState } from "react";
import { ReactFlow, ReactFlowProvider, Background, Handle, Position, applyNodeChanges, useReactFlow, type Node, type Edge, type NodeProps, type NodeChange } from "@xyflow/react";
import dagre from "@dagrejs/dagre";
import { Ban, Clock, Eye, GitBranch, Linkedin, Mail, Maximize2, MessageCircle, MessageSquare, MinusCircle, Plus, Trash2, UserPlus, ZoomIn, ZoomOut, X, FlaskConical, ThumbsUp, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectTrigger, SelectContent, SelectValue, SelectItem } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { BookmarkPlus } from "lucide-react";
import { STEP_EXTRAS, STEP_TESTS, TEST_CARRIER, type StepExtra, type StepTest } from "@/lib/sequence-extras";
import { insertSequenceStep, nextTarget, reachableSequenceSteps, removeSequenceStep, type SequenceAction, type SequenceStep } from "@/lib/sequence-graph";

const labels: Record<SequenceAction, string> = { view_profile: "View profile", send_invitation: "Send invite with note", send_invitation_plain: "Send invite", send_message: "Message", withdraw_invitation: "Withdraw invite", send_email: "Send email", send_whatsapp: "WhatsApp template" };
const icons: Record<SequenceAction, typeof Eye> = { view_profile: Eye, send_invitation: Linkedin, send_invitation_plain: Linkedin, send_message: MessageCircle, withdraw_invitation: Ban, send_email: Mail, send_whatsapp: MessageSquare };
const branchLabels: Record<string, { yes: string; no: string }> = { opened: { yes: "Opened", no: "Not opened" }, clicked: { yes: "Clicked", no: "No click" }, has_email: { yes: "Has email", no: "No email" }, has_linkedin: { yes: "Has LinkedIn", no: "No LinkedIn" }, has_phone: { yes: "Has WhatsApp", no: "No WhatsApp" }, connected: { yes: "Accepted", no: "Still not accepted" }, not_connected: { yes: "Still not accepted", no: "Accepted" }, no_reply: { yes: "No reply", no: "Replied" }, replied: { yes: "Replied", no: "No reply" } };
const delayLabel = (d?: number) => d === undefined ? null : d === 0 ? "No delay" : `${d} ${d === 1 ? "day" : "days"}`;
const conditions = { always: "Always run", connected: "If connected", not_connected: "If not connected", no_reply: "If no reply", replied: "If replied" };
const extraIcons: Record<StepExtra, typeof Eye> = { like_post: ThumbsUp, inmail: Send };
/** What a step is called on the canvas and in the editor. */
const titleOf = (s: SequenceStep) => s.conditionOnly ? (s.test ? STEP_TESTS[s.test].label : conditions[s.condition ?? "always"]) : s.a === "view_profile" && s.do ? STEP_EXTRAS[s.do].label : labels[s.a];
const writes = (s: SequenceStep | undefined) => !!s && !s.conditionOnly && (["send_invitation", "send_message", "send_email", "send_whatsapp"].includes(s.a) || (s.a === "view_profile" && s.do === "inmail"));
type DelayField = "d" | "nextDelay" | "yesDelay" | "noDelay";
type FlowData = { extra?: StepExtra | undefined; title: string; subtitle?: string; kind: "action" | "condition" | "end" | "add" | "delay"; index?: number; warning?: boolean; source?: number | null; branch?: "yes" | "no" | undefined; add?: (value: string, source: number | null, branch: "yes" | "no") => void; readOnly?: boolean; editableDelays?: boolean; action?: SequenceAction | undefined; delay?: number | undefined; branchText?: string | undefined; ab?: boolean; terminal?: boolean; split?: boolean; edit?: (index: number, field: DelayField, value: number) => void; delayField?: DelayField; remove?: (index: number) => void };
type FlowNode = Node<FlowData>;

function AddNodeMenu({ data }: { data: FlowData }) {
  const [ended, setEnded] = useState(false);
  return <div className="flex items-center overflow-hidden rounded-lg border bg-card shadow-soft nodrag nopan">
    <DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" className={cn("h-11 gap-2 rounded-none px-5 text-sm", !data.terminal && "h-7 px-1.5")} disabled={data.readOnly} aria-label={data.title}><Plus className="sequence-plus size-5" />{data.terminal && (ended ? "Add step" : "Add")}</Button></DropdownMenuTrigger>
      <DropdownMenuContent className="w-64 max-w-[calc(100vw-1rem)] max-h-[min(var(--radix-dropdown-menu-content-available-height),70vh)] overflow-y-auto overscroll-contain p-2" align="center" side="bottom" collisionPadding={12} avoidCollisions>
        <DropdownMenuLabel>Actions:</DropdownMenuLabel>
        {Object.entries(labels).map(([value, label]) => { const Icon = icons[value as SequenceAction]; return <DropdownMenuItem className="gap-3 py-2.5" key={value} onSelect={() => data.add?.(value, data.source ?? null, data.branch ?? "yes")}><Icon className="size-4" />{label}</DropdownMenuItem>; })}
        {(Object.keys(STEP_EXTRAS) as StepExtra[]).map(key => { const Icon = extraIcons[key]; return <DropdownMenuItem className="gap-3 py-2.5" key={key} title={STEP_EXTRAS[key].hint} onSelect={() => data.add?.(`extra:${key}`, data.source ?? null, data.branch ?? "yes")}><Icon className="size-4" />{STEP_EXTRAS[key].label}</DropdownMenuItem>; })}
        {["Endorse skills", "Follow"].map(label => <DropdownMenuItem disabled key={label} className="justify-between py-2"><span>{label}</span><span className="text-[10px]">Unavailable</span></DropdownMenuItem>)}
        <DropdownMenuSeparator /><DropdownMenuLabel>Conditions:</DropdownMenuLabel>
        {Object.entries(conditions).filter(([key]) => key !== "always").map(([value,label]) => <DropdownMenuItem className="gap-3 py-2.5" key={value} onSelect={() => data.add?.(`condition:${value}`, data.source ?? null, data.branch ?? "yes")}><GitBranch className="size-4" />{label}</DropdownMenuItem>)}
        {(Object.keys(STEP_TESTS) as StepTest[]).map(key => <DropdownMenuItem className="gap-3 py-2.5" key={key} title={STEP_TESTS[key].hint} onSelect={() => data.add?.(`test:${key}`, data.source ?? null, data.branch ?? "yes")}><GitBranch className="size-4" />{STEP_TESTS[key].label}</DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
    {data.terminal && data.source !== null && <Button variant="ghost" className="h-11 gap-2 rounded-none border-l px-5 text-muted-foreground" disabled={data.readOnly || ended} onClick={() => setEnded(true)} aria-label={`End ${data.branch ?? "next"} path`}><MinusCircle className="size-5" />{ended ? "Ended" : "End"}</Button>}
  </div>;
}

function TreeNode({ data, selected }: NodeProps<FlowNode>) {
  if (data.kind === "add" || data.kind === "delay") return <div className="sequence-junction flex w-[320px] flex-col items-center justify-center gap-4">
    {data.source !== null && <Handle type="target" position={Position.Top} isConnectable={false} />}
    {data.branchText && <span className={cn("sequence-branch-label text-sm font-semibold", data.branch === "no" ? "text-destructive" : "text-success")}>{data.branchText}</span>}
    {data.delay !== undefined && <Button variant="outline" disabled={!data.editableDelays} className="sequence-delay nodrag nopan h-10 gap-2 rounded-full px-4" aria-label={`Edit delay before ${data.title}`} onClick={event => { event.stopPropagation(); if(data.index !== undefined) data.edit?.(data.index, data.delayField ?? "d", data.delay ?? 0); }}><Clock className="size-5" />{delayLabel(data.delay)}</Button>}
    {data.kind === "add" && <AddNodeMenu data={data} />}
    {!data.terminal && <Handle type="source" position={Position.Bottom} isConnectable={false} />}
  </div>;
  const Icon = data.extra ? extraIcons[data.extra] : data.action ? icons[data.action] : GitBranch;
  return <div className={cn("sequence-node relative flex min-h-[64px] w-[320px] items-center gap-3 rounded-lg border bg-card px-4 py-3", selected && "ring-2 ring-primary", data.warning && "border-warning")}>
    <Handle type="target" position={Position.Top} isConnectable={false} />
    <span className="grid size-10 shrink-0 place-items-center rounded-full border"><Icon className="size-5" /></span><span className="min-w-0 flex-1 break-words text-sm font-semibold">{data.title}</span>
    {!data.readOnly && <Button variant="ghost" size="icon" className="nodrag nopan size-8 shrink-0 hover:text-destructive" title="Delete step" aria-label={`Delete ${data.title} step ${Number(data.index) + 1}`} onClick={event => { event.stopPropagation(); if (data.index !== undefined) data.remove?.(data.index); }}><Trash2 className="size-4" /></Button>}
    {data.ab && <span className="absolute -bottom-7 right-0 flex items-center gap-1 rounded-b border bg-card px-3 py-1 text-xs text-muted-foreground"><FlaskConical className="size-3" />A/B test</span>}
    {data.split ? <><Handle id="yes" type="source" position={Position.Bottom} className="sequence-yes-handle" isConnectable={false} /><Handle id="no" type="source" position={Position.Bottom} className="sequence-no-handle" isConnectable={false} /></> : <Handle type="source" position={Position.Bottom} isConnectable={false} />}
  </div>;
}
const nodeTypes = { sequence: TreeNode };

function buildTree(steps: SequenceStep[], add: NonNullable<FlowData["add"]>, readOnly: boolean, edit: NonNullable<FlowData["edit"]>, remove: NonNullable<FlowData["remove"]>, editableDelays: boolean) {
  const nodes: FlowNode[] = [];
  const edges: Edge[] = [];
  const reachable = reachableSequenceSteps(steps);
  const folded = new Map<number, number>();
  steps.forEach((step, i) => { const next = nextTarget(steps, i, "yes") - 1; if (["send_invitation", "send_invitation_plain"].includes(step.a) && step.condition === "always" && next === i + 1 && steps[next]?.conditionOnly && steps[next]?.condition === "connected") folded.set(next, i); });
  const entry = (target: number): string => { const i = target - 1; const parent = folded.get(i); return parent === undefined ? `step-${i}` : `step-${parent}`; };
  const edge = (source: string, target: string, branch?: "yes" | "no") => edges.push({ id: `${source}-${branch ?? "next"}-${target}`, source, target, ...(branch ? { sourceHandle: branch } : {}), type: "smoothstep", className: "sequence-edge-next" });
  const destination = (source: string, target: number, index: number, branch?: "yes" | "no", condition?: string) => {
    const terminal = target > steps.length;
    const id = `add-${source}-${branch ?? "next"}`;
    const delayField: DelayField = !terminal ? "d" : branch === "yes" ? "yesDelay" : branch === "no" ? "noDelay" : "nextDelay";
    const delay = terminal ? steps[index]?.[delayField] ?? 0 : steps[target - 1]?.d;
    nodes.push({ id, type: "sequence", draggable: false, position: { x: 0, y: 0 }, data: { title: branch ? `Add ${branch === "yes" ? "Yes" : "No"} step after ${index + 1}` : `Add step after ${index + 1}`, kind: terminal ? "add" : "delay", source: index, index: terminal ? index : target - 1, branch, branchText: branch ? branchLabels[condition ?? ""]?.[branch] : undefined, delay, delayField, terminal, add, readOnly, editableDelays, edit } });
    edge(source, id, branch);
    if (!terminal) { const plus = `${id}-plus`; nodes.push({id: plus, type:"sequence", draggable:false, position:{x:0,y:0}, data:{title: `Add step after ${index + 1}${branch ? ` on ${branch}` : ""}`, kind:"add", source:index, branch, add, readOnly, terminal:false}}); edge(id, plus); edge(plus, entry(target)); }
  };
  steps.forEach((step, i) => {
    if (folded.has(i)) return;
    const conditional = step.condition && step.condition !== "always";
    const foldIndex = [...folded.entries()].find(([,parent]) => parent === i)?.[0];
    const split = !!conditional || foldIndex !== undefined;
    nodes.push({ id: `step-${i}`, type: "sequence", position: { x: 0, y: 0 }, data: { index: i, kind: step.conditionOnly ? "condition" : "action", action: step.conditionOnly ? undefined : step.a, extra: step.conditionOnly ? undefined : step.do, title: titleOf(step), warning: !reachable.has(i), ab: !!step.b, split, readOnly, remove } });
    if (split) {
      const sourceIndex = foldIndex ?? i;
      const cond = steps[sourceIndex]?.test ?? steps[sourceIndex]?.condition;
      destination(`step-${i}`, nextTarget(steps, sourceIndex, "no"), sourceIndex, "no", cond);
      destination(`step-${i}`, nextTarget(steps, sourceIndex, "yes"), sourceIndex, "yes", cond);
    } else destination(`step-${i}`, nextTarget(steps, i, "yes"), i);
  });
  if (!steps.length) nodes.push({ id:"empty-add", type:"sequence", draggable:false, position:{x:0,y:0}, data:{title:"Add first step", kind:"add", source:null, terminal:true, add, readOnly} });
  const graph = new dagre.graphlib.Graph().setGraph({ rankdir: "TB", nodesep: 64, ranksep: 38, marginx: 30, marginy: 30 }).setDefaultEdgeLabel(() => ({}));
  const height = (node: FlowNode) => node.data.kind === "delay" ? (node.data.branchText ? 100 : 40) : node.data.kind === "add" ? (node.data.terminal && node.data.source !== null ? (node.data.branchText ? 148 : 100) : 44) : 64;
  nodes.forEach(node => graph.setNode(node.id, { width: 320, height: height(node) }));
  edges.forEach(e => graph.setEdge(e.source, e.target));
  dagre.layout(graph);
  const width = graph.graph().width ?? 0;
  return { nodes: nodes.map(node => { const p = graph.node(node.id); const position = { x: width - p.x - 160, y: p.y - height(node) / 2 }; return { ...node, position: node.data.kind === "action" && node.data.index !== undefined ? steps[node.data.index]?.position ?? position : position }; }), edges };
}

export function SequenceFlow(props: { steps: SequenceStep[]; setSteps: (steps: SequenceStep[]) => void; readOnly: boolean; editableDelays?: boolean; editableMessages?: boolean }) {
  return <ReactFlowProvider><SequenceFlowInner {...props} /></ReactFlowProvider>;
}

function SequenceFlowInner({ steps, setSteps, readOnly, editableDelays = !readOnly, editableMessages = !readOnly }: { steps: SequenceStep[]; setSteps: (steps: SequenceStep[]) => void; readOnly: boolean; editableDelays?: boolean; editableMessages?: boolean }) {
  const flow = useReactFlow();
  const topology = steps.map(s => `${s.a}:${s.condition}:${s.conditionOnly}:${s.yes}:${s.no}`).join("|");
  const addChoice: NonNullable<FlowData["add"]> = (value, source, branch) => {
    const isTest = value.startsWith("test:");
    const isExtra = value.startsWith("extra:");
    const isCondition = value.startsWith("condition:") || isTest;
    let next = insertSequenceStep(steps, source, branch, isCondition || isExtra ? "view_profile" : value as SequenceAction);
    const index = source === null ? steps.length : source + 1;
    if (isTest) { const inserted = next[index]; const test = value.slice(5) as StepTest; if (inserted) next[index] = { ...inserted, conditionOnly: true, condition: TEST_CARRIER, test, no: inserted.yes, ...(STEP_TESTS[test].waits ? { noDelay: 3 } : {}) }; }
    else if (isCondition) { const inserted = next[index]; if (inserted) next[index] = { ...inserted, conditionOnly: true, condition: value.slice(10) as SequenceStep["condition"], no: inserted.yes }; }
    if (isExtra) { const inserted = next[index]; const extra = value.slice(6) as StepExtra; if (inserted) next[index] = { ...inserted, do: extra, m: STEP_EXTRAS[extra].writes ? "Hi {{first_name}}, " : "" }; }
    if (!isCondition && ["send_invitation", "send_invitation_plain"].includes(value)) {
      next = insertSequenceStep(next, index, "yes", "view_profile");
      const check = next[index + 1];
      if (check) next[index + 1] = { ...check, conditionOnly: true, condition: "connected", no: next.length + 1 };
    }
    setSteps(next); setSelected(isCondition ? null : index);
    if (["send_invitation", "send_message", "send_email", "send_whatsapp", "extra:inmail"].includes(value)) openNote(index, next[index]?.m ?? "", next[index]?.b ?? "");
  };
  const [selected, setSelected] = useState<number | null>(null);
  const [noteIndex, setNoteIndex] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [alternateNote, setAlternateNote] = useState("");
  const openNote = (index: number, message: string, alternate = "") => { setNote(message); setAlternateNote(alternate); setVariant(false); setNoteIndex(index); };
  const [delayEditor, setDelayEditor] = useState<{ index: number; field: DelayField } | null>(null);
  const [delayValue, setDelayValue] = useState(0);
  const [delayUnit, setDelayUnit] = useState<"days" | "hours">("days");
  const openDelay: NonNullable<FlowData["edit"]> = (index, field, value) => { if (!editableDelays) return; setDelayValue(value); setDelayUnit("days"); setDelayEditor({ index, field }); };
  const deleteStep = (index: number) => { if (readOnly) return; setSteps(removeSequenceStep(steps, index)); setSelected(null); setNoteIndex(null); setDelayEditor(null); };
  const graph = useMemo(() => buildTree(steps, addChoice, readOnly, openDelay, deleteStep, editableDelays), [steps, readOnly, editableDelays]);
  const [nodes, setNodes] = useState<FlowNode[]>(graph.nodes);
  const [zoom, setZoom] = useState(1);
  const [variant, setVariant] = useState(false);
  useEffect(() => { setNodes(graph.nodes); }, [graph]);
  useEffect(() => { const timer = setTimeout(() => void flow.fitView({ padding: 0.2, maxZoom: 1, duration: 250 }), 60); return () => clearTimeout(timer); }, [topology, flow]);
  const step = selected === null ? undefined : steps[selected];
  const update = (patch: Partial<SequenceStep>) => { if (selected === null) return; setSteps(steps.map((s, i) => i === selected ? { ...s, ...patch } : s)); };
  const messageStep = noteIndex === null ? undefined : steps[noteIndex];
  const invitation = messageStep?.a === "send_invitation";
  const messageLimit = invitation ? 300 : 2000;
  const messageTitle = invitation ? "Add a personalized note to your request" : messageStep?.do === "inmail" ? "Write your InMail" : messageStep?.a === "send_email" ? "Write your email" : messageStep?.a === "send_whatsapp" ? "WhatsApp template" : "Write your LinkedIn message";
  const draft = variant ? alternateNote : note;
  const setDraft = variant ? setAlternateNote : setNote;
  const unreachable = steps.length - reachableSequenceSteps(steps).size;
  return <div className="space-y-2">
    {unreachable > 0 && <p role="status" className="text-xs text-warning">{unreachable} unreachable {unreachable === 1 ? "step" : "steps"}. Connect or remove the highlighted steps before saving.</p>}
    <div className="sequence-canvas relative h-[min(68vh,760px)] min-h-[360px] overflow-hidden rounded-lg border bg-muted/40">
      <ReactFlow nodes={nodes} edges={graph.edges} nodeTypes={nodeTypes} onNodesChange={(changes: NodeChange<FlowNode>[]) => setNodes(current => applyNodeChanges(changes, current))} onNodeClick={(_, node) => { if (node.data.kind !== "action" && node.data.kind !== "condition") return; const index = node.data.index; setSelected(index ?? null); setVariant(false); if (index !== undefined && writes(steps[index])) openNote(index, steps[index]?.m ?? "", steps[index]?.b ?? ""); }} nodesDraggable={!readOnly} onNodeDragStop={(_, node) => { const index = node.data.index; if (node.data.kind !== "action" || index === undefined) return; setSteps(steps.map((s, i) => i === index ? { ...s, position: node.position } : s)); }} onMove={(_, viewport) => setZoom(viewport.zoom)} nodesConnectable={false} edgesReconnectable={false} deleteKeyCode={null} minZoom={0.25} maxZoom={2} fitView fitViewOptions={{ padding: 0.2, maxZoom: 1 }} proOptions={{ hideAttribution: true }}>
        <Background gap={20} size={1} />
      </ReactFlow>

      <div className="absolute bottom-3 left-3 z-10 flex items-center gap-1 rounded-md border bg-card p-1 shadow-soft">
        <Button variant="ghost" size="icon" className="size-8" aria-label="Zoom out" title="Zoom out" onClick={() => flow.zoomOut({ duration: 150 })}><ZoomOut /></Button>
        <span className="w-12 text-center text-xs tabular-nums">{Math.round(zoom * 100)}%</span>
        <Button variant="ghost" size="icon" className="size-8" aria-label="Zoom in" title="Zoom in" onClick={() => flow.zoomIn({ duration: 150 })}><ZoomIn /></Button>
        <Button variant="ghost" size="icon" className="size-8" aria-label="Fit sequence" title="Fit sequence" onClick={() => flow.fitView({ padding: 0.2, maxZoom: 1, duration: 250 })}><Maximize2 /></Button>
      </div>
    </div>
    {step && selected !== null && <section className="border-t pt-4" aria-label="Step editor">
      <div className="mb-3 flex items-center gap-2"><h3 className="flex-1 text-sm font-semibold">Step {selected + 1} · {titleOf(step)}</h3><Button variant="ghost" size="icon" aria-label="Close step editor" onClick={() => setSelected(null)}><X /></Button></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-3">
          {(step.test || step.do) && <p className="text-sm text-muted-foreground">{step.test ? STEP_TESTS[step.test].hint : step.do ? STEP_EXTRAS[step.do].hint : ""}{step.test && STEP_TESTS[step.test].waits ? ` Waits ${step.noDelay ?? 0} ${step.noDelay === 1 ? "day" : "days"} (the No path delay) before taking No.` : ""}</p>}
          {!step.conditionOnly && !step.do && <Select value={step.a} disabled={readOnly} onValueChange={v => update({ a: v as SequenceAction })}><SelectTrigger aria-label="Step action"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(labels).map(([key, value]) => <SelectItem key={key} value={key}>{value}</SelectItem>)}</SelectContent></Select>}
          <Button variant="outline" disabled={!editableDelays} onClick={() => openDelay(selected, "d", step.d)}><Clock className="size-4" />Delay: {delayLabel(step.d)}</Button>
          {!step.test && <Select value={step.condition ?? "always"} disabled={readOnly} onValueChange={v => update({ condition: v as SequenceStep["condition"] })}><SelectTrigger aria-label="Step condition"><GitBranch className="size-4" /><SelectValue /></SelectTrigger><SelectContent>{Object.entries(conditions).filter(([key]) => !step.conditionOnly || key !== "always").map(([key, value]) => <SelectItem key={key} value={key}>{value}</SelectItem>)}</SelectContent></Select>}

        </div>
        <div className="space-y-3">
          {writes(step) && <Button variant="outline" onClick={() => openNote(selected, step.m, step.b ?? "")}><MessageCircle className="size-4" />Edit message</Button>}
          {!readOnly && <Button variant="ghost" size="sm" className="text-destructive" onClick={() => deleteStep(selected)}><Trash2 className="size-4" />Remove step</Button>}
        </div>
      </div>
    </section>}
    <Dialog open={delayEditor !== null} onOpenChange={open => { if (!open) setDelayEditor(null); }}>
      <DialogContent className="z-[60] max-h-[90dvh] overflow-y-auto sm:max-w-[410px]" onCloseAutoFocus={event => event.preventDefault()}>
        <DialogHeader><DialogTitle>Delay before the next action:</DialogTitle></DialogHeader>
        <div className="flex items-center gap-4 py-4">
          <Input autoFocus aria-label="Delay amount" className="h-12 w-24" type="number" min={0} max={delayUnit === "days" ? 60 : 1440} step={delayUnit === "days" ? 1 : 24} value={delayValue} onChange={event => setDelayValue(Number(event.target.value))} />
          <div className="flex flex-1 overflow-hidden rounded-md border" role="group" aria-label="Delay unit">
            {(["days", "hours"] as const).map(unit => <Button key={unit} className="h-12 flex-1 rounded-none" variant={delayUnit === unit ? "secondary" : "ghost"} aria-pressed={delayUnit === unit} onClick={() => { if (unit === delayUnit) return; setDelayValue(value => unit === "hours" ? value * 24 : value / 24); setDelayUnit(unit); }}>{unit === "days" ? "Days" : "Hours"}</Button>)}
          </div>
        </div>
        {delayUnit === "hours" && <p className="text-xs text-muted-foreground">Hour delays currently use 24-hour increments.</p>}
        <DialogFooter className="sm:justify-start">
          <Button className="flex-1" disabled={!editableDelays || !Number.isFinite(delayValue) || delayValue < 0 || delayValue > (delayUnit === "days" ? 60 : 1440) || !Number.isInteger(delayUnit === "days" ? delayValue : delayValue / 24)} onClick={() => { if (!delayEditor) return; setSteps(steps.map((s, i) => i === delayEditor.index ? { ...s, [delayEditor.field]: delayUnit === "days" ? delayValue : delayValue / 24 } : s)); setDelayEditor(null); }}>Apply</Button>
          <Button variant="ghost" onClick={() => setDelayEditor(null)}>Cancel</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    <Dialog open={noteIndex !== null} onOpenChange={open => { if (!open) setNoteIndex(null); }}>
      <DialogContent className="z-[60] max-h-[90dvh] overflow-y-auto sm:max-w-[700px]" onCloseAutoFocus={event => event.preventDefault()}>
        <DialogHeader><DialogTitle>{messageTitle}</DialogTitle></DialogHeader>
        <div className="flex gap-2 border-b pb-3" role="group" aria-label="Message variant"><Button variant={!variant ? "secondary" : "ghost"} aria-pressed={!variant} onClick={() => setVariant(false)}>Primary message</Button>{messageStep?.a !== "send_whatsapp" && <Button variant={variant ? "secondary" : "ghost"} aria-pressed={variant} onClick={() => setVariant(true)}>Variant B</Button>}</div>
        {messageStep && <MessageTemplates channel={messageStep.do === "inmail" ? "send_message" : messageStep.a} canEdit={editableMessages} body={note} variantB={alternateNote} onUse={(body, b) => { setNote(body.slice(0, messageLimit)); setAlternateNote((b ?? "").slice(0, messageLimit)); setVariant(false); }} />}
        <div className="flex flex-wrap gap-2 py-2">
          {[["First name", "first_name"], ["Last name", "last_name"], ["Position", "job_title"], ["City", "city"], ["Country", "country"]].map(([label, key]) => <Button key={key} variant="outline" size="sm" className="border-dashed text-primary" disabled={!editableMessages || draft.length + (key?.length ?? 0) + 4 > messageLimit} onClick={() => setDraft(current => current + `{{${key}}}`)}>{label}</Button>)}
        </div>
        <div className="overflow-hidden rounded-lg border border-primary">
          <Textarea autoFocus aria-label={invitation ? "Invitation note" : "Message text"} className="min-h-[180px] resize-none border-0 shadow-none focus-visible:ring-0" placeholder={messageStep?.a === "send_email" ? "Subject on first line, then email body" : messageStep?.a === "send_whatsapp" ? "template_name|en_US, then one parameter per line" : "Message"} maxLength={messageLimit} value={draft} readOnly={!editableMessages} onChange={event => setDraft(event.target.value)} />
          <div className="border-t px-4 py-3 text-right text-sm tabular-nums text-muted-foreground" aria-live="polite">{messageLimit - draft.length} characters remaining</div>
        </div>
        <DialogFooter className="border-t pt-5">
          <Button variant="outline" onClick={() => setNoteIndex(null)}>Cancel</Button>
          <Button disabled={!editableMessages || !note.trim()} onClick={() => { if (noteIndex === null) return; setSteps(steps.map((s, i) => i === noteIndex ? { ...s, m: note, b: alternateNote } : s)); setNoteIndex(null); }}>{invitation ? "Save note" : "Save message"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>;
}
const TEMPLATE_CHANNELS = ["send_invitation", "send_message", "send_email", "send_whatsapp"] as const;
type TemplateChannel = typeof TEMPLATE_CHANNELS[number];
function MessageTemplates({ channel, canEdit, body, variantB, onUse }: { channel: SequenceAction; canEdit: boolean; body: string; variantB: string; onUse: (body: string, variantB: string | null) => void }) {
  const qc = useQueryClient();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const supported = (TEMPLATE_CHANNELS as readonly string[]).includes(channel);
  const { data: templates = [] } = useQuery({ queryKey: ["outreach_message_templates", channel], enabled: supported, queryFn: async () => { const { data, error } = await supabase.from("outreach_message_templates").select("id,name,body,variant_b").eq("channel", channel).order("created_at", { ascending: false }).limit(200); if (error) throw error; return data ?? []; } });
  if (!supported) return null;
  const save = async () => {
    if (!name.trim() || !body.trim()) return;
    setBusy(true);
    const { data: auth } = await supabase.auth.getUser();
    const { error } = await supabase.from("outreach_message_templates").insert({ name: name.trim(), body, variant_b: variantB.trim() ? variantB : null, channel: channel as TemplateChannel, owner_id: auth.user?.id ?? "" });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Message saved as a template"); setNaming(false); setName("");
    void qc.invalidateQueries({ queryKey: ["outreach_message_templates", channel] });
  };
  const remove = async (id: string) => { const { error } = await supabase.from("outreach_message_templates").delete().eq("id", id); if (error) toast.error(error.message); else { toast.success("Template deleted"); void qc.invalidateQueries({ queryKey: ["outreach_message_templates", channel] }); } };
  return <div className="flex flex-wrap items-center gap-2 pt-2">
    <DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" size="sm" disabled={!canEdit}>Use saved template{templates.length ? ` (${templates.length})` : ""}</Button></DropdownMenuTrigger>
      <DropdownMenuContent className="z-[70] w-72 max-h-72 overflow-y-auto" align="start">
        {templates.length === 0 && <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">No saved templates for this step yet.</DropdownMenuLabel>}
        {templates.map(t => <DropdownMenuItem key={t.id} className="flex items-start justify-between gap-2" onSelect={() => onUse(t.body, t.variant_b)}>
          <span className="min-w-0"><span className="block truncate font-medium">{t.name}</span><span className="block truncate text-xs text-muted-foreground">{t.body}</span></span>
          <span role="button" tabIndex={0} aria-label={`Delete template ${t.name}`} className="shrink-0 rounded p-1 hover:text-destructive" onClick={e => { e.preventDefault(); e.stopPropagation(); void remove(t.id); }}><Trash2 className="size-3.5" /></span>
        </DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
    {naming ? <div className="flex flex-1 items-center gap-2"><Input autoFocus aria-label="Template name" className="h-8 min-w-[140px] flex-1" placeholder="Template name" maxLength={120} value={name} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === "Enter") void save(); }} /><Button size="sm" disabled={busy || !name.trim() || !body.trim()} onClick={() => void save()}>Save</Button><Button size="sm" variant="ghost" onClick={() => setNaming(false)}>Cancel</Button></div>
      : <Button variant="ghost" size="sm" disabled={!canEdit || !body.trim()} onClick={() => setNaming(true)}><BookmarkPlus className="size-4" />Save as template</Button>}
  </div>;
}
