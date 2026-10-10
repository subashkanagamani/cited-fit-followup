import { useEffect, useMemo, useState } from "react";
import { ReactFlow, ReactFlowProvider, Background, Handle, Position, applyNodeChanges, useReactFlow, type Node, type Edge, type NodeProps, type NodeChange } from "@xyflow/react";
import dagre from "@dagrejs/dagre";
import { Ban, Clock, Eye, GitBranch, Linkedin, Mail, Maximize2, MessageCircle, MessageSquare, MinusCircle, Plus, Trash2, UserPlus, ZoomIn, ZoomOut, X, FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectTrigger, SelectContent, SelectValue, SelectItem } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { insertSequenceStep, nextTarget, reachableSequenceSteps, removeSequenceStep, type SequenceAction, type SequenceStep } from "@/lib/sequence-graph";

const labels: Record<SequenceAction, string> = { view_profile: "View profile", send_invitation: "Connection request with note", send_invitation_plain: "Connection request", send_message: "LinkedIn message", withdraw_invitation: "Withdraw request", send_email: "Email", send_whatsapp: "WhatsApp template" };
const icons: Record<SequenceAction, typeof Eye> = { view_profile: Eye, send_invitation: Linkedin, send_invitation_plain: UserPlus, send_message: MessageCircle, withdraw_invitation: Ban, send_email: Mail, send_whatsapp: MessageSquare };
const branchLabels: Record<string, { yes: string; no: string }> = { connected: { yes: "Accepted", no: "Still not accepted" }, not_connected: { yes: "Still not accepted", no: "Accepted" }, no_reply: { yes: "No reply", no: "Replied" }, replied: { yes: "Replied", no: "No reply" } };
const delayLabel = (d?: number) => d === undefined ? null : d === 0 ? "No delay" : `${d} ${d === 1 ? "day" : "days"}`;
const conditions = { always: "Always run", connected: "Connection accepted?", not_connected: "Connection not accepted?", no_reply: "No reply received?", replied: "Reply received?" };
type FlowData = { title: string; subtitle?: string; kind: "action" | "condition" | "end" | "start" | "add"; index?: number; warning?: boolean; source?: number | null; branch?: "yes" | "no"; add?: (value: string, source: number | null, branch: "yes" | "no") => void; readOnly?: boolean; action?: SequenceAction; delay?: number; branchText?: string; ab?: boolean };
type FlowNode = Node<FlowData>;

function AddNodeMenu({ data }: { data: FlowData }) {
  return <DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" size="icon" className="nodrag nopan size-10 rounded-full border-primary text-primary shadow-soft" disabled={data.readOnly} aria-label={data.title} title={data.title}><Plus className="size-5" /></Button></DropdownMenuTrigger><DropdownMenuContent className="max-h-80 overflow-y-auto" align="center"><DropdownMenuLabel>Actions</DropdownMenuLabel>{Object.entries(labels).map(([value, label]) => <DropdownMenuItem key={value} onSelect={() => data.add?.(value, data.source ?? null, data.branch ?? "yes")}>{label}</DropdownMenuItem>)}<DropdownMenuSeparator /><DropdownMenuLabel>Conditions</DropdownMenuLabel>{Object.entries(conditions).filter(([key]) => key !== "always").map(([value,label]) => <DropdownMenuItem key={value} onSelect={() => data.add?.(`condition:${value}`, data.source ?? null, data.branch ?? "yes")}><GitBranch className="size-4" />{label}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu>;
}

function TreeNode({ data, selected }: NodeProps<FlowNode>) {
  if (data.kind === "add") return <div className="flex w-[260px] flex-col items-center gap-1.5" onClick={event => event.stopPropagation()}><Handle type="target" position={Position.Top} isConnectable={false} />
    {data.branchText && <span className={cn("text-xs font-medium", data.branch === "no" ? "text-destructive" : "text-success")}>{data.branchText}</span>}
    {delayLabel(data.delay) && <span className="flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-medium text-primary"><Clock className="size-3" />{delayLabel(data.delay)}</span>}
    <AddNodeMenu data={data} /><Handle type="source" position={Position.Bottom} isConnectable={false} /></div>;
  const Icon = data.kind === "action" && data.action ? icons[data.action] : data.kind === "condition" ? GitBranch : data.kind === "end" ? MinusCircle : Plus;
  return <div className={cn("sequence-node relative w-[260px] rounded-lg border bg-card px-3 py-2.5 shadow-soft", selected && "ring-2 ring-primary", data.warning && "border-warning", data.kind === "condition" && "border-dashed border-primary/50")}>
    {data.kind !== "start" && <Handle type="target" position={Position.Top} isConnectable={false} />}
    <div className="flex items-center gap-3 text-sm font-medium">
      <span className={cn("grid size-7 shrink-0 place-items-center rounded-full", data.kind === "end" ? "bg-muted-foreground text-background" : data.kind === "action" && data.action !== "view_profile" && data.action !== "withdraw_invitation" ? "bg-primary text-primary-foreground" : "border text-foreground")}><Icon className="size-3.5" /></span>
      <span className="min-w-0 flex-1 break-words">{data.title}</span>
    </div>
    {data.subtitle && <p className="mt-1.5 line-clamp-1 pl-10 text-xs text-muted-foreground">{data.subtitle}</p>}
    {data.ab && <span className="absolute -bottom-3 right-2 flex items-center gap-1 rounded border bg-card px-1.5 py-0.5 text-[10px] text-muted-foreground"><FlaskConical className="size-3" />A/B test</span>}
    {data.kind === "condition" ? <><Handle id="yes" type="source" position={Position.Bottom} className="sequence-yes-handle" isConnectable={false} /><Handle id="no" type="source" position={Position.Bottom} className="sequence-no-handle" isConnectable={false} /></> : data.kind !== "end" && <Handle type="source" position={Position.Bottom} isConnectable={false} />}
  </div>;
}
const nodeTypes = { sequence: TreeNode };

function buildTree(steps: SequenceStep[], add: NonNullable<FlowData["add"]>, readOnly: boolean) {
  const nodes: FlowNode[] = [{ id: "start", type: "sequence", position: { x: 0, y: 0 }, data: { title: "Start sequence", kind: "start" } }];
  const edges: Edge[] = [];
  const reachable = reachableSequenceSteps(steps);
  const entry = (target: number) => { const step = steps[target - 1]; return step?.condition && step.condition !== "always" ? `condition-${target - 1}` : `step-${target - 1}`; };
  const edge = (source: string, target: string, branch?: "yes" | "no", label?: string) => edges.push({ id: `${source}-${branch ?? "next"}-${target}`, source, target, ...(branch ? { sourceHandle: branch } : {}), type: "smoothstep", ...(label ? { label } : {}), className: branch ? `sequence-edge-${branch}` : "sequence-edge-next" });
  const destination = (source: string, target: number, branch?: "yes" | "no", index: number | null = null) => {
    const id = `add-${source}-${branch ?? "next"}`;
    const cond = index === null ? undefined : steps[index]?.condition;
    const branchText = branch && cond ? branchLabels[cond]?.[branch] : undefined;
    const targetStep = steps[target - 1];
    const delay = targetStep && !targetStep.conditionOnly && !(targetStep.condition && targetStep.condition !== "always") ? targetStep.d : undefined;
    nodes.push({ id, type: "sequence", draggable: false, position: { x: 0, y: 0 }, data: { ...(branchText ? { branchText } : {}), ...(delay !== undefined ? { delay } : {}), title: branch ? `Add ${branch === "yes" ? "Yes" : "No"} step after ${index === null ? "start" : index + 1}` : `Add step after ${index === null ? "start" : index + 1}`, kind: "add", source: index, ...(branch ? { branch } : {}), add, readOnly } });
    edge(source, id, branch);
    if (target <= steps.length) edge(id, entry(target));
    else { const end = `end-${source}-${branch ?? "next"}`; nodes.push({ id: end, type: "sequence", position: { x: 0, y: 0 }, data: { title: "End of sequence", kind: "end" } }); edge(id, end); }
  };
  steps.forEach((step, i) => {
    const conditional = step.condition && step.condition !== "always";
    if (!step.conditionOnly) nodes.push({ id: `step-${i}`, type: "sequence", position: { x: 0, y: 0 }, data: { index: i, kind: "action", action: step.a, title: labels[step.a], warning: !reachable.has(i), ab: !!step.b, ...(step.m ? { subtitle: step.m } : {}) } });
    if (conditional) {
      nodes.push({ id: `condition-${i}`, type: "sequence", position: { x: 0, y: 0 }, data: { index: i, title: `If ${(conditions[step.condition ?? "always"]).replace("?", "").toLowerCase()}`, kind: "condition", subtitle: step.d ? `Wait up to ${step.d} ${step.d === 1 ? "day" : "days"}` : "Check right away" } });
      if (step.conditionOnly) destination(`condition-${i}`, nextTarget(steps, i, "yes"), "yes", i);
      else edge(`condition-${i}`, `step-${i}`, "yes", branchLabels[step.condition ?? ""]?.yes ?? "Yes");
      destination(`condition-${i}`, nextTarget(steps, i, "no"), "no", i);
    }
    if (!step.conditionOnly) destination(`step-${i}`, nextTarget(steps, i, "yes"), undefined, i);
  });
  if (steps.length) edge("start", entry(1)); else destination("start", 1);
  const graph = new dagre.graphlib.Graph().setGraph({ rankdir: "TB", nodesep: 80, ranksep: 28, marginx: 30, marginy: 30 }).setDefaultEdgeLabel(() => ({}));
  nodes.forEach(node => graph.setNode(node.id, { width: 260, height: node.data.kind === "add" ? 95 : node.data.kind === "end" ? 50 : 70 }));
  edges.forEach(e => graph.setEdge(e.source, e.target));
  dagre.layout(graph);
  return { nodes: nodes.map(node => { const p = graph.node(node.id); return { ...node, position: node.data.kind === "action" && node.data.index !== undefined ? steps[node.data.index]?.position ?? { x: p.x - 130, y: p.y - (node.data.kind === "add" ? 32 : 45) } : { x: p.x - 130, y: p.y - (node.data.kind === "add" ? 32 : 45) } }; }), edges };
}

export function SequenceFlow(props: { steps: SequenceStep[]; setSteps: (steps: SequenceStep[]) => void; readOnly: boolean }) {
  return <ReactFlowProvider><SequenceFlowInner {...props} /></ReactFlowProvider>;
}

function SequenceFlowInner({ steps, setSteps, readOnly }: { steps: SequenceStep[]; setSteps: (steps: SequenceStep[]) => void; readOnly: boolean }) {
  const flow = useReactFlow();
  const topology = steps.map(s => `${s.a}:${s.condition}:${s.conditionOnly}:${s.yes}:${s.no}`).join("|");
  const addChoice: NonNullable<FlowData["add"]> = (value, source, branch) => {
    const isCondition = value.startsWith("condition:");
    const next = insertSequenceStep(steps, source, branch, isCondition ? "view_profile" : value as SequenceAction);
    const index = source === null ? steps.length : source + 1;
    if (isCondition) { const inserted = next[index]; if (inserted) next[index] = { ...inserted, conditionOnly: true, condition: value.slice(10) as SequenceStep["condition"], no: inserted.yes }; }
    setSteps(next); setSelected(isCondition ? null : index);
  };
  const graph = useMemo(() => buildTree(steps, addChoice, readOnly), [steps, readOnly]);
  const [nodes, setNodes] = useState<FlowNode[]>(graph.nodes);
  const [selected, setSelected] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1);
  const [variant, setVariant] = useState(false);
  useEffect(() => { setNodes(graph.nodes); }, [graph]);
  useEffect(() => { const timer = setTimeout(() => void flow.fitView({ padding: 0.2, maxZoom: 1, duration: 250 }), 60); return () => clearTimeout(timer); }, [topology, flow]);
  const step = selected === null ? undefined : steps[selected];
  const update = (patch: Partial<SequenceStep>) => { if (selected === null) return; setSteps(steps.map((s, i) => i === selected ? { ...s, ...patch } : s)); };
  const unreachable = steps.length - reachableSequenceSteps(steps).size;
  return <div className="space-y-2">
    {unreachable > 0 && <p role="status" className="text-xs text-warning">{unreachable} unreachable {unreachable === 1 ? "step" : "steps"}. Connect or remove the highlighted steps before saving.</p>}
    <div className="sequence-canvas relative h-[min(65vh,640px)] min-h-[340px] overflow-hidden rounded-lg border bg-muted/40">
      <ReactFlow nodes={nodes} edges={graph.edges} nodeTypes={nodeTypes} onNodesChange={(changes: NodeChange<FlowNode>[]) => setNodes(current => applyNodeChanges(changes, current))} onNodeClick={(_, node) => { setSelected(node.data.index ?? null); setVariant(false); }} onNodeDragStop={(_, node) => { const index = node.data.index; if (node.data.kind !== "action" || index === undefined) return; setSteps(steps.map((s, i) => i === index ? { ...s, position: node.position } : s)); }} onMove={(_, viewport) => setZoom(viewport.zoom)} nodesConnectable={false} edgesReconnectable={false} deleteKeyCode={null} minZoom={0.25} maxZoom={2} fitView fitViewOptions={{ padding: 0.2, maxZoom: 1 }} proOptions={{ hideAttribution: true }}>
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
      <div className="mb-3 flex items-center gap-2"><h3 className="flex-1 text-sm font-semibold">Step {selected + 1} · {step.conditionOnly ? conditions[step.condition ?? "always"] : labels[step.a]}</h3><Button variant="ghost" size="icon" aria-label="Close step editor" onClick={() => setSelected(null)}><X /></Button></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-3">
          {!step.conditionOnly && <Select value={step.a} disabled={readOnly} onValueChange={v => update({ a: v as SequenceAction })}><SelectTrigger aria-label="Step action"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(labels).map(([key, value]) => <SelectItem key={key} value={key}>{value}</SelectItem>)}</SelectContent></Select>}
          <label className="flex items-center gap-2 text-xs"><Clock className="size-4" />Delay (days)<Input className="ml-auto w-24" type="number" min={0} max={60} aria-label="Delay in days" value={step.d} onChange={e => update({ d: Math.max(0, Math.min(60, Number(e.target.value) || 0)) })} /></label>
          <Select value={step.condition ?? "always"} onValueChange={v => update({ condition: v as SequenceStep["condition"] })}><SelectTrigger aria-label="Step condition"><GitBranch className="size-4" /><SelectValue /></SelectTrigger><SelectContent>{Object.entries(conditions).filter(([key]) => !step.conditionOnly || key !== "always").map(([key, value]) => <SelectItem key={key} value={key}>{value}</SelectItem>)}</SelectContent></Select>

        </div>
        <div className="space-y-3">
          {["send_message", "send_invitation", "send_email", "send_whatsapp"].includes(step.a) && <><label className="block text-xs font-medium">{step.a === "send_whatsapp" ? "Approved template and parameters" : "Message"}<Textarea aria-label="Step message" className="mt-2" rows={4} maxLength={step.a === "send_invitation" ? 300 : 2000} value={step.m} onChange={e => update({ m: e.target.value })} placeholder={step.a === "send_email" ? "Subject on first line, then email body" : step.a === "send_whatsapp" ? "template_name|en_US, then one parameter per line" : "Hi {{first_name}}, "} /></label><div className="flex flex-wrap gap-1">{["first_name", "last_name", "job_title", "city"].map(key => <Button key={key} variant="ghost" size="sm" className="h-6 px-1 text-[10px]" onClick={() => update({ m: step.m + `{{${key}}}` })}>{`{{${key}}}`}</Button>)}</div><Button variant="ghost" size="sm" onClick={() => setVariant(!variant)}>Variant B {variant ? "−" : "+"}</Button>{(variant || step.b) && <Textarea aria-label="Variant B" rows={3} maxLength={step.a === "send_invitation" ? 300 : 2000} value={step.b ?? ""} onChange={e => update({ b: e.target.value })} />}</>}
          {!readOnly && <Button variant="ghost" size="sm" className="text-destructive" onClick={() => { setSteps(removeSequenceStep(steps, selected)); setSelected(null); }}><Trash2 className="size-4" />Remove step</Button>}
        </div>
      </div>
    </section>}
  </div>;
}