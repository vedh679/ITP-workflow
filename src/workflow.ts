import type {
  Task, Workflow, WorkflowNode, WorkflowRun, WorkflowLogEntry, WorkflowLogOutcome,
  TaskChecklist, ChecklistTemplate, AppUser, FlowStep,
} from './types'

// ─────────────────────────────────────────────────────────────────
// Workflow engine — pure functions that move a task through a workflow.
// A task's progress lives in task.workflowRun.
// ─────────────────────────────────────────────────────────────────

export function requiresInitiation(n: WorkflowNode): boolean {
  return n.data.kind === 'approval' ? n.data.managerInitiates !== false : !!n.data.managerInitiates
}

export function isClientApproval(n: WorkflowNode): boolean {
  return n.data.kind === 'approval' && n.data.approverType === 'client'
}

export function isChecklistComplete(cl: TaskChecklist): boolean {
  return cl.items.length > 0 && cl.items.every((i) => i.completed) && (!cl.requiresSignature || !!cl.signature)
}

/** Label for the manager's "go to the next stage" button */
export function initiateLabel(n: WorkflowNode): string {
  return isClientApproval(n) ? 'Send to client for approval' : `Initiate: ${n.data.label || 'next step'}`
}

/** Who may act on the step currently in progress. canRun = has the "Run workflow" permission on the project */
export function canActOnStep(user: AppUser | null, task: Task, node: WorkflowNode, members: AppUser[], canRun: boolean): boolean {
  if (!user) return false
  if (node.data.kind === 'approval') {
    if (isClientApproval(node)) return canRun
    // the named approver; if they aren't on this project, whoever runs the workflow records the decision
    const named = members.find((m) => m.id === node.data.approverId)
    return named && named.role !== 'it' && named.projectIds.includes(task.projectId) ? named.id === user.id : canRun
  }
  if (node.data.assigneeId) return canRun || node.data.assigneeId === user.id
  return canRun || task.assignedTo === user.email   // procedure / task steps
}

/** The workflow a task is following: its own, or (older ITPs) one from the standard library */
export const workflowOf = (task: Task, library: Workflow[]) => task.workflow ?? library.find((w) => w.id === task.workflowId)

/** Turn the project manager's list of steps into a workflow. A rejected approval goes back one step. */
export function buildWorkflow(id: string, name: string, steps: FlowStep[], members: AppUser[]): Workflow {
  const now = new Date().toISOString()
  const nodes: WorkflowNode[] = [
    { id: 'start', position: { x: 250, y: 0 }, data: { kind: 'start', label: 'Start', description: '' } },
    ...steps.map((s, i): WorkflowNode => {
      const client = s.assignee === 'client'
      const member = members.find((m) => m.id === s.assignee)
      return { id: s.id, position: { x: 250, y: 110 * (i + 1) }, data: {
        kind: s.kind, label: s.label.trim(), description: s.description ?? '',
        ...(s.kind === 'checklist' ? { checklistTemplateId: s.checklistTemplateId } : {}),
        ...(s.kind === 'approval'
          ? { approverType: client ? 'client' as const : 'member' as const, approverId: member?.id, managerInitiates: client }
          : { assigneeId: member?.id, assigneeEmail: member?.email }),
      } }
    }),
    { id: 'end', position: { x: 250, y: 110 * (steps.length + 1) }, data: { kind: 'end', label: 'End', description: '' } },
  ]
  const edges = nodes.slice(0, -1).flatMap((n, i) => {
    const next = nodes[i + 1].id
    if (n.data.kind !== 'approval') return [{ id: `e-${n.id}`, source: n.id, target: next }]
    return [
      { id: `e-${n.id}-yes`, source: n.id, target: next, sourceHandle: 'yes' },
      { id: `e-${n.id}-no`, source: n.id, target: i > 1 ? nodes[i - 1].id : n.id, sourceHandle: 'no' },
    ]
  })
  return { id, name, description: '', nodes, edges, createdAt: now, updatedAt: now }
}

/** The main path of a workflow (approvals taken as approved), as editable steps */
export function stepsOf(wf: Workflow): FlowStep[] {
  const steps: FlowStep[] = []
  const seen = new Set<string>()
  let id: string | null = (wf.nodes.find((n) => n.data.kind === 'start') ?? wf.nodes[0])?.id ?? null
  while (id && !seen.has(id)) {
    seen.add(id)
    const n: WorkflowNode | undefined = wf.nodes.find((x) => x.id === id)
    if (!n || n.data.kind === 'end') break
    const kind = n.data.kind
    if (kind !== 'start') steps.push({
      id: n.id, kind: kind === 'approval' || kind === 'checklist' ? kind : 'task', label: n.data.label.trim(), description: n.data.description ?? '',
      assignee: isClientApproval(n) ? 'client' : (kind === 'approval' ? n.data.approverId : n.data.assigneeId) ?? '',
      checklistTemplateId: n.data.checklistTemplateId,
    })
    id = nextNodeId(wf, n.id, kind === 'approval' ? 'yes' : undefined)
  }
  return steps
}

/** How many leading steps are already behind the ITP, and so can't be changed */
export function lockedSteps(task: Task, steps: FlowStep[]): number {
  const run = task.workflowRun
  if (!run) return 0
  if (run.status === 'completed') return steps.length
  const at = steps.findIndex((s) => s.id === run.currentNodeId)
  if (at >= 0) return at
  const done = new Set(run.log.filter((l) => l.outcome === 'done' || l.outcome === 'auto' || l.outcome === 'yes').map((l) => l.nodeId))
  const first = steps.findIndex((s) => !done.has(s.id))
  return first < 0 ? steps.length : first
}

/** Give an ITP its workflow, or change the steps that are still to come */
export function applyWorkflow(task: Task, wf: Workflow, templates: ChecklistTemplate[], library: Workflow[]): Task {
  const base: Task = { ...task, workflow: wf, workflowId: wf.id }
  const run = task.workflowRun
  if (!run) return startRun(base, wf, templates)
  // what is already done is decided by the workflow as it was, not as it is being changed to
  const old = workflowOf(task, library)
  const before = old ? stepsOf(old) : []
  const current = stepsOf(wf)[lockedSteps(task, before)]
  const next: WorkflowRun = { ...run, workflowId: wf.id, workflowName: wf.name }
  // nothing about the step in progress changed: leave it as it is
  const was = before.find((s) => s.id === run.currentNodeId)
  if (current && current.id === run.currentNodeId && JSON.stringify(was) === JSON.stringify(current)) return { ...base, workflowRun: next }
  return enter(base, { ...next, clientSentAt: undefined }, current?.id ?? null, wf, templates)
}

function entry(node: WorkflowNode, outcome: WorkflowLogOutcome, by: string, note?: string): WorkflowLogEntry {
  return { nodeId: node.id, label: node.data.label || node.data.kind, kind: node.data.kind, outcome, at: new Date().toISOString(), by, note: note?.trim() || undefined }
}

function nextNodeId(wf: Workflow, nodeId: string, handle?: string): string | null {
  const outs = wf.edges.filter((e) => e.source === nodeId)
  const edge = handle ? outs.find((e) => e.sourceHandle === handle) : (outs.find((e) => !e.sourceHandle) ?? outs[0])
  return edge?.target ?? null
}

const withRun = (task: Task, run: WorkflowRun): Task => ({ ...task, workflowRun: run })

/** Move into a node, skipping through anything that finishes on its own */
function enter(task: Task, run: WorkflowRun, nodeId: string | null, wf: Workflow, templates: ChecklistTemplate[], initiated = false, depth = 0): Task {
  const node = nodeId ? wf.nodes.find((n) => n.id === nodeId) : undefined
  if (!node || node.data.kind === 'end' || depth > 60) {
    const done: WorkflowRun = { ...run, status: 'completed', currentNodeId: null, currentChecklistId: undefined, clientSentAt: undefined,
      log: node ? [...run.log, entry(node, 'done', 'System')] : run.log }
    return withRun(task, done)
  }
  if (node.data.kind === 'start') return enter(task, run, nextNodeId(wf, node.id), wf, templates, false, depth + 1)

  if (requiresInitiation(node) && !initiated) {
    return withRun(task, { ...run, status: 'awaiting-initiation', currentNodeId: node.id, currentChecklistId: undefined })
  }

  let t = task
  let r: WorkflowRun = { ...run, status: 'running', currentNodeId: node.id, currentChecklistId: undefined }

  if (node.data.kind === 'checklist') {
    const template = templates.find((tp) => tp.id === node.data.checklistTemplateId)
    let cl = t.checklists.find((c) => c.templateId === node.data.checklistTemplateId && !r.usedChecklistIds.includes(c.id))
    if (!cl && template) {
      cl = {
        id: `cl-${Date.now()}-${depth}`, templateId: template.id, templateName: template.name,
        requiresSignature: template.requiresSignature, assignedTo: node.data.assigneeEmail || t.assignedTo || undefined,
        items: template.items.map((i) => ({ ...i, completed: false })),
      }
      t = { ...t, checklists: [...t.checklists, cl] }
    }
    if (cl) {
      r.currentChecklistId = cl.id
      if (isChecklistComplete(cl)) {
        r = { ...r, usedChecklistIds: [...r.usedChecklistIds, cl.id], log: [...r.log, entry(node, 'auto', 'System')] }
        return enter(t, r, nextNodeId(wf, node.id), wf, templates, false, depth + 1)
      }
    }
  }
  return withRun(t, r)
}

export function startRun(task: Task, wf: Workflow, templates: ChecklistTemplate[]): Task {
  const start = wf.nodes.find((n) => n.data.kind === 'start')
    ?? wf.nodes.find((n) => !wf.edges.some((e) => e.target === n.id))
  const run: WorkflowRun = { workflowId: wf.id, workflowName: wf.name, status: 'running', currentNodeId: null, usedChecklistIds: [], log: [] }
  return enter({ ...task, workflowId: wf.id }, run, start?.id ?? null, wf, templates)
}

/** Re-check the current step after the task changed (e.g. a checklist was just completed) */
export function syncRun(task: Task, workflows: Workflow[], templates: ChecklistTemplate[]): Task {
  const run = task.workflowRun
  if (!run || run.status !== 'running' || !run.currentNodeId) return task
  const wf = workflowOf(task, workflows)
  const node = wf?.nodes.find((n) => n.id === run.currentNodeId)
  if (!wf || !node || node.data.kind !== 'checklist') return task
  const cl = task.checklists.find((c) => c.id === run.currentChecklistId)
  if (!cl) return enter(task, run, node.id, wf, templates, true)   // checklist was removed: put it back
  if (!isChecklistComplete(cl)) return task
  const r: WorkflowRun = { ...run, usedChecklistIds: [...run.usedChecklistIds, cl.id], log: [...run.log, entry(node, 'auto', 'System')] }
  return enter(task, r, nextNodeId(wf, node.id), wf, templates)
}

/** The step in progress is finished (procedure/task done, or an approval decided yes/no) */
export function completeStep(task: Task, wf: Workflow, templates: ChecklistTemplate[], by: string, outcome?: 'yes' | 'no', note?: string): Task {
  const run = task.workflowRun
  const node = wf.nodes.find((n) => n.id === run?.currentNodeId)
  if (!run || !node || run.status !== 'running') return task
  const r: WorkflowRun = { ...run, clientSentAt: undefined, log: [...run.log, entry(node, outcome ?? 'done', by, note)] }
  return enter(task, r, nextNodeId(wf, node.id, node.data.kind === 'approval' ? outcome : undefined), wf, templates)
}

/** The project manager starts the step that was waiting for them */
export function initiateStep(task: Task, wf: Workflow, templates: ChecklistTemplate[], by: string): Task {
  const run = task.workflowRun
  const node = wf.nodes.find((n) => n.id === run?.currentNodeId)
  if (!run || !node || run.status !== 'awaiting-initiation') return task
  const r: WorkflowRun = { ...run, clientSentAt: isClientApproval(node) ? new Date().toISOString() : undefined, log: [...run.log, entry(node, 'initiated', by)] }
  return enter(task, r, node.id, wf, templates, true)
}
