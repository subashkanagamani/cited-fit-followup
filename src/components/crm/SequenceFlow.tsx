import { useEffect, useMemo, useState } from "react";
import { ReactFlow, ReactFlowProvider, Background, Handle, Position, applyNodeChanges, useReactFlow, type Node, type Edge, type NodeProps, type NodeChange } from "@xyflow/react";
import dagre from "@dagrejs/dagre";
import { Clock, Flag, GitBranch, GripVertical, Maximize2, Plus, Trash2, ZoomIn, ZoomOut, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectTrigger, SelectContent, SelectValue, SelectItem } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { insertSequenceStep, nextTarget, reachableSequenceSteps, removeSequenceStep, type SequenceAction, type SequenceStep } from "@/lib/sequence-graph";

const labels: Record<SequenceAction, string> = { view_profile: "View profile", send_invitation: "Connection request with note", send_invitation_plain: "Connection request", send_message: "LinkedIn message", withdraw_invitation: "Withdraw request", send_email: "Email", send_whatsapp: "WhatsApp template" };
const conditions = { always: "Always run", connected: "Is connected?", not_connected: "Is not connected?", no_reply: "No reply received?", replied: "Has replied?" };
type FlowData = { title: string; subtitle?: string; kind: "action" | "condition" | "end" | "start"; index?: number; warning?: boolean };
type FlowNode = Node<FlowData>;

function TreeNode({ data, selected }: NodeProps<FlowNode>) {
  return <div className={cn("sequence-node w-[260px] rounded-lg border bg-card px-4 py-3 shadow-soft", selected && "ring-2 ring-primary", data.warning && "border-warning", data.kind === "condition" && "border-primary/50 bg-accent")}>
    {data.kind !== "start" && <Handle type="target" position={Position.Top} isConnectable={false} />}
    <div className="flex items-center gap-2 text-sm font-medium">
      {data.kind === "condition" ? <GitBranch className="size-4 shrink-0 text-primary" /> : data.kind === "end" ? <Flag className="size-4 shrink-0 text-muted-foreground" /> : data.kind === "start" ? <Plus className="size-4 shrink-0 text-primary" /> : <span className="text-xs text-primary">{(data.index ?? 0) + 1}.</span>}
      <span className="min-w-0 flex-1 break-words">{data.title}</span>{data.kind !== "end" && <GripVertical className="size-4 shrink-0 text-muted-foreground" />}
    </div>
    {data.subtitle && <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">{data.subtitle}</p>}
    {data.kind === "condition" ? <><Handle id="yes" type="source" position={Position.Bottom} className="sequence-yes-handle" isConnectable={false} /><Handle id="no" type="source" position={Position.Bottom} className="sequence-no-handle" isConnectable={false} /></> : data.kind !== "end" && <Handle type="source" position={Position.Bottom} isConnectable={false} />}
  </div>;
}
const nodeTypes = { sequence: TreeNode };

function buildTree(steps: SequenceStep[]) {
  const nodes: FlowNode[] = [{ id: "start", type: "sequence", position: { x: 0, y: 0 }, data: { title: "Start sequence", kind: "start" } }];
  const edges: Edge[] = [];
  const reachable = reachableSequenceSteps(steps);
  const entry = (target: number) => { const step = steps[target - 1]; return step?.condition && step.condition !== "always" ? `condition-${target - 1}` : `step-${target - 1}`; };
  const edge = (source: string, target: string, branch?: "yes" | "no", label?: string) => edges.push({ id: `${source}-${branch ?? "next"}-${target}`, source, target, ...(branch ? { sourceHandle: branch } : {}), type: "smoothstep", ...(label ? { label } : {}), className: branch ? `sequence-edge-${branch}` : "sequence-edge-next" });
  const destination = (source: string, target: number, branch?: "yes" | "no", label?: string) => {
    if (target <= steps.length) edge(source, entry(target), branch, label);
    else { const id = `end-${source}-${branch ?? "next"}`; nodes.push({ id, type: "sequence", position: { x: 0, y: 0 }, data: { title: "End sequence", kind: "end" } }); edge(source, id, branch, label); }
  };
  steps.forEach((step, i) => {
    nodes.push({ id: `step-${i}`, type: "sequence", position: { x: 0, y: 0 }, data: { index: i, kind: "action", title: labels[step.a], warning: !reachable.has(i), subtitle: `${step.d} ${step.d === 1 ? "day" : "days"} delay${step.m ? ` · ${step.m}` : ""}` } });
    const conditional = step.condition && step.condition !== "always";
    if (conditional) {
      nodes.push({ id: `condition-${i}`, type: "sequence", position: { x: 0, y: 0 }, data: { index: i, title: conditions[step.condition ?? "always"], kind: "condition", subtitle: `Check after ${step.d} ${step.d === 1 ? "day" : "days"}` } });
      edge(`condition-${i}`, `step-${i}`, "yes", "Yes");
      destination(`condition-${i}`, nextTarget(steps, i, "no"), "no", "No");
    }
    destination(`step-${i}`, nextTarget(steps, i, "yes"));
  });
  if (steps.length) edge("start", entry(1)); else destination("start", 1);
  const graph = new dagre.graphlib.Graph().setGraph({ rankdir: "TB", nodesep: 85, ranksep: 75, marginx: 30, marginy: 30 }).setDefaultEdgeLabel(() => ({}));
  nodes.forEach(node => graph.setNode(node.id, { width: 260, height: node.data.kind === "end" ? 60 : 110 }));
  edges.forEach(e => graph.setEdge(e.source, e.target));
  dagre.layout(graph);
  return { nodes: nodes.map(node => { const p = graph.node(node.id); return { ...node, position: node.data.kind === "action" && node.data.index !== undefined ? steps[node.data.index]?.position ?? { x: p.x - 130, y: p.y - 55 } : { x: p.x - 130, y: p.y - 55 } }; }), edges };
}

export function SequenceFlow(props: { steps: SequenceStep[]; setSteps: (steps: SequenceStep[]) => void; readOnly: boolean }) {
  return <ReactFlowProvider><SequenceFlowInner {...props} /></ReactFlowProvider>;
}

function SequenceFlowInner({ steps, setSteps, readOnly }: { steps: SequenceStep[]; setSteps: (steps: SequenceStep[]) => void; readOnly: boolean }) {
  const flow = useReactFlow();
  const topology = steps.map(s => `${s.a}:${s.condition}:${s.yes}:${s.no}`).join("|");
  const graph = useMemo(() => buildTree(steps), [steps]);
  const [nodes, setNodes] = useState<FlowNode[]>(graph.nodes);
  const [selected, setSelected] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1);
  const [variant, setVariant] = useState(false);
  useEffect(() => { setNodes(graph.nodes); }, [graph]);
  useEffect(() => { const timer = setTimeout(() => void flow.fitView({ padding: 0.2, maxZoom: 1, duration: 250 }), 60); return () => clearTimeout(timer); }, [topology, flow]);
  const step = selected === null ? undefined : steps[selected];
  const update = (patch: Partial<SequenceStep>) => { if (selected === null) return; setSteps(steps.map((s, i) => i === selected ? { ...s, ...patch } : s)); };
  const add = (action: SequenceAction, branch: "yes" | "no", source: number | null) => { setSteps(insertSequenceStep(steps, source, branch, action)); setSelected(source === null ? steps.length : source + 1); };
  const unreachable = steps.length - reachableSequenceSteps(steps).size;
  const addMenu = (branch: "yes" | "no", source: number | null, label: string) => <Select value="" onValueChange={v => add(v as SequenceAction, branch, source)} disabled={readOnly}><SelectTrigger className="h-9 text-xs" aria-label={label}><Plus className="size-3.5" /><SelectValue placeholder={label} /></SelectTrigger><SelectContent>{Object.entries(labels).map(([key, value]) => <SelectItem key={key} value={key}>{value}</SelectItem>)}</SelectContent></Select>;
  return <div className="space-y-2">
    {unreachable > 0 && <p role="status" className="text-xs text-warning">{unreachable} unreachable {unreachable === 1 ? "step" : "steps"}. Connect or remove the highlighted steps before saving.</p>}
    <div className="sequence-canvas relative h-[min(65vh,640px)] min-h-[340px] overflow-hidden rounded-lg border bg-muted/40">
      <ReactFlow nodes={nodes} edges={graph.edges} nodeTypes={nodeTypes} onNodesChange={(changes: NodeChange<FlowNode>[]) => setNodes(current => applyNodeChanges(changes, current))} onNodeClick={(_, node) => { setSelected(node.data.index ?? null); setVariant(false); }} onNodeDragStop={(_, node) => { const index = node.data.index; if (node.data.kind !== "action" || index === undefined) return; setSteps(steps.map((s, i) => i === index ? { ...s, position: node.position } : s)); }} onMove={(_, viewport) => setZoom(viewport.zoom)} nodesConnectable={false} edgesReconnectable={false} deleteKeyCode={null} minZoom={0.25} maxZoom={2} fitView fitViewOptions={{ padding: 0.2, maxZoom: 1 }} proOptions={{ hideAttribution: true }}>
        <Background gap={20} size={1} />
      </ReactFlow>
      <div className="absolute left-3 top-3 z-10 w-52 rounded-md bg-card p-1 shadow-soft">{addMenu("yes", null, "Add a step")}</div>
      <div className="absolute bottom-3 left-3 z-10 flex items-center gap-1 rounded-md border bg-card p-1 shadow-soft">
        <Button variant="ghost" size="icon" className="size-8" aria-label="Zoom out" title="Zoom out" onClick={() => flow.zoomOut({ duration: 150 })}><ZoomOut /></Button>
        <span className="w-12 text-center text-xs tabular-nums">{Math.round(zoom * 100)}%</span>
        <Button variant="ghost" size="icon" className="size-8" aria-label="Zoom in" title="Zoom in" onClick={() => flow.zoomIn({ duration: 150 })}><ZoomIn /></Button>
        <Button variant="ghost" size="icon" className="size-8" aria-label="Fit sequence" title="Fit sequence" onClick={() => flow.fitView({ padding: 0.2, maxZoom: 1, duration: 250 })}><Maximize2 /></Button>
      </div>
    </div>
    {step && selected !== null && <section className="border-t pt-4" aria-label="Step editor">
      <div className="mb-3 flex items-center gap-2"><h3 className="flex-1 text-sm font-semibold">Step {selected + 1} · {labels[step.a]}</h3><Button variant="ghost" size="icon" aria-label="Close step editor" onClick={() => setSelected(null)}><X /></Button></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-3">
          <Select value={step.a} disabled={readOnly} onValueChange={v => update({ a: v as SequenceAction })}><SelectTrigger aria-label="Step action"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(labels).map(([key, value]) => <SelectItem key={key} value={key}>{value}</SelectItem>)}</SelectContent></Select>
          <label className="flex items-center gap-2 text-xs"><Clock className="size-4" />Delay (days)<Input className="ml-auto w-24" type="number" min={0} max={60} aria-label="Delay in days" value={step.d} onChange={e => update({ d: Math.max(0, Math.min(60, Number(e.target.value) || 0)) })} /></label>
          <Select value={step.condition ?? "always"} onValueChange={v => update({ condition: v as SequenceStep["condition"] })}><SelectTrigger aria-label="Step condition"><GitBranch className="size-4" /><SelectValue /></SelectTrigger><SelectContent>{Object.entries(conditions).map(([key, value]) => <SelectItem key={key} value={key}>{value}</SelectItem>)}</SelectContent></Select>
          <div className="grid grid-cols-2 gap-3">{(["yes", "no"] as const).filter(branch => branch === "yes" || step.condition && step.condition !== "always").map(branch => <div key={branch} className="space-y-2"><label className={cn("text-xs font-medium", branch === "yes" ? "text-success" : "text-destructive")}>{step.condition && step.condition !== "always" ? branch === "yes" ? "Yes · after action" : "No · skip action" : "Next step"}</label><Select value={String(nextTarget(steps, selected, branch))} disabled={readOnly} onValueChange={v => update({ [branch]: Number(v) })}><SelectTrigger className="text-xs" aria-label={`${branch} destination`}><SelectValue /></SelectTrigger><SelectContent>{Array.from({ length: steps.length - selected }, (_, n) => selected + 2 + n).map(target => <SelectItem key={target} value={String(target)}>{target > steps.length ? "End sequence" : `${target}. ${labels[steps[target - 1]?.a ?? "view_profile"]}`}</SelectItem>)}</SelectContent></Select>{addMenu(branch, selected, `Add to ${step.condition && step.condition !== "always" ? branch === "yes" ? "Yes" : "No" : "path"}`)}</div>)}</div>
        </div>
        <div className="space-y-3">
          {["send_message", "send_invitation", "send_email", "send_whatsapp"].includes(step.a) && <><label className="block text-xs font-medium">{step.a === "send_whatsapp" ? "Approved template and parameters" : "Message"}<Textarea aria-label="Step message" className="mt-2" rows={4} maxLength={step.a === "send_invitation" ? 300 : 2000} value={step.m} onChange={e => update({ m: e.target.value })} placeholder={step.a === "send_email" ? "Subject on first line, then email body" : step.a === "send_whatsapp" ? "template_name|en_US, then one parameter per line" : "Hi {{first_name}}, "} /></label><div className="flex flex-wrap gap-1">{["first_name", "last_name", "job_title", "city"].map(key => <Button key={key} variant="ghost" size="sm" className="h-6 px-1 text-[10px]" onClick={() => update({ m: step.m + `{{${key}}}` })}>{`{{${key}}}`}</Button>)}</div><Button variant="ghost" size="sm" onClick={() => setVariant(!variant)}>Variant B {variant ? "−" : "+"}</Button>{(variant || step.b) && <Textarea aria-label="Variant B" rows={3} maxLength={step.a === "send_invitation" ? 300 : 2000} value={step.b ?? ""} onChange={e => update({ b: e.target.value })} />}</>}
          {!readOnly && <Button variant="ghost" size="sm" className="text-destructive" onClick={() => { setSteps(removeSequenceStep(steps, selected)); setSelected(null); }}><Trash2 className="size-4" />Remove step</Button>}
        </div>
      </div>
    </section>}
  </div>;
}