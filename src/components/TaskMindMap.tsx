import { useCallback, useEffect, useMemo } from 'react'
import {
  ReactFlow,
  Background,
  Controls,
  useNodesState,
  useEdgesState,
  addEdge,
  type Node,
  type Edge,
  type Connection,
  Handle,
  Position,
  NodeProps,
  BaseEdge,
  EdgeProps,
  getStraightPath,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import type { Task, Inspection, InspectionType } from '../types'

// ── Node data types ───────────────────────────────────────────────
interface TaskNodeData extends Record<string, unknown> {
  label: string
  status: Task['status']
  onOpenItp?: () => void
}
interface ChecklistNodeData extends Record<string, unknown> {
  checklistId: string
  label: string
  completed: number
  total: number
  onOpen: (checklistId: string) => void
}
interface AddNodeData extends Record<string, unknown> {
  taskId: string
  onAdd: (taskId: string) => void
  label?: string
}
interface InspectionNodeData extends Record<string, unknown> {
  inspection: Inspection
  inspectorName: string
  onOpen: (inspectionId: string) => void
}

export const INSPECTION_COLOR: Record<InspectionType, string> = {
  'QICC': '#E2634B', 'NOWRI': '#0B0B0B', 'Joint Inspection': '#D97706', 'Quality Inspection': '#6B6B6B',
}

// Fixed node sizes keep the columns, rows and connectors lined up
const ROOT_W = 300, ROOT_H = 160
const CARD_W = 260, CARD_H = 104
const ADD_H = 52
const COLUMN_GAP = 112   // between the ITP and each branch
const ROW_GAP = 24

const centred = { boxSizing: 'border-box', display: 'flex', flexDirection: 'column', justifyContent: 'center' } as const

// ── Task root node ────────────────────────────────────────────────
function TaskNode({ data }: NodeProps) {
  const d = data as TaskNodeData
  const statusColor =
    d.status === 'completed' ? '#16A34A' :
    d.status === 'in-progress' ? '#E2634B' : '#B8B8B8'

  return (
    <div
      onClick={d.onOpenItp}
      title={d.onOpenItp ? 'Open the inspection and test plan' : undefined}
      className={d.onOpenItp ? 'transition-transform hover:scale-[1.02]' : undefined}
      style={{
        ...centred,
        alignItems: 'center',
        gap: 10,
        width: ROOT_W,
        height: ROOT_H,
        background: '#0B0B0B',
        border: `3px solid ${statusColor}`,
        borderRadius: 18,
        padding: '16px 24px',
        boxShadow: '0 12px 28px -10px rgba(0,0,0,0.45)',
        color: '#fff',
        textAlign: 'center',
        cursor: d.onOpenItp ? 'pointer' : 'default',
        userSelect: 'none',
      }}
    >
      <div style={{ fontSize: 10, opacity: 0.6, textTransform: 'uppercase', letterSpacing: 1.5 }}>Inspection &amp; Test Plan</div>
      <div style={{ fontWeight: 700, fontSize: 16, lineHeight: 1.3, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{d.label}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={{ background: statusColor + '33', color: statusColor, borderRadius: 20, padding: '2px 10px', fontSize: 11, fontWeight: 600 }}>{d.status}</span>
        {d.onOpenItp && <span style={{ fontSize: 11, fontWeight: 600, color: '#E2634B' }}>Open ITP ›</span>}
      </div>
      <Handle type="source" position={Position.Right} id="right"
        style={{ background: 'transparent', border: 'none', width: 1, height: 1 }} />
      <Handle type="source" position={Position.Left} id="left"
        style={{ background: 'transparent', border: 'none', width: 1, height: 1 }} />
    </div>
  )
}

// ── Checklist node ────────────────────────────────────────────────
function ChecklistNode({ data }: NodeProps) {
  const d = data as ChecklistNodeData
  const pct = d.total > 0 ? Math.round((d.completed / d.total) * 100) : 0
  const allDone = d.total > 0 && d.completed === d.total

  return (
    <div
      onClick={() => d.onOpen(d.checklistId)}
      style={{
        background: '#FFFFFF',
        border: `1.5px solid ${allDone ? '#16A34A' : '#E4E4E4'}`,
        borderRadius: 12,
        ...centred,
        padding: '12px 16px',
        width: CARD_W,
        height: CARD_H,
        boxShadow: '0 4px 16px -6px rgba(0,0,0,0.15)',
        color: '#262626',
        cursor: 'pointer',
        transition: 'border-color 0.2s, box-shadow 0.2s',
        userSelect: 'none',
      }}
      onMouseEnter={(e) => {
        const el = e.currentTarget as HTMLDivElement
        el.style.borderColor = '#E2634B'
        el.style.boxShadow = '0 4px 24px rgba(226,99,75,0.25)'
      }}
      onMouseLeave={(e) => {
        const el = e.currentTarget as HTMLDivElement
        el.style.borderColor = allDone ? '#16A34A' : '#E4E4E4'
        el.style.boxShadow = '0 4px 16px rgba(0,0,0,0.25)'
      }}
    >
      <Handle type="target" position={Position.Left}
        style={{ background: 'transparent', border: 'none', width: 1, height: 1 }} />

      <div style={{ fontWeight: 700, fontSize: 13, color: '#0B0B0B', marginBottom: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={d.label}>{d.label}</div>

      <div style={{ background: '#F1F1F1', borderRadius: 4, height: 4, marginBottom: 6 }}>
        <div style={{
          background: allDone ? '#16A34A' : '#E2634B',
          width: `${pct}%`,
          height: '100%',
          borderRadius: 4,
          transition: 'width 0.3s',
        }} />
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontSize: 10, color: '#8F8F8F' }}>{d.completed}/{d.total} complete</span>
        <span style={{ fontSize: 10, fontWeight: 600, color: '#E2634B' }}>Open ›</span>
      </div>
    </div>
  )
}

// ── Add checklist node ────────────────────────────────────────────
function AddChecklistNode({ data }: NodeProps) {
  const d = data as AddNodeData
  return (
    <div
      onClick={() => d.onAdd(d.taskId)}
      style={{
        background: 'transparent',
        border: '2px dashed #E4E4E4',
        borderRadius: 12,
        boxSizing: 'border-box',
        width: CARD_W,
        height: ADD_H,
        justifyContent: 'center',
        cursor: 'pointer',
        color: '#8F8F8F',
        fontSize: 13,
        fontWeight: 600,
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        transition: 'border-color 0.2s, color 0.2s',
        userSelect: 'none',
      }}
      onMouseEnter={(e) => {
        const el = e.currentTarget as HTMLDivElement
        el.style.borderColor = '#E2634B'
        el.style.color = '#E2634B'
      }}
      onMouseLeave={(e) => {
        const el = e.currentTarget as HTMLDivElement
        el.style.borderColor = '#E4E4E4'
        el.style.color = '#8F8F8F'
      }}
    >
      <Handle type="target" position={Position.Left}
        style={{ background: 'transparent', border: 'none', width: 1, height: 1 }} />
      <span style={{ fontSize: 18, lineHeight: 1 }}>+</span> Add Checklist
    </div>
  )
}

// ── Inspection node (left-hand branch) ───────────────────────────
function InspectionNode({ data }: NodeProps) {
  const d = data as InspectionNodeData
  const i = d.inspection
  const color = INSPECTION_COLOR[i.type]
  const open = i.issues.filter((x) => x.status !== 'closed').length
  const done = i.status === 'completed'

  return (
    <div
      onClick={() => d.onOpen(i.id)}
      style={{
        ...centred, background: '#FFFFFF', border: `1.5px solid ${done ? '#16A34A' : '#E4E4E4'}`, borderRadius: 12,
        padding: '10px 16px', width: CARD_W, height: CARD_H, boxShadow: '0 4px 16px -6px rgba(0,0,0,0.15)', color: '#262626',
        cursor: 'pointer', transition: 'border-color 0.2s, box-shadow 0.2s', userSelect: 'none',
      }}
      onMouseEnter={(e) => { const el = e.currentTarget as HTMLDivElement; el.style.borderColor = color; el.style.boxShadow = '0 4px 24px rgba(0,0,0,0.18)' }}
      onMouseLeave={(e) => { const el = e.currentTarget as HTMLDivElement; el.style.borderColor = done ? '#16A34A' : '#E4E4E4'; el.style.boxShadow = '0 4px 16px -6px rgba(0,0,0,0.15)' }}
    >
      <Handle type="target" position={Position.Right}
        style={{ background: 'transparent', border: 'none', width: 1, height: 1 }} />

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: 0.5, color: '#fff', background: color, borderRadius: 20, padding: '2px 9px' }}>{i.type}</span>
        {done && <span style={{ fontSize: 10, fontWeight: 700, color: '#16A34A' }}>✓ Completed</span>}
      </div>
      <div style={{ fontWeight: 700, fontSize: 13, color: '#0B0B0B', marginBottom: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{i.title}</div>
      <div style={{ fontSize: 10, color: '#8F8F8F', marginBottom: 6 }}>
        {new Date(i.date + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}{d.inspectorName ? ` · ${d.inspectorName}` : ''}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontSize: 10, fontWeight: 600, color: open > 0 ? '#E5484D' : '#8F8F8F' }}>
          {i.issues.length === 0 ? 'No issues' : `${open} open · ${i.issues.length} issue${i.issues.length === 1 ? '' : 's'}`}
        </span>
        <span style={{ fontSize: 10, fontWeight: 600, color }}>Open ›</span>
      </div>
    </div>
  )
}

function AddInspectionNode({ data }: NodeProps) {
  const d = data as AddNodeData
  return (
    <div
      onClick={() => d.onAdd(d.taskId)}
      style={{
        background: 'transparent', border: '2px dashed #E4E4E4', borderRadius: 12, boxSizing: 'border-box', width: CARD_W, height: ADD_H,
        cursor: 'pointer', color: '#8F8F8F', fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center',
        justifyContent: 'center', gap: 8, transition: 'border-color 0.2s, color 0.2s', userSelect: 'none',
      }}
      onMouseEnter={(e) => { const el = e.currentTarget as HTMLDivElement; el.style.borderColor = '#E2634B'; el.style.color = '#E2634B' }}
      onMouseLeave={(e) => { const el = e.currentTarget as HTMLDivElement; el.style.borderColor = '#E4E4E4'; el.style.color = '#8F8F8F' }}
    >
      <Handle type="target" position={Position.Right}
        style={{ background: 'transparent', border: 'none', width: 1, height: 1 }} />
      <span style={{ fontSize: 18, lineHeight: 1 }}>+</span> Add Inspection
    </div>
  )
}

// Column heading above each branch
function HeadingNode({ data }: NodeProps) {
  return (
    <div style={{ width: CARD_W, textAlign: 'center', fontSize: 11, fontWeight: 700, letterSpacing: 1.5, textTransform: 'uppercase', color: '#8F8F8F', userSelect: 'none' }}>
      {String(data.label)}
    </div>
  )
}

// ── Custom tree edge — orthogonal, shared trunk ───────────────────
// Draws: horizontal from source → down/up to target row → horizontal to target
interface TreeEdgeData extends Record<string, unknown> {
  trunkX: number   // X coordinate of the shared vertical spine
  dashed?: boolean
}

function TreeEdge({ sourceX, sourceY, targetX, targetY, data, markerEnd, style }: EdgeProps) {
  const d = data as TreeEdgeData
  const trunkX = d?.trunkX ?? (sourceX + targetX) / 2

  // Path: source → trunk (horizontal) → target Y (vertical) → target (horizontal)
  const path = `M${sourceX},${sourceY} H${trunkX} V${targetY} H${targetX}`

  return (
    <BaseEdge
      path={path}
      markerEnd={markerEnd}
      style={{
        ...style,
        strokeDasharray: d?.dashed ? '6 4' : undefined,
      }}
    />
  )
}

// Simple straight horizontal edge from root to trunk
function TrunkEdge({ sourceX, sourceY, targetX, targetY, style, markerEnd }: EdgeProps) {
  const [path] = getStraightPath({ sourceX, sourceY, targetX, targetY })
  return <BaseEdge path={path} style={style} markerEnd={markerEnd} />
}

const nodeTypes = {
  taskNode: TaskNode,
  checklistNode: ChecklistNode,
  addNode: AddChecklistNode,
  inspectionNode: InspectionNode,
  addInspectionNode: AddInspectionNode,
  heading: HeadingNode,
}

const edgeTypes = {
  treeEdge: TreeEdge,
  trunkEdge: TrunkEdge,
}

// ── Main component ────────────────────────────────────────────────
interface Props {
  task: Task
  onAddChecklist: (taskId: string) => void
  onOpenChecklist: (checklistId: string) => void
  onAddInspection: (taskId: string) => void
  onOpenInspection: (inspectionId: string) => void
  inspectorNames: Record<string, string>   // member email → name
  onOpenItp?: () => void
  canAddChecklist: boolean
  canAddInspection: boolean
}

export default function TaskMindMap({ task, onAddChecklist, onOpenChecklist, onAddInspection, onOpenInspection, inspectorNames, canAddChecklist, canAddInspection, onOpenItp }: Props) {
  const { initialNodes, initialEdges } = useMemo(() => {
    // The ITP is centred on (0, 0); each branch is a column centred on the same line
    const ROW = CARD_H + ROW_GAP
    const CHECKLIST_X = ROOT_W / 2 + COLUMN_GAP
    const INSPECTION_X = -CHECKLIST_X - CARD_W
    const TRUNK_X = ROOT_W / 2 + COLUMN_GAP / 2
    const TRUNK_LEFT_X = -TRUNK_X

    const checklists = task.checklists
    const inspections = task.inspections ?? []
    const rightRows = checklists.length + (canAddChecklist ? 1 : 0)
    const leftRows = inspections.length + (canAddInspection ? 1 : 0)
    // top of a row of the given height, in a column of `rows` rows
    const rowY = (idx: number, rows: number, height: number) => (idx - (rows - 1) / 2) * ROW - height / 2
    // both headings sit level, above the taller column
    const headingY = rowY(0, Math.max(leftRows, rightRows, 1), CARD_H) - 40

    const nodes: Node[] = [
      {
        id: 'root',
        type: 'taskNode',
        position: { x: -ROOT_W / 2, y: -ROOT_H / 2 },
        data: { label: task.name, status: task.status, onOpenItp } as TaskNodeData,
        draggable: true,
      },
    ]
    const heading = (id: string, x: number, label: string) =>
      nodes.push({ id, type: 'heading', position: { x, y: headingY }, data: { label }, draggable: false, selectable: false })
    if (leftRows) heading('heading-inspections', INSPECTION_X, 'Inspections')
    if (rightRows) heading('heading-checklists', CHECKLIST_X, 'Checklists')

    const edges: Edge[] = []

    checklists.forEach((cl, idx) => {
      const nodeId = `cl-${cl.id}`
      const completed = cl.items.filter((i) => i.completed).length
      nodes.push({
        id: nodeId,
        type: 'checklistNode',
        position: { x: CHECKLIST_X, y: rowY(idx, rightRows, CARD_H) },
        data: {
          checklistId: cl.id,
          label: cl.templateName,
          completed,
          total: cl.items.length,
          onOpen: onOpenChecklist,
        } as ChecklistNodeData,
        draggable: true,
      })

      edges.push({
        id: `e-${nodeId}`,
        source: 'root',
        target: nodeId,
        type: 'treeEdge',
        data: { trunkX: TRUNK_X } as TreeEdgeData,
        style: { stroke: '#B8B8B8', strokeWidth: 1.5 },
      })
    })

    // Add button — only visible to admins and managers
    if (canAddChecklist) {
      nodes.push({
        id: 'add-node',
        type: 'addNode',
        position: { x: CHECKLIST_X, y: rowY(checklists.length, rightRows, ADD_H) },
        data: { taskId: task.id, onAdd: onAddChecklist } as AddNodeData,
        draggable: false,
      })
      edges.push({
        id: 'e-add',
        source: 'root',
        target: 'add-node',
        type: 'treeEdge',
        data: { trunkX: TRUNK_X, dashed: true } as TreeEdgeData,
        style: { stroke: '#D4D4D4', strokeWidth: 1.5 },
      })
    }

    // Inspections branch (left)
    inspections.forEach((insp, idx) => {
      const nodeId = `insp-${insp.id}`
      nodes.push({
        id: nodeId,
        type: 'inspectionNode',
        position: { x: INSPECTION_X, y: rowY(idx, leftRows, CARD_H) },
        data: { inspection: insp, inspectorName: inspectorNames[insp.inspectedBy] ?? '', onOpen: onOpenInspection } as InspectionNodeData,
        draggable: true,
      })
      edges.push({
        id: `e-${nodeId}`, source: 'root', sourceHandle: 'left', target: nodeId, type: 'treeEdge',
        data: { trunkX: TRUNK_LEFT_X } as TreeEdgeData,
        style: { stroke: '#B8B8B8', strokeWidth: 1.5 },
      })
    })
    if (canAddInspection) {
      nodes.push({
        id: 'add-inspection-node', type: 'addInspectionNode',
        position: { x: INSPECTION_X, y: rowY(inspections.length, leftRows, ADD_H) },
        data: { taskId: task.id, onAdd: onAddInspection } as AddNodeData,
        draggable: false,
      })
      edges.push({
        id: 'e-add-inspection', source: 'root', sourceHandle: 'left', target: 'add-inspection-node', type: 'treeEdge',
        data: { trunkX: TRUNK_LEFT_X, dashed: true } as TreeEdgeData,
        style: { stroke: '#D4D4D4', strokeWidth: 1.5 },
      })
    }

    return { initialNodes: nodes, initialEdges: edges }
  }, [task, onOpenChecklist, onAddChecklist, onAddInspection, onOpenInspection, inspectorNames, canAddChecklist, canAddInspection, onOpenItp])

  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges)

  useEffect(() => {
    setNodes(initialNodes)
    setEdges(initialEdges)
  }, [initialNodes, initialEdges, setNodes, setEdges])

  const onConnect = useCallback(
    (params: Connection) => setEdges((eds) => addEdge(params, eds)),
    [setEdges]
  )

  return (
    <div style={{ width: '100%', height: '100%', background: '#FFFFFF' }}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        fitView
        fitViewOptions={{ padding: 0.12, maxZoom: 1 }}
        minZoom={0.3}
        maxZoom={2}
      >
        <Background color="#E4E4E4" gap={24} />
        <Controls position="bottom-right" style={{ marginBottom: 28 }} />
      </ReactFlow>
    </div>
  )
}
